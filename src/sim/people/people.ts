/** People on the pavements. Plain rules on plain data, like the traffic: no drawing, no physics engine. */
import { approach, clamp, lerp } from '../core/maths.ts';
import { mulberry32 } from '../core/rng.ts';
import { PAVEMENT } from '../world/blocks.ts';
import type { District } from '../world/districts.ts';
import { ROADS, type Dir, type RoadMap } from '../world/roads.ts';
import { along, LaneMap, place, RoadsAround, type Crossing, type Link, type Pose } from '../traffic/lanes.ts';
import { lightAt } from '../traffic/signals.ts';
import type { Viewer } from '../traffic/traffic.ts';

export interface Walker {
  id: number;
  x: number; z: number; yaw: number;
  lastX: number; lastZ: number; lastYaw: number;
  /** The pavement on the right of this link, walked forwards (1) or backwards (-1). */
  link: Link;
  way: 1 | -1;
  /** Metres along the link, round the corner, or over the road. */
  d: number;
  /** Place across the pavement, 0 near the kerb to 1 near the houses. */
  across: number;
  doing: 'walk' | 'corner' | 'cross';
  /** The corner being walked: a curve and where it leads. */
  curve: { pts: Float64Array; length: number; to: Link; way: 1 | -1 } | null;
  /** The crossing being used. */
  zebra: Zebra | null;
  /** Standing at the kerb. */
  waiting: boolean;
  /** Already chose at this end of the road whether to cross. */
  chosen: boolean;
  pace: number;
  /** Speed right now, m/s, and metres walked so far for the legs. */
  v: number;
  walked: number;
  /** Stepping aside for the player's car. */
  ox: number; oz: number;
  /** Random numbers for looks. */
  look: number;
}
interface Zebra { key: string; i: number; j: number; arm: Dir; ax: number; az: number; bx: number; bz: number; length: number; kerb: number; width: number; to: Link; toD: number; /** The half that comes first: where cars arrive at the junction, or where they leave it. */ first: 'in' | 'out' }

/** People per metre of pavement at the busiest hour. */
const DENSITY: Record<District, number> = { downtown: 0.17, midrise: 0.075, waterfront: 0.06, residential: 0.018, industrial: 0.011, country: 0 };
export const MAX_PEOPLE = 420;
/** People live inside this distance from the player; further away they are only a few pixels tall. */
const REACH = 190;
/** Where people walk on a zebra crossing, metres from the junction end of the road. */
const ZEBRA = 1.3, ZEBRA_WIDE = 2.2;
/** Nobody walks nearer to the kerb than this: lamps, trees and benches stand there. */
const KERBSIDE = 1.75;
/** Seconds that belong to people and to cars at junctions without lights, when both are busy. */
const PEOPLES_TURN = 5, CARS_TURN = 12;
/** The player's car, half its size. */
const CAR_W = 0.95, CAR_L = 2.3;

/** Share of the busiest hour at each hour of the day. */
export function bustle(hour: number): number {
  const table = [0.13, 0.07, 0.045, 0.03, 0.04, 0.08, 0.2, 0.45, 0.7, 0.7, 0.75, 0.9, 1, 1, 0.9, 0.85, 0.88, 0.95, 0.95, 0.82, 0.68, 0.52, 0.36, 0.22];
  const h = ((hour % 24) + 24) % 24, k = Math.floor(h);
  return lerp(table[k]!, table[(k + 1) % 24]!, h - k);
}

export class People {
  readonly walkers: Walker[] = [];
  readonly lanes: LaneMap;
  time = 0;
  density = 0.5;
  hour = 12;
  rain = 0;
  /** Asks the traffic whether a car is on its way over a crossing. */
  cars: ((i: number, j: number, arm: Dir, half: 'in' | 'out') => boolean) | null = null;
  /** People who stand about and are walked around, for example those with a name. */
  standing: readonly { x: number; z: number }[] = [];
  private map: RoadMap;
  private rand: () => number;
  private around: RoadsAround;
  private nextId = 1;
  /** Halves of crossings in use or asked for right now. */
  private busy = new Set<string>();
  /** Junctions without lights: since when people have been crossing, and when somebody last did. */
  private turns = new Map<string, { since: number; last: number }>();
  private viewer: Viewer = { x: 0, z: 0, dx: 0, dz: 1, vx: 0, vz: 0 };
  private pose: Pose = { x: 0, z: 0, dx: 0, dz: 0 };

  constructor(map: RoadMap) {
    this.map = map;
    this.lanes = new LaneMap(map);
    this.around = new RoadsAround(this.lanes, REACH);
    this.rand = mulberry32(map.seed ^ 0x3e0f);
  }

  get wanted(): number { return Math.min(MAX_PEOPLE, Math.round(this.around.total * this.density * bustle(this.hour) * (1 - 0.55 * this.rain))); }
  clear(): void { this.walkers.length = 0; this.busy.clear(); }
  /** Are people on this crossing, or about to step onto it? */
  crossing = (i: number, j: number, arm: Dir, half: 'in' | 'out'): boolean => this.busy.has(`${i},${j},${arm},${half}`);

  populate(viewer: Viewer): void {
    this.viewer = viewer;
    this.survey(true);
    for (let k = 0; k < 6000 && this.walkers.length < this.wanted; k++) this.spawn(true);
  }

  step(dt: number, viewer: Viewer): void {
    this.time += dt;
    this.viewer = viewer;
    this.survey(false);
    const short = this.wanted - this.walkers.length;
    for (let k = short > 20 ? 6 : short > 0 ? 2 : 0; k > 0; k--) this.spawn(false);
    for (let k = this.walkers.length - 1; k >= 0; k--) if (this.leaves(this.walkers[k]!)) { this.walkers[k] = this.walkers[this.walkers.length - 1]!; this.walkers.pop(); }
    this.countCrossings();
    for (const w of this.walkers) this.move(w, dt);
  }

  // Coming and going -----------------------------------------------------------------

  private survey(force: boolean): void {
    this.around.update(this.viewer, force, (l, d) => (l.roadClass === 'highway' ? 0 : l.length * DENSITY[d]), (used) => {
      for (const w of this.walkers) { used.add(w.link); if (w.curve) used.add(w.curve.to); if (w.zebra) used.add(w.zebra.to); }
    });
  }
  private seen(x: number, z: number): boolean {
    const v = this.viewer, dx = x - v.x, dz = z - v.z, d = Math.hypot(dx, dz);
    return d < 45 || (d < 150 && (dx * v.dx + dz * v.dz) / d > 0.3);
  }
  private leaves(w: Walker): boolean {
    const d = Math.hypot(w.x - this.viewer.x, w.z - this.viewer.z);
    return d > REACH + 25 || (this.walkers.length > this.wanted * 1.1 + 2 && !this.seen(w.x, w.z));
  }
  private spawn(first: boolean): void {
    const link = this.around.pick(this.rand()), d = this.rand(), turn = this.rand(), across = this.rand(), pace = this.rand(), look = this.rand();
    if (!link || link.length < 20) return;
    const way = turn < 0.5 ? 1 : -1;
    const w: Walker = {
      id: this.nextId++, x: 0, z: 0, yaw: 0, lastX: 0, lastZ: 0, lastYaw: 0, link, way, d: 6 + d * (link.length - 12),
      // People keep to the right, so the two directions mostly pass each other.
      across: way > 0 ? 0.5 + across * 0.5 : across * 0.5, doing: 'walk', curve: null, zebra: null, waiting: false, chosen: false,
      pace: 1.05 + pace * 0.55, v: 0, walked: look * 10, ox: 0, oz: 0, look,
    };
    w.v = w.pace;
    const p = place(link, w.d, this.offset(link, w.across), this.pose), v = this.viewer, far = Math.hypot(p.x - v.x, p.z - v.z);
    if (far > REACH || (first ? far < 7 : this.seen(p.x, p.z))) return;
    w.x = w.lastX = p.x;
    w.z = w.lastZ = p.z;
    w.yaw = w.lastYaw = Math.atan2(p.dx * way, p.dz * way);
    this.walkers.push(w);
  }
  /** Metres from the middle of the road. */
  private offset(l: Link, across: number): number { return ROADS[l.roadClass].half + lerp(KERBSIDE, PAVEMENT[l.roadClass] - 0.45, across); }

  // Finding the way --------------------------------------------------------------------

  /** The pavement round the corner from the end of a link: the first road to the right, and so on. */
  private next(l: Link): Link | null {
    for (const q of [1, 0, 3]) {
      const dir = ((l.dir + q) & 3) as Dir;
      if (l.end.arms.includes(dir)) return this.lanes.link(l.end.i, l.end.j, dir);
    }
    return null;
  }
  /** The same the other way round, from the start of a link. */
  private previous(l: Link): Link | null {
    const c = this.lanes.crossing(l.i, l.j)!;
    for (const arm of c.arms) {
      if (arm === l.dir) continue;
      const out = this.lanes.link(l.i, l.j, arm), back = out && this.lanes.reverse(out);
      if (back && this.next(back)?.key === l.key) return back;
    }
    return null;
  }

  private startCorner(w: Walker): void {
    const to = w.way > 0 ? this.next(w.link) : this.previous(w.link);
    // Nobody walks along a highway: turn back.
    if (!to || to.roadClass === 'highway') { this.turnBack(w); return; }
    const a = place(w.link, w.way > 0 ? w.link.length : 0, this.offset(w.link, w.across)), b = place(to, w.way > 0 ? 0 : to.length, this.offset(to, w.across));
    const far = Math.hypot(b.x - a.x, b.z - a.z), k = far * 0.45 * w.way, pts = new Float64Array(9 * 4);
    let length = 0;
    for (let n = 0; n <= 8; n++) {
      const t = n / 8, u = 1 - t, c0 = u * u * u, c1 = 3 * u * u * t, c2 = 3 * u * t * t, c3 = t * t * t, e0 = u * u, e1 = 2 * u * t, e2 = t * t;
      const p1x = a.x + a.dx * k, p1z = a.z + a.dz * k, p2x = b.x - b.dx * k, p2z = b.z - b.dz * k;
      const x = c0 * a.x + c1 * p1x + c2 * p2x + c3 * b.x, z = c0 * a.z + c1 * p1z + c2 * p2z + c3 * b.z;
      const tx = e0 * (p1x - a.x) + e1 * (p2x - p1x) + e2 * (b.x - p2x), tz = e0 * (p1z - a.z) + e1 * (p2z - p1z) + e2 * (b.z - p2z), len = Math.hypot(tx, tz) || 1;
      pts.set([x, z, tx / len, tz / len], n * 4);
      if (n) length += Math.hypot(x - pts[n * 4 - 4]!, z - pts[n * 4 - 3]!);
    }
    w.curve = { pts, length: Math.max(0.5, length), to, way: w.way };
    w.doing = 'corner';
    w.d = 0;
  }
  private turnBack(w: Walker): void {
    w.way = -w.way as 1 | -1;
    w.across = 1 - w.across;
    w.chosen = true;
  }

  /** The zebra crossing at the end this person is walking towards, if there is one. */
  private zebraAhead(w: Walker): Zebra | null {
    const l = w.link, c: Crossing = w.way > 0 ? l.end : this.lanes.crossing(l.i, l.j)!;
    if (c.arms.length < 3) return null;
    const back = this.lanes.reverse(l);
    if (!back) return null;
    const arm = w.way > 0 ? l.arrive : l.dir, near = ZEBRA + ZEBRA_WIDE * w.look, toD = w.way > 0 ? near : back.length - near;
    const a = place(l, w.way > 0 ? l.length - near : near, this.offset(l, w.across)), b = place(back, toD, this.offset(back, w.across)), { half } = ROADS[l.roadClass];
    return { key: `${c.i},${c.j},${arm}`, i: c.i, j: c.j, arm, ax: a.x, az: a.z, bx: b.x, bz: b.z, length: Math.hypot(b.x - a.x, b.z - a.z), kerb: this.offset(l, w.across) - half - 0.45, width: half * 2, to: back, toD, first: w.way > 0 ? 'in' : 'out' };
  }

  // Crossing the road -------------------------------------------------------------------

  /** Enough green left to reach the other side? */
  private green(z: Zebra, pace: number): boolean {
    if (!this.lanes.crossing(z.i, z.j)!.signals) return true;
    const l = lightAt(this.map, z.i, z.j, z.arm & 1 ? 0 : 1, this.time);
    return l.light === 'red' && l.left > z.width / pace + 3.5;
  }
  private countCrossings(): void {
    this.busy.clear();
    for (const w of this.walkers) {
      const z = w.zebra;
      if (!z || (w.waiting && !(this.green(z, w.pace) && this.turnOfPeople(z)))) continue;
      // Metres walked on the road. The second half is taken shortly before they get there.
      const on = w.waiting ? 0 : w.d - z.kerb;
      if (on < z.width / 2 + 0.6) this.busy.add(`${z.key},${z.first}`);
      if (on > z.width / 2 - 7 && on < z.width + 0.3) this.busy.add(`${z.key},${z.first === 'in' ? 'out' : 'in'}`);
      if (this.lanes.crossing(z.i, z.j)!.signals) continue;
      const key = `${z.i},${z.j}`, c = this.turns.get(key);
      if (!c) this.turns.set(key, { since: this.time, last: this.time });
      else { if (this.time - c.last > CARS_TURN) c.since = this.time; c.last = this.time; }
    }
    if (this.turns.size > 100) for (const [key, c] of this.turns) if (this.time - c.last > 20) this.turns.delete(key);
  }
  /** Where there are no lights, people and cars take turns at the whole junction. */
  private turnOfPeople(z: Zebra): boolean {
    if (this.lanes.crossing(z.i, z.j)!.signals) return true;
    const c = this.turns.get(`${z.i},${z.j}`);
    return !c || this.time - c.last > CARS_TURN || this.time - c.since < PEOPLES_TURN;
  }
  private mayCross(w: Walker, z: Zebra): boolean {
    if (!this.green(z, w.pace) || !this.turnOfPeople(z) || this.cars?.(z.i, z.j, z.arm, z.first)) return false;
    // The player does not have to stop for anybody, so everybody waits for the player.
    const v = this.viewer, mx = (z.ax + z.bx) / 2, mz = (z.az + z.bz) / 2;
    for (const t of [0, 1, 2, 3, 4]) if (Math.hypot(v.x + v.vx * t - mx, v.z + v.vz * t - mz) < z.width / 2 + 2.5) return false;
    return true;
  }

  // Moving ---------------------------------------------------------------------------------

  private move(w: Walker, dt: number): void {
    w.lastX = w.x;
    w.lastZ = w.z;
    w.lastYaw = w.yaw;
    const { pose } = this, dodging = Math.hypot(w.ox, w.oz) > 0.25;
    let go = w.pace * (1 + 0.3 * this.rain);
    if (w.doing === 'cross') {
      const z = w.zebra!;
      if (w.waiting && this.mayCross(w, z)) w.waiting = false;
      if (w.waiting && w.d >= z.kerb - 0.3 * w.look) go = 0;
      else if (!w.waiting) {
        go *= 1.12;
        // Pause on the centre line while a car that already has the right of way passes.
        const toMiddle = z.width / 2 - (w.d - z.kerb);
        if (toMiddle > 0.3 && toMiddle < 1 && this.cars?.(z.i, z.j, z.arm, z.first === 'in' ? 'out' : 'in')) go = 0;
      }
    }
    w.v = approach(w.v, dodging ? go * 0.3 : go, dt * 4);
    const by = w.v * dt;
    if (w.doing === 'walk') {
      w.d += by * w.way;
      const left = w.way > 0 ? w.link.length - w.d : w.d, near = ZEBRA + ZEBRA_WIDE * w.look;
      if (!w.chosen && left <= near) {
        w.chosen = true;
        const z = this.rand() < 0.45 ? this.zebraAhead(w) : null;
        if (z) { w.zebra = z; w.doing = 'cross'; w.waiting = true; w.d = 0; }
      }
      if (w.doing === 'walk' && left <= 0) this.startCorner(w);
      if (w.chosen && left > near + 6) w.chosen = false;
    } else if (w.doing === 'corner') {
      w.d += by;
      const c = w.curve!;
      if (w.d >= c.length) {
        w.link = c.to;
        w.d = c.way > 0 ? w.d - c.length : c.to.length - (w.d - c.length);
        w.doing = 'walk';
        w.curve = null;
        w.chosen = false;
        // The crossing right behind the corner leads straight on, so it is offered as well.
        const near = ZEBRA + ZEBRA_WIDE * w.look, z = this.rand() < 0.4 ? this.zebraBehind(w, near) : null;
        if (z) { w.zebra = z; w.doing = 'cross'; w.waiting = true; w.d = 0; }
      }
    } else {
      w.d += by;
      const z = w.zebra!;
      if (w.d >= z.length) {
        w.link = z.to;
        w.d = z.toD;
        // On towards the junction, or away from it.
        const start = z.toD < z.to.length / 2;
        w.way = (this.rand() < 0.5) === start ? 1 : -1;
        w.across = clamp(w.way > 0 ? 0.5 + w.across / 2 : w.across / 2, 0, 1);
        w.chosen = true;
        w.doing = 'walk';
        w.zebra = null;
        w.ox += w.x - w.ox - place(w.link, w.d, this.offset(w.link, w.across), pose).x;
        w.oz += w.z - w.oz - pose.z;
      }
    }
    this.whereabouts(w, pose);
    stepAside(w, pose, this.viewer, dt);
    for (const p of this.standing) {
      const dx = pose.x + w.ox - p.x, dz = pose.z + w.oz - p.z, d2 = dx * dx + dz * dz;
      if (d2 > 0.8) continue;
      const d = Math.sqrt(d2) || 1, by = (0.9 - d) * Math.min(1, dt * 7);
      // Round them on the side they are passed on, not straight back.
      w.ox += (dx / d) * by; w.oz += (dz / d) * by;
    }
    w.x = pose.x + w.ox;
    w.z = pose.z + w.oz;
    const mx = w.x - w.lastX, mz = w.z - w.lastZ, moved = Math.hypot(mx, mz);
    w.walked += moved;
    const yaw = moved > dt * 0.35 ? Math.atan2(mx, mz) : Math.atan2(pose.dx, pose.dz), turn = yaw - w.yaw - 2 * Math.PI * Math.round((yaw - w.yaw) / (2 * Math.PI));
    w.yaw += turn * Math.min(1, dt * 7);
  }
  /** Just round the corner: cross here, with the first metres of the crossing taken as walked. */
  private zebraBehind(w: Walker, near: number): Zebra | null {
    w.way = -w.way as 1 | -1;
    const z = this.zebraAhead(w);
    w.way = -w.way as 1 | -1;
    if (!z) return null;
    // Walk to the crossing in a straight line from here.
    const here = place(w.link, w.d, this.offset(w.link, w.across), this.pose);
    w.ox += here.x - z.ax;
    w.oz += here.z - z.az;
    return near > 0 ? z : null;
  }

  private whereabouts(w: Walker, out: Pose): void {
    if (w.doing === 'walk') { place(w.link, w.d, this.offset(w.link, w.across), out); out.dx *= w.way; out.dz *= w.way; return; }
    if (w.doing === 'corner') { along(w.curve!.pts, w.curve!.length, w.d, 0, out); return; }
    const z = w.zebra!, t = Math.min(1, w.d / z.length);
    out.x = lerp(z.ax, z.bx, t);
    out.z = lerp(z.az, z.bz, t);
    out.dx = (z.bx - z.ax) / z.length;
    out.dz = (z.bz - z.az) / z.length;
  }
}

/** Steps out of the way of the player's car, early if there is time, and never lets it touch. `at` is where they would stand without the car. */
export function stepAside(w: { ox: number; oz: number }, at: { x: number; z: number }, v: Viewer, dt: number): void {
  const speed = Math.hypot(v.vx, v.vz), dx = at.x + w.ox - v.x, dz = at.z + w.oz - v.z;
  let wantX = 0, wantZ = 0, hurry = 1.6;
  if (dx * dx + dz * dz < (9 + speed * 1.6) ** 2) {
    // Along the car's way, and to its right.
    const fx = speed > 2 ? v.vx / speed : v.dx, fz = speed > 2 ? v.vz / speed : v.dz;
    const px = at.x - v.x, pz = at.z - v.z, on = px * fx + pz * fz, side = -px * fz + pz * fx, now = -dx * fz + dz * fx, onNow = dx * fx + dz * fz;
    const room = CAR_W + 1.05, ahead = CAR_L + 0.9 + speed * 1.5;
    if (onNow > -CAR_L - 0.8 && onNow < ahead && Math.abs(side) < room && on > -CAR_L - 1.5) {
      // To the side they are already on, otherwise away from the road.
      const to = Math.abs(now) > 0.15 ? Math.sign(now) : Math.sign(side) || 1, by = to * room - side;
      wantX = -fz * by;
      wantZ = fx * by;
      const time = Math.max(0.05, (onNow - CAR_L) / Math.max(speed, 0.5));
      hurry = clamp(Math.hypot(wantX - w.ox, wantZ - w.oz) / time, 1.6, 7);
    } else if (Math.hypot(w.ox, w.oz) > 0.05 && Math.abs(onNow) < ahead + 1 && Math.abs(side) < room + 0.4) { wantX = w.ox; wantZ = w.oz; }
  }
  const mx = wantX - w.ox, mz = wantZ - w.oz, far = Math.hypot(mx, mz), move = Math.min(1, (hurry * dt) / (far || 1));
  w.ox += mx * move;
  w.oz += mz * move;
  // Whatever happens, nobody ends up under the car.
  const cx = at.x + w.ox - v.x, cz = at.z + w.oz - v.z, on = cx * v.dx + cz * v.dz, side = -cx * v.dz + cz * v.dx;
  if (Math.abs(on) < CAR_L + 0.3 && Math.abs(side) < CAR_W + 0.3) {
    const by = (Math.sign(side) || 1) * (CAR_W + 0.3) - side;
    w.ox += -v.dz * by;
    w.oz += v.dx * by;
  }
}
