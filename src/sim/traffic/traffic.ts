/** Drivers. Plain rules on plain data: no drawing, no physics engine, the same result every time. */
import { approach, clamp, lerp } from '../core/maths.ts';
import { mulberry32 } from '../core/rng.ts';
import { CAR_PAINT } from '../world/city.ts';
import type { District } from '../world/districts.ts';
import { laneOffset, ROADS, type Dir, type RoadClass, type RoadMap } from '../world/roads.ts';
import { along, LaneMap, place, RoadsAround, type Link, type Pose, type Turn } from './lanes.ts';
import { lightAt } from './signals.ts';

export type CarKind = 'sedan' | 'suv' | 'van' | 'truck';
export const CAR_SIZE: Record<CarKind, { length: number; width: number }> = {
  sedan: { length: 4.6, width: 1.84 }, suv: { length: 4.5, width: 1.94 }, van: { length: 5.2, width: 2 }, truck: { length: 7.8, width: 2.4 },
};

/** The player's car as traffic sees it. */
export interface Viewer {
  x: number; z: number;
  /** Direction the car points and where the camera looks. */
  dx: number; dz: number;
  /** Velocity in m/s. */
  vx: number; vz: number;
}

export interface TrafficCar extends Pose {
  id: number;
  kind: CarKind;
  colour: number;
  length: number;
  width: number;
  /** Personal speed: 1 drives exactly at the usual speed of the road. */
  eager: number;
  link: Link;
  lane: number;
  /** On a junction: the curve it follows. Then `d` counts along the curve. */
  turn: Turn | null;
  d: number;
  v: number;
  /** Metres right of the middle of its lane: lane changes and passing. */
  off: number;
  /** Where `off` is going. 0 except while passing something parked in the lane. */
  aside: number;
  /** The next curve it plans to take, and whether it may enter the junction. */
  next: Turn | null;
  granted: boolean;
  /** Time it came to a halt at a stop sign, or 0. */
  arrived: number;
  /** Seconds standing still. */
  still: number;
  /** Seconds until it thinks about changing lanes again. */
  think: number;
  brake: boolean;
  /** -1 left, 1 right, 0 none. */
  blink: number;
  yaw: number;
  /** Where it was one step ago, for smooth drawing. */
  lastX: number; lastZ: number; lastYaw: number;
  /** The junction it still holds after driving on, until its tail is clear. */
  hold: Turn | null;
}

/** Cars per metre of lane at rush hour. */
const DENSITY: Record<RoadClass, number> = { street: 0.0085, avenue: 0.0125, highway: 0.03 };
const BUSY: Record<District, number> = { downtown: 1.3, midrise: 1, residential: 0.6, industrial: 0.75, waterfront: 0.7, country: 0.3 };
export const MAX_CARS = 240;
/** Cars live inside this distance from the player. */
const AHEAD = 520, BEHIND = 330;
/** Stop line, metres before the end of a link. Matches the paint on the road. */
/** After this many seconds at the front of the queue a driver is let in before those beside them. */
const PATIENCE = 35;
export const stopLine = (c: RoadClass): number => (c === 'highway' ? 1.5 : 5.2) + 0.7;

/** Share of rush-hour traffic at each hour. */
export function rush(hour: number): number {
  const table = [0.22, 0.14, 0.1, 0.1, 0.14, 0.3, 0.6, 0.9, 1, 0.8, 0.7, 0.72, 0.78, 0.76, 0.76, 0.82, 0.92, 1, 0.95, 0.78, 0.62, 0.52, 0.42, 0.32];
  const h = ((hour % 24) + 24) % 24, k = Math.floor(h);
  return lerp(table[k]!, table[(k + 1) % 24]!, h - k);
}

export class Traffic {
  readonly cars: TrafficCar[] = [];
  readonly lanes: LaneMap;
  time = 0;
  /** 0 empty roads, 1 rush hour. */
  density = 0.5;
  hour = 12;
  /** Wet roads: everyone drives a little slower and brakes earlier. */
  wet = 0;
  /** Removed because they stood in the way for minutes. A healthy city keeps this near zero. */
  givenUp = 0;
  private map: RoadMap;
  private rand: () => number;
  private nextId = 1;
  private onLink = new Map<string, TrafficCar[]>();
  /** Cars that own a path through a junction, by junction. */
  private holders = new Map<string, TrafficCar[]>();
  private around: RoadsAround;
  /** Asks whether people are crossing an arm of a junction, or about to, on the half where cars drive in or out of it. */
  walkers: ((i: number, j: number, arm: Dir, half: 'in' | 'out') => boolean) | null = null;
  private pose: Pose = { x: 0, z: 0, dx: 0, dz: 0 };
  private viewer: Viewer = { x: 0, z: 0, dx: 0, dz: 1, vx: 0, vz: 0 };

  constructor(map: RoadMap) {
    this.map = map;
    this.lanes = new LaneMap(map);
    this.around = new RoadsAround(this.lanes, AHEAD);
    this.rand = mulberry32(map.seed ^ 0x7a11);
  }

  get wanted(): number { return Math.min(MAX_CARS, Math.round(this.around.total * this.density * rush(this.hour) * 1.25)); }
  clear(): void { this.cars.length = 0; this.onLink.clear(); this.holders.clear(); }

  /** Fills the streets at once, for the start of a drive. Nobody appears closer than 45 m. */
  populate(viewer: Viewer): void {
    this.viewer = viewer;
    this.survey(true);
    for (let k = 0; k < 4000 && this.cars.length < this.wanted; k++) this.spawn(true);
  }

  step(dt: number, viewer: Viewer): void {
    this.time += dt;
    this.viewer = viewer;
    this.survey(false);
    const short = this.wanted - this.cars.length;
    for (let k = short > 30 ? 8 : short > 0 ? 3 : 0; k > 0; k--) this.spawn(false);
    for (let k = this.cars.length - 1; k >= 0; k--) if (this.leaves(this.cars[k]!)) this.remove(k);
    const { cars } = this;
    for (const c of cars) this.plan(c, dt);
    for (const c of cars) this.accel[c.id % ACCEL] = this.decide(c);
    for (const c of cars) this.move(c, this.accel[c.id % ACCEL]!, dt);
  }
  private accel = new Float64Array(ACCEL);

  // Coming and going ------------------------------------------------------------------------

  private survey(force: boolean): void {
    this.around.update(this.viewer, force, (l, d) => l.length * l.lanes * DENSITY[l.roadClass] * BUSY[d], (used) => {
      for (const c of this.cars) { used.add(c.link); if (c.next) used.add(c.next.to); if (c.turn) used.add(c.turn.to); }
    });
  }

  /** Could the player see something appear or vanish here? Far away ahead it is lost in the haze and tiny. */
  private seen(x: number, z: number): boolean {
    const v = this.viewer, dx = x - v.x, dz = z - v.z, d = Math.hypot(dx, dz);
    if (d < 130) return true;
    const ahead = (dx * v.dx + dz * v.dz) / d;
    return ahead > 0.45 && d < 430;
  }
  private leaves(c: TrafficCar): boolean {
    const v = this.viewer, dx = c.x - v.x, dz = c.z - v.z, d = Math.hypot(dx, dz);
    if (d < 130) return false;
    if (d > (dx * v.dx + dz * v.dz > 0 ? AHEAD + 60 : BEHIND)) return true;
    if (this.seen(c.x, c.z)) return false;
    // Too many after the density went down, or stuck behind something for minutes.
    if (c.still > 150) { this.givenUp++; return true; }
    return this.cars.length > this.wanted * 1.1 + 3;
  }
  private remove(k: number): void {
    const c = this.cars[k]!;
    this.release(c);
    this.drop(c);
    this.cars[k] = this.cars[this.cars.length - 1]!;
    this.cars.pop();
  }

  private spawn(first: boolean): void {
    const link = this.around.pick(this.rand());
    if (!link) return;
    const lane = Math.floor(this.rand() * link.lanes), d = this.rand() * link.length;
    const r = this.rand(), kindRoll = this.rand(), paint = this.rand(), eager = this.rand();
    if (d < 10 || d > link.length - 22) return;
    const p = place(link, d, laneOffset(link.roadClass, lane), this.pose), v = this.viewer, far = Math.hypot(p.x - v.x, p.z - v.z);
    if (first ? far < 45 || far > AHEAD : this.seen(p.x, p.z) || far > (((p.x - v.x) * v.dx + (p.z - v.z) * v.dz) > 0 ? AHEAD : BEHIND - 40)) return;
    const others = this.onLink.get(link.key) ?? [];
    for (const o of others) if (Math.abs(o.d - d) < 16) return;
    if (!first && d < 45) return; // somebody may be about to turn into this road
    const area = this.map.placeNear(...this.planOf(p)).district;
    const truck = area === 'industrial' ? 0.28 : link.roadClass === 'highway' ? 0.14 : 0.04;
    const kind: CarKind = kindRoll < truck ? 'truck' : kindRoll < truck + 0.12 ? 'van' : kindRoll < truck + 0.42 ? 'suv' : 'sedan';
    const c: TrafficCar = {
      id: this.nextId++, kind, colour: kind === 'truck' || kind === 'van' ? 0xe4e6e6 : CAR_PAINT[Math.floor(paint * CAR_PAINT.length)]!, ...CAR_SIZE[kind],
      eager: (0.86 + 0.3 * eager) * (kind === 'truck' ? 0.86 : 1), link, lane, turn: null, d, v: 0, off: 0, aside: 0, next: null, granted: false, arrived: 0, still: 0, think: r * 2, brake: false, blink: 0,
      x: p.x, z: p.z, dx: p.dx, dz: p.dz, yaw: Math.atan2(p.dx, p.dz), lastX: p.x, lastZ: p.z, lastYaw: Math.atan2(p.dx, p.dz), hold: null,
    };
    c.v = Math.min(this.cruise(c), Math.sqrt(2 * 1.5 * Math.max(0, link.length - d - 15)));
    // Fit in with the cars in front and behind: nobody may have to brake hard for a newcomer.
    for (const o of others) if (this.inLane(o, lane) && o.d > d) c.v = Math.min(c.v, Math.sqrt(o.v * o.v + 2 * 1.5 * Math.max(0, o.d - d - 11)));
    for (const o of others) if (this.inLane(o, lane) && o.d < d && o.v * o.v > c.v * c.v + 2 * 1.5 * (d - o.d - 11)) return;
    c.next = this.choose(c);
    this.cars.push(c);
    this.join(c);
  }
  private planOf(p: Pose): [number, number] { const q = this.map.unwarp(p.x, p.z); return [q.u, q.v]; }

  private join(c: TrafficCar): void {
    const list = this.onLink.get(c.link.key);
    if (list) list.push(c); else this.onLink.set(c.link.key, [c]);
  }
  private drop(c: TrafficCar): void {
    const list = this.onLink.get(c.link.key), k = list?.indexOf(c) ?? -1;
    if (k < 0) return;
    list!.splice(k, 1);
    if (!list!.length) this.onLink.delete(c.link.key);
  }
  private release(c: TrafficCar): void {
    for (const t of [c.hold, c.turn, c.granted ? c.next : null]) {
      if (!t) continue;
      const key = t.from.end.key, list = this.holders.get(key), k = list?.indexOf(c) ?? -1;
      if (k >= 0) list!.splice(k, 1);
      if (list && !list.length) this.holders.delete(key);
    }
    c.hold = null;
    c.granted = false;
  }

  // Thinking ----------------------------------------------------------------------------------

  private cruise(c: TrafficCar): number { return Math.min(c.link.roadClass === 'highway' ? 36 : 99, ROADS[c.link.roadClass].speed) * c.eager * (1 - 0.14 * this.wet); }

  /** Picks where to go next. `only` keeps to curves that start in this lane. */
  private choose(c: TrafficCar, only = false, not: Turn | null = null): Turn | null {
    const all = this.lanes.turnsFrom(c.link).filter((t) => (!only || t.fromLane === c.lane) && t !== not);
    if (!all.length) return only ? this.choose(c, false) : null;
    const big = c.link.roadClass !== 'street', weight = (t: Turn) =>
      t.way === 'straight' ? (big ? 5 : 2.4) / c.link.lanes : (t.to.roadClass === 'street' && big ? 0.5 : 1) * (c.kind === 'truck' ? 0.15 : 1) * (t.way === 'left' ? 0.75 : 1);
    let sum = 0;
    for (const t of all) sum += weight(t);
    let pick = this.rand() * sum;
    for (const t of all) if ((pick -= weight(t)) <= 0) return t;
    return all[all.length - 1]!;
  }

  /** Lane changes, asking for the junction, passing. Runs before anyone moves. */
  private plan(c: TrafficCar, dt: number): void {
    if (c.turn) return;
    const left = c.link.length - c.d;
    c.think -= dt;
    if (c.think <= 0) {
      c.think = 0.7 + this.rand() * 0.8;
      if (left > 30 && Math.abs(c.off) < 0.3 && !c.aside) this.considerLane(c, left);
      if (c.still > 4 && !c.aside) this.considerPassing(c, left);
    }
    if (c.aside && this.passed(c)) c.aside = 0;
    if (!c.next) c.next = this.choose(c);
    // Too late to reach the lane for this turn: go wherever this lane leads.
    if (c.next && c.next.fromLane !== c.lane && left < 45) c.next = this.choose(c, true);
    if (c.next?.fromLane === c.lane) this.ask(c, left);
    const signal = c.next && left < 60 ? (c.next.way === 'right' ? 1 : c.next.way === 'left' ? -1 : 0) : 0;
    c.blink = Math.abs(c.off) > 0.6 && !c.aside ? -Math.sign(c.off) : c.aside ? Math.sign(c.aside) : signal;
  }

  private considerLane(c: TrafficCar, left: number): void {
    if (c.link.lanes < 2) return;
    const need = c.next && left < 220 ? Math.sign(c.next.fromLane - c.lane) : 0;
    const mine = this.gapAhead(c, c.lane), v0 = this.cruise(c);
    const try1 = (to: number): boolean => {
      // Without room to steer out behind the car in front it would only end up blocking both lanes.
      if (to < 0 || to >= c.link.lanes || mine.gap < 5 || !this.roomBeside(c, to)) return false;
      this.release(c); // the way through the junction was given out for the old lane
      c.off += laneOffset(c.link.roadClass, c.lane) - laneOffset(c.link.roadClass, to);
      c.lane = to;
      return true;
    };
    if (need) { try1(c.lane + need); return; }
    const slow = mine.gap < 20 + v0 * 1.6 && mine.v < v0 * 0.94;
    if (slow && left > (c.still > 3 ? 35 : 90)) {
      // Overtake on the left if that helps, otherwise on the right.
      for (const side of [-1, 1]) {
        const g = c.lane + side >= 0 && c.lane + side < c.link.lanes ? this.gapAhead(c, c.lane + side) : null;
        if (g && (g.gap > mine.gap + 14 || g.v > mine.v + 2.5) && try1(c.lane + side)) return;
      }
    } else if (c.link.roadClass === 'highway' && c.lane < c.link.lanes - 1 && this.rand() < 0.35) {
      // Back to the right once the way is clear.
      const g = this.gapAhead(c, c.lane + 1);
      if (g.gap > 60 + v0 * 1.5) try1(c.lane + 1);
    }
  }
  /** Is a car in this lane, counting both lanes while it changes over? */
  private inLane(o: TrafficCar, lane: number): boolean { return o.lane === lane || (Math.abs(o.off) > 0.75 && !o.aside && o.lane + Math.sign(o.off) === lane); }
  private gapAhead(c: TrafficCar, lane: number): { gap: number; v: number } {
    let gap = Infinity, v = 99;
    for (const o of this.onLink.get(c.link.key)!) {
      if (o === c || o.d < c.d || !this.inLane(o, lane)) continue;
      const g = o.d - c.d - (o.length + c.length) / 2;
      if (g < gap) { gap = g; v = o.v; }
    }
    const p = this.playerOn(c.link);
    if (p && Math.abs(p.side - laneOffset(c.link.roadClass, lane)) < 2.4 && p.d > c.d) { const g = p.d - c.d - 4.6; if (g < gap) { gap = g; v = p.v; } }
    return { gap, v };
  }
  private roomBeside(c: TrafficCar, lane: number): boolean {
    for (const o of this.onLink.get(c.link.key)!) {
      if (o === c || !this.inLane(o, lane)) continue;
      const g = Math.abs(o.d - c.d) - (o.length + c.length) / 2, closing = o.d < c.d ? o.v - c.v : c.v - o.v;
      // Somebody who has been stuck for a while is let in.
      if (g < 5 + Math.max(0, closing) * (c.still > 8 ? 1.3 : 2.2) + (o.d < c.d ? o.v * 0.35 : c.v * 0.35)) return false;
    }
    // Somebody may be about to drive onto the start of this road.
    if (c.d < 25) return false;
    const p = this.playerOn(c.link);
    if (p && Math.abs(p.side - laneOffset(c.link.roadClass, lane)) < 2.6) {
      const g = Math.abs(p.d - c.d) - 5, closing = p.d < c.d ? p.v - c.v : c.v - p.v;
      if (g < 9 + Math.max(0, closing) * 2.5) return false;
    }
    return true;
  }

  /** The player measured along a link: metres from its start and to the right of its middle. Null when elsewhere. */
  private playerOn(l: Link): { d: number; side: number; v: number } | null {
    const known = this.spots.get(l.key);
    if (known && known.time === this.time) return known.at;
    const v = this.viewer, n = l.pts.length / 4;
    let best = Infinity, at: { d: number; side: number; v: number } | null = null;
    const a = l.pts, mx = (a[0]! + a[n * 4 - 4]!) / 2, mz = (a[1]! + a[n * 4 - 3]!) / 2;
    if (Math.hypot(mx - v.x, mz - v.z) < l.length / 2 + 60) for (let k = 0; k < n; k++) {
      const dx = v.x - a[k * 4]!, dz = v.z - a[k * 4 + 1]!, d2 = dx * dx + dz * dz;
      if (d2 >= best) continue;
      best = d2;
      const ex = a[k * 4 + 2]!, ez = a[k * 4 + 3]!, on = dx * ex + dz * ez, side = -dx * ez + dz * ex, d = (k / (n - 1)) * l.length + on;
      at = Math.abs(side) < 16 && d > -3 && d < l.length + 3 ? { d, side, v: v.vx * ex + v.vz * ez } : null;
    }
    this.spots.set(l.key, { time: this.time, at });
    if (this.spots.size > 600) this.spots.clear();
    return at;
  }
  private spots = new Map<string, { time: number; at: { d: number; side: number; v: number } | null }>();

  /** The player has parked in the way on a two-lane street: go round when nobody is coming. */
  private considerPassing(c: TrafficCar, left: number): void {
    const p = this.playerOn(c.link);
    if (!p || c.link.lanes > 1 || Math.abs(p.v) > 0.5 || p.d < c.d || p.d - c.d > 16 || Math.abs(p.side - laneOffset(c.link.roadClass, 0)) > 2.6 || left < p.d - c.d + 24) return;
    const back = this.lanes.reverse(c.link);
    if (!back) return;
    const here = back.length - c.d;
    for (const o of this.onLink.get(back.key) ?? []) if (o.d < here + 8 && o.d > here - 90) return;
    if (here < 95) for (const o of this.holders.get(back.key.split(',').slice(0, 2).join(',')) ?? []) if (o.turn?.to.key === back.key || o.next?.to.key === back.key) return;
    for (const o of this.onLink.get(c.link.key)!) if (o !== c && (o.aside || (o.d > c.d && o.d < p.d + 24 && o.d - c.d > 0.1))) return;
    c.aside = -3.5;
  }
  private passed(c: TrafficCar): boolean { const p = this.playerOn(c.link); return !p || c.d > p.d + 8 || Math.abs(p.v) > 2.5 || c.link.length - c.d < 14; }

  /** Asks to enter the junction ahead. One path is given out at a time where paths would cross. */
  private ask(c: TrafficCar, left: number): void {
    const turn = c.next!, end = c.link.end, line = left - stopLine(c.link.roadClass) - c.length / 2;
    const stopping = (c.v * c.v) / (2 * 3.2);
    const light = end.signals ? lightAt(this.map, end.i, end.j, c.link.axis, this.time) : null;
    if (c.granted) {
      // Changed to red while there is still room to stop: hand the path back.
      if (light && light.light !== 'green' && line > 0 && (line > stopping + 0.5 || (line > (c.v * c.v) / 10 && (light.light === 'red' || line > c.v * (light.left - 0.3))))) this.release(c);
      return;
    }
    if (line > this.notice(c) || line < -3.5) return;
    const lead = this.leader(c);
    if (lead && !lead.granted) return;
    if (light) {
      if (light.light === 'red') return;
      // On yellow only those who cannot stop any more, or who waited for a gap to turn left.
      if (light.light === 'yellow' && line > stopping && !(turn.way === 'left' && c.v < 3 && line < 4 && light.left > 1.8)) return;
    } else if (end.arms.length > 2) {
      if (!c.arrived) { if (c.v > 1.6 || line > 2.5) return; c.arrived = this.time; }
    }
    const holders = this.holders.get(end.key) ?? [];
    for (const o of holders) {
      const t = o.hold && o.hold.from.end.key === end.key ? o.hold : o.turn && o.turn.from.end.key === end.key ? o.turn : o.next;
      if (t && this.lanes.conflict(turn, t, c.kind === 'truck' || o.kind === 'truck')) return;
    }
    if (light?.light === 'green' && turn.way === 'left' && this.oncoming(c, turn)) return;
    if (!light && end.arms.length > 2 && this.earlier(c, turn)) return;
    if (!this.roomAfter(c, turn, holders)) return;
    if (light && this.owed(c, turn, holders)) return;
    if (this.playerNear(turn)) return;
    if (this.walkers?.(end.i, end.j, c.link.arrive, 'in') || this.walkers?.(end.i, end.j, turn.to.dir, 'out')) return;
    c.granted = true;
    if (this.holders.has(end.key)) this.holders.get(end.key)!.push(c); else this.holders.set(end.key, [c]);
  }
  /**
   * Somebody at the front of a lane beside this one, or across the junction, has already missed a
   * green light and could go if this car did not cut across. A truck needs the space next to it to
   * pull away, and a left turn needs a gap: without this rule either could wait for minutes.
   */
  private owed(c: TrafficCar, turn: Turn, holders: readonly TrafficCar[]): boolean {
    if (this.owedOn(c.link, PATIENCE, c, turn, holders)) return true;
    const e = c.link.end, across = e.arms.includes(c.link.dir) ? this.lanes.link(e.i, e.j, c.link.dir) : null, facing = across && this.lanes.reverse(across);
    return !!facing && this.owedOn(facing, PATIENCE * 1.7, c, turn, holders);
  }
  private owedOn(l: Link, patience: number, c: TrafficCar, turn: Turn, holders: readonly TrafficCar[]): boolean {
    for (const o of this.onLink.get(l.key) ?? []) {
      if (o.still < patience || o.still <= c.still || (l === c.link && o.lane === c.lane) || o.granted || !o.next || o.next.fromLane !== o.lane) continue;
      if (o.link.length - o.d - stopLine(o.link.roadClass) - o.length / 2 > 4) continue;
      if (this.lanes.conflict(turn, o.next, c.kind === 'truck' || o.kind === 'truck') && this.roomAfter(o, o.next, holders)) return true;
    }
    return false;
  }
  /** How far before a stop line a driver starts to think about it. */
  private notice(c: TrafficCar): number { return 9 + c.v * 1.4 + (c.v * c.v) / 4; }
  /** Is a car on its way over this half of the zebra crossing? People wait for it. */
  using(i: number, j: number, arm: Dir, half: 'in' | 'out'): boolean {
    const key = `${i},${j}`;
    // The road that starts here has the same name as its junction and arm.
    if (half === 'out') for (const o of this.onLink.get(`${key},${arm}`) ?? []) if (o.d - o.length / 2 < 4.4) return true;
    for (const o of this.holders.get(key) ?? []) {
      const t = o.hold?.from.end.key === key ? o.hold : o.turn?.from.end.key === key ? o.turn : o.next;
      if (t && (half === 'out' ? t.to.dir : t.from.arrive) === arm) return true;
    }
    return false;
  }
  /** The next car in the same lane on this link. */
  private leader(c: TrafficCar): TrafficCar | null {
    let best: TrafficCar | null = null;
    for (const o of this.onLink.get(c.link.key)!) if (o !== c && o.d > c.d && this.inLane(o, c.lane) && (!best || o.d < best.d)) best = o;
    return best;
  }
  /** Left turns wait for traffic coming the other way. */
  private oncoming(c: TrafficCar, turn: Turn): boolean {
    for (const dir of c.link.end.arms) {
      if (dir === c.link.arrive) continue;
      const out = this.lanes.link(c.link.end.i, c.link.end.j, dir), back = out && this.lanes.reverse(out);
      if (!back || back.axis !== c.link.axis) continue;
      for (const o of this.onLink.get(back.key) ?? []) {
        const left = back.length - o.d;
        if (o.next && left < 12 + o.v * 4.2 && (o.v > 2 || o.next.way !== 'left') && this.lanes.conflict(turn, o.next)) return true;
      }
    }
    const p = this.viewer;
    // The player comes the other way: let them through as well.
    const e = c.link.end, dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz), v = (dx * p.vx + dz * p.vz) / (d || 1);
    return v > 3 && d < 25 + v * 4 && p.vx * c.dx + p.vz * c.dz < -0.8 * Math.hypot(p.vx, p.vz);
  }
  /** At stop signs whoever stopped first goes first. */
  private earlier(c: TrafficCar, turn: Turn): boolean {
    for (const dir of c.link.end.arms) {
      const out = this.lanes.link(c.link.end.i, c.link.end.j, dir), back = out && this.lanes.reverse(out);
      if (!back || back === c.link) continue;
      for (const o of this.onLink.get(back.key) ?? []) {
        if (!o.arrived || o.granted || !o.next || o.arrived > c.arrived || (o.arrived === c.arrived && o.id > c.id)) continue;
        // Somebody who cannot go anyway does not hold up the others.
        if (this.time - o.arrived < 12 && this.lanes.conflict(turn, o.next)) return true;
      }
    }
    return false;
  }
  /** Never enter without a place to leave to, so junctions stay clear. */
  private roomAfter(c: TrafficCar, turn: Turn, holders: readonly TrafficCar[]): boolean {
    let room = turn.to.length;
    for (const o of this.onLink.get(turn.to.key) ?? []) if (this.inLane(o, turn.toLane)) room = Math.min(room, o.d - o.length / 2 + o.v * 1.4);
    for (const o of holders) { const t = o.turn ?? (o.granted ? o.next : null); if (t && t.to.key === turn.to.key && t.toLane === turn.toLane) room -= o.length + 3; }
    // Leave the zebra crossing behind the junction free as well.
    return room > c.length + (turn.to.roadClass === 'highway' ? 3.5 : 7);
  }
  /** Is the player on this path, or about to be? */
  private playerNear(turn: Turn): boolean {
    const v = this.viewer, p = turn.pts;
    if (Math.hypot(p[0]! - v.x, p[1]! - v.z) > 90) return false;
    for (const t of [0, 0.7, 1.4, 2.1]) {
      const x = v.x + v.vx * t, z = v.z + v.vz * t;
      for (let k = 4; k < p.length; k += 8) if (Math.hypot(p[k]! - x, p[k + 1]! - z) < 3.6) return true;
    }
    return false;
  }

  // Pedals ----------------------------------------------------------------------------------------

  /** Follows the leader with a safe gap: close to standing still behind it, further back at speed. */
  private follow(c: TrafficCar, gap: number, v: number, rest: number): number {
    const a = 2.1, b = 2.6, want = rest + Math.max(0, c.v * (1.15 + 0.35 * this.wet) + (c.v * (c.v - v)) / (2 * Math.sqrt(a * b)));
    return -a * (want / Math.max(gap, 0.15)) ** 2;
  }

  private decide(c: TrafficCar): number {
    const road = c.turn ? c.turn.from : c.link;
    let v0 = this.cruise(c), pull = 0;
    const left = c.link.length - c.d;
    // Nobody races towards traffic lights, not even on a highway.
    if (!c.turn && c.link.end.signals && left < 220) v0 = Math.min(v0, 26);
    const behind = (gap: number, v: number, rest: number) => { pull = Math.min(pull, this.follow(c, gap, v, rest)); };
    if (c.turn) {
      const t = c.turn;
      v0 = Math.min(v0, t.speed * (1 - 0.12 * this.wet));
      // Cars on the junction that came from the same lane, then those on the road beyond.
      for (const o of this.holders.get(t.from.end.key) ?? []) if (o !== c && o.turn && o.turn.from.key === t.from.key && o.turn.fromLane === t.fromLane && o.d > c.d) behind(o.d - c.d - (o.length + c.length) / 2, o.v, 2);
      for (const o of this.onLink.get(t.to.key) ?? []) if (this.inLane(o, t.toLane)) behind(t.length - c.d + o.d - (o.length + c.length) / 2, o.v, 2);
    } else {
      for (const o of this.onLink.get(c.link.key)!) {
        if (o === c || o.d < c.d || (o.d === c.d && o.id > c.id)) continue;
        if (this.inLane(o, c.lane) || (Math.abs(c.off) > 0.75 && !c.aside && this.inLane(o, c.lane + Math.sign(c.off)))) behind(o.d - c.d - (o.length + c.length) / 2, o.v, 2);
      }
      // Somebody coming the other way is passing a parked car on our side.
      if (c.link.lanes === 1) {
        const back = this.lanes.reverse(c.link);
        if (back) for (const o of this.onLink.get(back.key) ?? []) if (o.aside || o.off < -1) { const g = back.length - o.d - c.d - (o.length + c.length) / 2; if (g > -c.length) behind(Math.max(0.2, g), 0, 5); }
      }
      const t = c.next;
      if (c.granted && t) {
        if (t.way !== 'straight') v0 = Math.min(v0, Math.sqrt(t.speed * t.speed + 2 * 1.9 * Math.max(0, left)));
        for (const o of this.holders.get(t.from.end.key) ?? []) if (o.turn && o.turn.from.key === t.from.key && o.turn.fromLane === t.fromLane) behind(left + o.d - (o.length + c.length) / 2, o.v, 2);
        for (const o of this.onLink.get(t.to.key) ?? []) if (this.inLane(o, t.toLane)) behind(left + t.length + o.d - (o.length + c.length) / 2, o.v, 2);
      } else {
        const line = left - stopLine(c.link.roadClass) - c.length / 2;
        if (line < this.notice(c)) behind(Math.max(0.05, line + 1), 0, 1);
      }
    }
    pull = Math.min(pull, this.minding(c, road));
    const free = c.v > v0 ? -2.2 * Math.min(1, (c.v - v0) / 1.5) : 2.1 * (1 - (c.v / Math.max(v0, 0.1)) ** 4);
    return clamp(free + pull, -9, 2.1);
  }

  /** Braking for the player's car, wherever it is on the way ahead. */
  private minding(c: TrafficCar, road: Link): number {
    const p = this.viewer, dx = p.x - c.x, dz = p.z - c.z, reach = 16 + c.v * 3.2 + c.length / 2;
    if (dx * dx + dz * dz > reach * reach) return 0;
    let hit = 0;
    const speed = Math.hypot(p.vx, p.vz), pose = this.pose;
    const half = c.width / 2 + 1.15 + Math.min(0.35, speed * 0.02);
    for (let s = c.length / 2 + 0.3; s < reach; s += 1.8) {
      this.lookAhead(c, road, s, pose);
      // Where the player will be when this car gets there, but only a moment ahead: people change their mind.
      const t = Math.min(1.3, s / Math.max(c.v, 3));
      for (const when of speed > 1 ? [0, t] : [0]) {
        const x = p.x + p.vx * when - pose.x, z = p.z + p.vz * when - pose.z;
        const on = x * pose.dx + z * pose.dz, side = Math.abs(-x * pose.dz + z * pose.dx);
        // The player's car is a box as well: longer along its own direction.
        const turned = Math.abs(p.dx * pose.dz - p.dz * pose.dx), wide = half + turned * 1.4, long = 2.4 - turned * 1.3;
        if (Math.abs(on) > long + 0.9 || side > wide) continue;
        const v = Math.max(0, p.vx * pose.dx + p.vz * pose.dz), gap = Math.max(0.15, s + on - long - c.length / 2);
        // Passing a parked player: creep by instead of standing there for ever.
        if ((c.aside || Math.abs(c.off) > 0.3) && speed < 1 && gap > 1.2 && side > 1.2) continue;
        hit = Math.min(hit, this.follow(c, gap, v, speed < 0.5 ? 6 : 3));
      }
      if (hit < 0) break;
    }
    return hit;
  }
  /** Metres sideways per metre driven: gentle at speed, sharp when squeezing past something. */
  private steer(c: TrafficCar): number { return c.link.lanes === 1 || c.v < 5 ? 0.6 : 0.22; }
  /** A point `s` metres further along the way this car will take. */
  private lookAhead(c: TrafficCar, road: Link, s: number, out: Pose): void {
    if (c.turn) {
      const d = c.d + s;
      if (d <= c.turn.length) along(c.turn.pts, c.turn.length, d, c.off, out);
      else place(c.turn.to, d - c.turn.length, laneOffset(c.turn.to.roadClass, c.turn.toLane), out);
      return;
    }
    const d = c.d + s, off = approach(c.off, c.aside, s * this.steer(c));
    if (d <= road.length || !c.next) { place(road, Math.min(d, road.length), laneOffset(road.roadClass, c.lane) + off, out); return; }
    const e = d - road.length;
    if (e <= c.next.length) along(c.next.pts, c.next.length, e, 0, out);
    else place(c.next.to, e - c.next.length, laneOffset(c.next.to.roadClass, c.next.toLane), out);
  }

  // Wheels -------------------------------------------------------------------------------------------

  private move(c: TrafficCar, a: number, dt: number): void {
    const before = c.v;
    c.lastX = c.x;
    c.lastZ = c.z;
    c.lastYaw = c.yaw;
    c.v = Math.max(0, c.v + a * dt);
    if (c.v < 0.03 && a < 0.05) c.v = 0;
    c.brake = a < -0.7 || (c.v < 0.15 && a <= 0.05);
    c.still = c.v < 0.2 ? c.still + dt : 0;
    c.d += ((before + c.v) / 2) * dt;
    // Stuck in front of a blocked way: try another one.
    if (!c.turn && !c.granted && c.still > 40 && c.still % 15 < dt && c.next) c.next = this.choose(c, true, c.next) ?? c.next;

    if (c.turn && c.d >= c.turn.length) {
      const t = c.turn;
      c.d -= t.length;
      c.link = t.to;
      c.lane = t.toLane;
      c.hold = t;
      c.turn = null;
      c.next = null;
      c.arrived = 0;
      this.join(c);
      c.next = this.choose(c);
    } else if (!c.turn && c.granted && c.next && c.d >= c.link.length) {
      this.drop(c);
      if (c.hold) this.letGo(c);
      c.d -= c.link.length;
      c.turn = c.next;
      c.granted = false;
      c.aside = 0;
    } else if (!c.turn && !c.granted && c.d > c.link.length - 0.2) { c.d = c.link.length - 0.2; c.v = 0; }
    if (c.hold && !c.turn && c.d > c.length / 2 + 0.8) this.letGo(c);

    const rate = Math.min(c.link.roadClass === 'highway' ? 1.7 : 1.5, c.v * this.steer(c)) * dt, was = c.off;
    c.off = approach(c.off, c.turn ? 0 : c.aside, rate);
    if (c.turn) along(c.turn.pts, c.turn.length, c.d, c.off, c); else place(c.link, c.d, laneOffset(c.link.roadClass, c.lane) + c.off, c);
    const lean = c.v > 0.3 ? Math.atan2(c.off - was, c.v * dt) : 0;
    const dx = c.dx - c.dz * Math.tan(lean), dz = c.dz + c.dx * Math.tan(lean);
    const yaw = Math.atan2(dx, dz), turn = yaw - c.yaw - 2 * Math.PI * Math.round((yaw - c.yaw) / (2 * Math.PI));
    if (c.v > 0.05) c.yaw += turn * Math.min(1, dt * 12);
  }
  private letGo(c: TrafficCar): void {
    const t = c.hold!, list = this.holders.get(t.from.end.key), k = list?.indexOf(c) ?? -1;
    if (k >= 0) list!.splice(k, 1);
    if (list && !list.length) this.holders.delete(t.from.end.key);
    c.hold = null;
  }
}
const ACCEL = 4096;
