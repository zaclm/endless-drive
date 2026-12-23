/** Where traffic can drive: directed stretches of road between junctions, and the curves that join them. */
import { laneOffset, ROADS, type Axis, type Dir, type RoadClass, type RoadMap } from '../world/roads.ts';
import { hasSignals } from '../world/city.ts';
import type { District } from '../world/districts.ts';

export interface Pose { x: number; z: number; dx: number; dz: number }
/** One direction of a road from one junction to the next. Distances run from 0 to `length` metres. */
export interface Link {
  key: string;
  /** Junction it leaves, and by which arm. */
  i: number; j: number; dir: Dir;
  axis: Axis;
  line: number;
  roadClass: RoadClass;
  lanes: number;
  length: number;
  /** x, z, dx, dz at even steps along the middle of the road. */
  pts: Float64Array;
  /** Height at the same steps, or null on flat ground. */
  rise: Float64Array | null;
  end: Crossing;
  /** The arm of the end junction it arrives by. */
  arrive: Dir;
}
/** The curve a car follows across a junction. */
export interface Turn {
  id: number;
  from: Link; fromLane: number;
  to: Link; toLane: number;
  /** How the driver would call it. */
  way: 'straight' | 'right' | 'left';
  length: number;
  pts: Float64Array;
  /** Comfortable speed in the curve, m/s. */
  speed: number;
}
export interface Crossing { key: string; i: number; j: number; arms: Dir[]; signals: boolean; x: number; z: number }

const STEP = 7;
const TURN_STEPS = 16;
/** Two paths closer than this cannot be used at the same time. Trucks swing out wide. */
const CLEAR = 3.2, CLEAR_TRUCK = 4;

/** Remembers the lanes near the player. Everything can be worked out again from the map at any time. */
export class LaneMap {
  readonly map: RoadMap;
  private links = new Map<string, Link | null>();
  private crossings = new Map<string, Crossing | null>();
  private turns = new Map<string, Turn[]>();
  private clash = new Map<number, boolean>();
  private nextId = 1;

  constructor(map: RoadMap) { this.map = map; }

  crossing(i: number, j: number): Crossing | null {
    const key = `${i},${j}`;
    let c = this.crossings.get(key);
    if (c === undefined) {
      const arms = this.map.arms(i, j);
      const p = this.map.warp(this.map.lineAt(0, i), this.map.lineAt(1, j));
      c = this.map.isJunction(arms) || this.map.waypoint(i, j) ? { key, i, j, arms, signals: hasSignals(this.map, i, j), x: p.x, z: p.z } : null;
      this.crossings.set(key, c);
    }
    return c;
  }

  /** The road leaving a junction in a direction, up to the next junction. */
  link(i: number, j: number, dir: Dir): Link | null {
    const key = `${i},${j},${dir}`;
    const known = this.links.get(key);
    if (known !== undefined) return known;
    const made = this.build(key, i, j, dir);
    this.links.set(key, made);
    return made;
  }
  private build(key: string, i: number, j: number, dir: Dir): Link | null {
    const { map } = this, start = this.crossing(i, j);
    if (!start?.arms.includes(dir)) return null;
    const sign = dir < 2 ? 1 : -1, axis: Axis = dir & 1 ? 0 : 1, line = axis === 0 ? i : j, arrive = ((dir + 2) & 3) as Dir;
    let a = i, b = j, end: Crossing | null = null;
    // Roads may cross a closed street without a junction, so keep going until there is one.
    for (let k = 0; k < 40 && !end; k++) {
      if (axis === 0) b += sign; else a += sign;
      end = this.crossing(a, b);
    }
    if (!end) return null;
    const s0 = this.mouth(i, j, dir), s1 = this.mouth(end.i, end.j, arrive);
    const n = Math.max(2, Math.ceil(Math.abs(s1 - s0) / STEP)), pts = new Float64Array((n + 1) * 4);
    const rise = new Float64Array(n + 1);
    let length = 0;
    for (let k = 0; k <= n; k++) {
      const s = s0 + ((s1 - s0) * k) / n, p = map.point(axis, line, s);
      rise[k] = map.heightOn(axis, line, s);
      pts.set([p.x, p.z, p.dx * sign, p.dz * sign], k * 4);
      if (k) length += Math.hypot(p.x - pts[k * 4 - 4]!, p.z - pts[k * 4 - 3]!);
    }
    const roadClass = map.lineClass(axis, line);
    return { key, i, j, dir, axis, line, roadClass, lanes: ROADS[roadClass].lanesPerSide, length, pts, rise: rise.some((h) => h !== 0) ? rise : null, end, arrive };
  }
  /** Where the road leaves a junction, as a distance along its line. */
  private mouth(i: number, j: number, dir: Dir): number {
    const arm = this.map.junction(i, j)?.arms.find((x) => x.dir === dir);
    // A waypoint on an open road is just a short stretch of it.
    return arm ? arm.s : (dir & 1 ? this.map.lineAt(1, j) : this.map.lineAt(0, i)) + (dir < 2 ? 4 : -4);
  }
  /** The same road the other way. */
  reverse(l: Link): Link | null { return this.link(l.end.i, l.end.j, l.arrive); }

  /** Every way on from the end of a link, for each lane that may take it. */
  turnsFrom(l: Link): Turn[] {
    let list = this.turns.get(l.key);
    if (list) return list;
    list = [];
    for (const dir of l.end.arms) {
      if (dir === l.arrive) continue;
      const to = this.link(l.end.i, l.end.j, dir);
      if (!to) continue;
      const quarter = (dir - l.dir + 4) & 3; // directions are numbered in turning order: +1 is to the right on this map
      if (quarter === 0) for (let k = 0; k < l.lanes; k++) list.push(this.turn(l, k, to, Math.min(k, to.lanes - 1), 'straight'));
      else if (quarter === RIGHT) list.push(this.turn(l, l.lanes - 1, to, to.lanes - 1, 'right'));
      else list.push(this.turn(l, 0, to, 0, 'left'));
    }
    this.turns.set(l.key, list);
    return list;
  }
  private turn(from: Link, fromLane: number, to: Link, toLane: number, way: Turn['way']): Turn {
    const a = place(from, from.length, laneOffset(from.roadClass, fromLane)), b = place(to, 0, laneOffset(to.roadClass, toLane));
    const far = Math.hypot(b.x - a.x, b.z - a.z), k = far * (way === 'straight' ? 0.33 : 0.4);
    const raw: number[] = [];
    const at = (t: number): [number, number] => {
      const u = 1 - t, c0 = u * u * u, c1 = 3 * u * u * t, c2 = 3 * u * t * t, c3 = t * t * t;
      return [c0 * a.x + c1 * (a.x + a.dx * k) + c2 * (b.x - b.dx * k) + c3 * b.x, c0 * a.z + c1 * (a.z + a.dz * k) + c2 * (b.z - b.dz * k) + c3 * b.z];
    };
    let length = 0, last = at(0);
    const fine = 64, dist = [0];
    for (let n = 1; n <= fine; n++) { const p = at(n / fine); length += Math.hypot(p[0] - last[0], p[1] - last[1]); dist.push(length); last = p; }
    // Even steps along the curve, so speed on it is true speed.
    for (let n = 0, f = 0; n <= TURN_STEPS; n++) {
      const want = (length * n) / TURN_STEPS;
      while (f < fine - 1 && dist[f + 1]! < want) f++;
      const t = (f + (want - dist[f]!) / Math.max(1e-6, dist[f + 1]! - dist[f]!)) / fine, p = at(Math.min(1, t)), e = 0.004, q0 = at(Math.max(0, t - e)), q1 = at(Math.min(1, t + e));
      const len = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) || 1;
      raw.push(p[0], p[1], (q1[0] - q0[0]) / len, (q1[1] - q0[1]) / len);
    }
    return { id: this.nextId++, from, fromLane, to, toLane, way, length, pts: Float64Array.from(raw), speed: way === 'straight' ? ROADS[from.roadClass].speed : Math.min(9, Math.max(4.2, Math.sqrt(2.4 * far * 0.7))) };
  }

  /** Can cars on these two curves meet? Cars from the same lane simply follow each other. */
  conflict(p: Turn, q: Turn, truck = false): boolean {
    if (p === q || (p.from.key === q.from.key && p.fromLane === q.fromLane)) return false;
    if (p.to.key === q.to.key && p.toLane === q.toLane) return true;
    // Straight on in neighbouring lanes, the same way or the opposite one.
    if (p.way === 'straight' && q.way === 'straight' && p.from.axis === q.from.axis) return false;
    const key = (p.id < q.id ? p.id * 1048576 + q.id : q.id * 1048576 + p.id) * (truck ? -1 : 1);
    let hit = this.clash.get(key);
    if (hit === undefined) {
      hit = false;
      for (let a = 0; a < p.pts.length && !hit; a += 4) for (let b = 0; b < q.pts.length; b += 4) {
        if (Math.hypot(p.pts[a]! - q.pts[b]!, p.pts[a + 1]! - q.pts[b + 1]!) < (truck ? CLEAR_TRUCK : CLEAR)) { hit = true; break; }
      }
      this.clash.set(key, hit);
    }
    return hit;
  }

  /** Forgets everything when the memory has grown long, keeping what is in use. */
  trim(used: ReadonlySet<Link>): void {
    if (this.links.size < 1500) return;
    for (const [key, l] of this.links) if (!l || !used.has(l)) { this.links.delete(key); this.turns.delete(key); }
    this.crossings.clear();
    this.clash.clear();
  }
}
const RIGHT = 1;

/** Height of the road and how steeply it climbs, `d` metres along a link. */
export function climb(l: Link, d: number): { y: number; slope: number } {
  if (!l.rise) return LEVEL;
  const n = l.rise.length - 1, t = Math.max(0, Math.min(1, d / l.length)) * n, k = Math.min(n - 1, Math.floor(t)), a = l.rise[k]!, b = l.rise[k + 1]!;
  return { y: a + (b - a) * (t - k), slope: ((b - a) * n) / l.length };
}
const LEVEL = { y: 0, slope: 0 };
/** Position and direction on a link, `side` metres to the right of its middle. */
export function place(l: Link, d: number, side: number, out: Pose = { x: 0, z: 0, dx: 0, dz: 0 }): Pose { return along(l.pts, l.length, d, side, out); }
export function along(pts: Float64Array, length: number, d: number, side: number, out: Pose): Pose {
  const n = pts.length / 4 - 1, t = (d / length) * n, k = Math.max(0, Math.min(n - 1, Math.floor(t))), f = t - k, a = k * 4, b = a + 4;
  let dx = pts[a + 2]! + (pts[b + 2]! - pts[a + 2]!) * f, dz = pts[a + 3]! + (pts[b + 3]! - pts[a + 3]!) * f;
  const len = Math.hypot(dx, dz) || 1;
  dx /= len;
  dz /= len;
  out.x = pts[a]! + (pts[b]! - pts[a]!) * f - dz * side;
  out.z = pts[a + 1]! + (pts[b + 1]! - pts[a + 1]!) * f + dx * side;
  out.dx = dx;
  out.dz = dz;
  return out;
}

/**
 * The roads around the player, weighted by how much goes on there. Working out a new road
 * takes a moment, so only a few are done per step and the old list stays in use until then.
 */
export class RoadsAround {
  total = 0;
  private list: { link: Link; weight: number }[] = [];
  private found: { link: Link; weight: number }[] = [];
  private todo: [number, number][] = [];
  private at = { x: Infinity, z: Infinity };
  private lanes: LaneMap;
  private reach: number;
  constructor(lanes: LaneMap, reach: number) { this.lanes = lanes; this.reach = reach; }

  update(v: { x: number; z: number }, force: boolean, weigh: (l: Link, d: District) => number, keep: (used: Set<Link>) => void): void {
    const { x, z } = v, { map } = this.lanes;
    if (!this.todo.length && (force || Math.hypot(x - this.at.x, z - this.at.z) > 60)) {
      this.at = { x, z };
      const plan = map.unwarp(x, z), i0 = map.lineNear(0, plan.u), j0 = map.lineNear(1, plan.v), a = Math.ceil(this.reach / 110), b = Math.ceil(this.reach / 220);
      for (let i = i0 - a; i <= i0 + a; i++) for (let j = j0 - b; j <= j0 + b; j++) this.todo.push([i, j]);
      this.found = [];
    }
    if (!this.todo.length) return;
    for (let k = 0; this.todo.length && (force || k < 2); k++) {
      const [i, j] = this.todo.pop()!;
      if (!this.lanes.crossing(i, j)) continue;
      const { district } = map.placeNear(map.lineAt(0, i), map.lineAt(1, j));
      for (const dir of [0, 1, 2, 3] as const) {
        const link = this.lanes.link(i, j, dir);
        if (!link) continue;
        const mid = place(link, link.length / 2, 0), weight = weigh(link, district);
        if (weight > 0 && Math.hypot(mid.x - x, mid.z - z) < this.reach + link.length / 2) this.found.push({ link, weight });
      }
    }
    if (this.todo.length) return;
    this.list = this.found;
    this.total = this.list.reduce((sum, n) => sum + n.weight, 0);
    const used = new Set<Link>(this.list.map((n) => n.link));
    keep(used);
    this.lanes.trim(used);
  }

  /** A road for a random number from 0 to 1. Busy and long ones come up more often. */
  pick(random: number): Link | null {
    let left = random * this.total;
    for (const n of this.list) if ((left -= n.weight) <= 0) return n.link;
    return this.list[this.list.length - 1]?.link ?? null;
  }
}
