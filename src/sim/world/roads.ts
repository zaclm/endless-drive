/**
 * The road network: an endless street grid in "plan" coordinates (u, v), bent into
 * gentle curves by a smooth warp. Every road is one unbroken line across the whole
 * world and chunks only cut pieces out of it, so roads always meet at chunk borders.
 */
import { Country } from './country.ts';
import { placeAt, type Place } from './districts.ts';
import { hash, hash01, noise2 } from './noise.ts';

export const CHUNK = 200;

export type RoadClass = 'street' | 'avenue' | 'highway';
export interface RoadShape {
  /** Half the paved width in metres. */
  half: number;
  lanesPerSide: number;
  laneWidth: number;
  /** Half the width of the strip between the two directions. */
  median: number;
  /** Relaxed driving speed in m/s. */
  speed: number;
}
export const ROADS: Record<RoadClass, RoadShape> = {
  street: { half: 5.6, lanesPerSide: 1, laneWidth: 3.4, median: 0, speed: 13 },
  avenue: { half: 8.6, lanesPerSide: 2, laneWidth: 3.5, median: 0.2, speed: 19 },
  highway: { half: 14.2, lanesPerSide: 3, laneWidth: 3.7, median: 1.5, speed: 45 },
};

/** 0: the road runs along v at a fixed u. 1: it runs along u at a fixed v. */
export type Axis = 0 | 1;
/** Directions out of a junction in turning order: +u, +v, -u, -v. */
export type Dir = 0 | 1 | 2 | 3;
export interface Vec { x: number; z: number }
/** A point on a road: position, unit direction of travel (growing s) and metres per unit of s. */
export interface RoadPoint extends Vec { dx: number; dz: number; stretch: number }

export interface Segment {
  axis: Axis;
  line: number;
  roadClass: RoadClass;
  /** Range of s along the line, already cut back to leave room for junctions. */
  from: number;
  to: number;
  fromJunction: number;
  toJunction: number;
}
export interface Arm { dir: Dir; roadClass: RoadClass; s: number }
export interface Junction { i: number; j: number; arms: Arm[] }
export interface ChunkRoads {
  cx: number;
  cz: number;
  /** World position everything in the chunk is drawn relative to. */
  origin: Vec;
  segments: Segment[];
  junctions: Junction[];
}

const SPACING: readonly [number, number] = [100, 200];
const JITTER: readonly [number, number] = [14, 30];
/** An avenue somewhere in every group of lines, and a highway in every larger group. */
const AVENUE_GROUP: readonly [number, number] = [5, 3];
const HIGHWAY_GROUP: readonly [number, number] = [22, 12];
const WARP_CELL = 1400;
const WARP_SIZE = 150;
const CORNER = 6;

export class RoadMap {
  readonly seed: number;
  /** The land between cities, or null for one city without end. */
  readonly country: Country | null;
  constructor(seed: number, country = false) {
    this.seed = seed >>> 0;
    this.country = country ? new Country(this) : null;
  }

  /** What kind of place the block between lines i, i + 1 and j, j + 1 is. */
  placeOf(i: number, j: number): Place {
    const u = (this.lineAt(0, i) + this.lineAt(0, i + 1)) / 2, v = (this.lineAt(1, j) + this.lineAt(1, j + 1)) / 2;
    return this.country ? this.country.place(u, v, i, j) : placeAt(this.seed, u, v);
  }
  placeNear(u: number, v: number): Place { return this.country ? this.country.place(u, v, Math.floor(this.lineIndex(0, u)), Math.floor(this.lineIndex(1, v))) : placeAt(this.seed, u, v); }
  /** The last line at or before a plan coordinate. */
  private lineIndex(axis: Axis, at: number): number { const n = this.lineNear(axis, at); return this.lineAt(axis, n) <= at ? n : n - 1; }

  /** Height of the middle of a road. Only country highways leave the ground. */
  heightOn(axis: Axis, n: number, s: number): number { return this.country?.isTrunk(axis, n) ? this.country.roadHeight(axis, n, s) : 0; }
  /** Height of the land at a world position. */
  heightAt(x: number, z: number): number {
    if (!this.country) return 0;
    const { u, v } = this.unwarp(x, z);
    return this.country.height(u, v);
  }
  /**
   * Long roads without junctions are cut into shorter pieces at these crossing points, so
   * traffic can be worked out a piece at a time.
   */
  waypoint(i: number, j: number): boolean {
    const c = this.country;
    if (!c || !((((j % 2) + 2) % 2 === 0 && c.isTrunk(0, i)) || (((i % 4) + 4) % 4 === 0 && c.isTrunk(1, j)))) return false;
    return !this.isJunction(this.arms(i, j));
  }

  // Lines -----------------------------------------------------------------

  lineClass(axis: Axis, n: number): RoadClass {
    const big = HIGHWAY_GROUP[axis], g = Math.floor(n / big);
    if (n - g * big === Math.floor(big / 2) + (hash(this.seed, 11, axis, g) % 5) - 2) return 'highway';
    const small = AVENUE_GROUP[axis], a = Math.floor(n / small);
    return n - a * small === hash(this.seed, 12, axis, a) % (small - 1) ? 'avenue' : 'street';
  }

  /** The fixed plan coordinate of a line. Always well inside its chunk, so junctions never touch a chunk border. */
  lineAt(axis: Axis, n: number): number {
    return (n + 0.5) * SPACING[axis] + (hash01(this.seed, 13, axis, n) * 2 - 1) * JITTER[axis];
  }

  lineNear(axis: Axis, at: number): number { return Math.floor(at / SPACING[axis]); }

  // Plan to world -----------------------------------------------------------

  warp(u: number, v: number): Vec {
    return {
      x: u + WARP_SIZE * noise2(this.seed ^ 0x51ab, u / WARP_CELL, v / WARP_CELL),
      z: v + WARP_SIZE * noise2(this.seed ^ 0x7c3d, u / WARP_CELL, v / WARP_CELL),
    };
  }

  /** World to plan. The warp is gentle, so stepping towards the answer always settles. */
  unwarp(x: number, z: number): { u: number; v: number } {
    let u = x, v = z;
    for (let k = 0; k < 14; k++) {
      const w = this.warp(u, v);
      u += x - w.x;
      v += z - w.z;
    }
    return { u, v };
  }

  point(axis: Axis, n: number, s: number): RoadPoint {
    const at = this.lineAt(axis, n);
    const get = (t: number): Vec => (axis === 0 ? this.warp(at, t) : this.warp(t, at));
    const p = get(s), a = get(s - 0.5), b = get(s + 0.5);
    const dx = b.x - a.x, dz = b.z - a.z;
    const stretch = Math.hypot(dx, dz);
    return { x: p.x, z: p.z, dx: dx / stretch, dz: dz / stretch, stretch };
  }

  // Which pieces exist --------------------------------------------------------

  /**
   * Is there a road along `axis` line `n` between cross lines `m` and `m + 1`?
   * Avenues and highways never stop. Streets stop at highways, and some are left
   * out so blocks vary in size.
   */
  edge(axis: Axis, n: number, m: number): boolean {
    const c = this.country;
    if (c) {
      if (c.isTrunk(axis, n)) return true;
      // Everything else runs through a city or along its rim. A rim always closes, so no road ends in a field.
      if (!(axis === 0 ? c.urban(n - 1, m) || c.urban(n, m) : c.urban(m, n - 1) || c.urban(m, n))) return false;
    }
    if (this.lineClass(axis, n) !== 'street') return true;
    if (this.crossesHighway(axis, m) || this.crossesHighway(axis, m + 1)) return false;
    const [i, j] = axis === 0 ? [n, m] : [m, n];
    const near: Dir = axis === 0 ? 1 : 0;
    return !this.dropped(i, j, near);
  }

  private crossesHighway(axis: Axis, m: number): boolean { return this.lineClass(axis === 0 ? 1 : 0, m) === 'highway'; }

  /** A junction that already lost a street to a highway must not lose another. */
  private free(i: number, j: number): boolean {
    const u = this.lineClass(0, i), v = this.lineClass(1, j);
    if (u === 'highway' || v === 'highway') return false;
    if (v === 'street' && (this.lineClass(0, i - 1) === 'highway' || this.lineClass(0, i + 1) === 'highway')) return false;
    if (u === 'street' && (this.lineClass(1, j - 1) === 'highway' || this.lineClass(1, j + 1) === 'highway')) return false;
    return true;
  }

  /**
   * Left-out streets are matched in pairs: every other junction offers one street, and
   * its neighbour accepts at most one offer. So a junction loses at most one street,
   * which makes dead ends and cut-off areas impossible.
   */
  private dropped(i: number, j: number, dir: Dir): boolean {
    const even = ((i + j) & 1) === 0;
    const [oi, oj] = step(i, j, dir);
    const back = ((dir + 2) & 3) as Dir;
    return even ? this.offer(i, j) === dir && this.accepted(oi, oj) === back : this.offer(oi, oj) === back && this.accepted(i, j) === dir;
  }
  private offer(i: number, j: number): Dir | -1 {
    const h = hash(this.seed, 21, i, j);
    if (h % 100 >= 72 || !this.free(i, j)) return -1;
    const dir = ((h >>> 8) & 3) as Dir;
    const isStreet = this.lineClass(dir & 1 ? 0 : 1, dir & 1 ? i : j) === 'street';
    return isStreet && this.free(...step(i, j, dir)) ? dir : -1;
  }
  private accepted(i: number, j: number): Dir | -1 {
    let best: Dir | -1 = -1, bestHash = Infinity;
    for (const dir of [0, 1, 2, 3] as const) {
      const [oi, oj] = step(i, j, dir);
      if (this.offer(oi, oj) !== ((dir + 2) & 3)) continue;
      const h = hash(this.seed, 22, oi, oj);
      if (h < bestHash) { best = dir; bestHash = h; }
    }
    return best;
  }

  /** The roads leaving a crossing point of two lines. */
  arms(i: number, j: number): Dir[] {
    const out: Dir[] = [];
    if (this.edge(1, j, i)) out.push(0);
    if (this.edge(0, i, j)) out.push(1);
    if (this.edge(1, j, i - 1)) out.push(2);
    if (this.edge(0, i, j - 1)) out.push(3);
    return out;
  }

  /** Two arms in a straight line is just a road passing through, such as a highway crossing a closed street. */
  isJunction(arms: Dir[]): boolean { return arms.length > 2 || (arms.length === 2 && (arms[0]! & 1) !== (arms[1]! & 1)); }

  /** How far along the road, in s, the junction reaches from its centre. */
  private reach(axis: Axis, n: number, m: number, corner: boolean): number {
    const other: Axis = axis === 0 ? 1 : 0;
    const p = this.point(axis, n, this.lineAt(other, m));
    const q = this.point(other, m, this.lineAt(axis, n));
    const cos = Math.abs(p.dx * q.dx + p.dz * q.dz);
    const sin = Math.sqrt(1 - cos * cos);
    const self = ROADS[this.lineClass(axis, n)].half, cross = ROADS[this.lineClass(other, m)].half;
    return ((cross + self * cos) / sin + (corner ? (self > 6 ? 20 : 12) : CORNER)) / p.stretch;
  }

  junction(i: number, j: number): Junction | null {
    const dirs = this.arms(i, j);
    if (!this.isJunction(dirs)) return null;
    const corner = dirs.length === 2;
    return {
      i, j,
      arms: dirs.map((dir) => {
        const axis: Axis = dir & 1 ? 0 : 1;
        const n = axis === 0 ? i : j, m = axis === 0 ? j : i;
        const centre = this.lineAt(axis === 0 ? 1 : 0, m);
        const r = this.reach(axis, n, m, corner);
        return { dir, roadClass: this.lineClass(axis, n), s: centre + (dir < 2 ? r : -r) };
      }),
    };
  }

  // Chunks ----------------------------------------------------------------------

  /** Everything road-like in one chunk. The same seed and coordinates always give the same answer. */
  chunk(cx: number, cz: number): ChunkRoads {
    const lo: [number, number] = [cx * CHUNK, cz * CHUNK];
    const junctions: Junction[] = [];
    const segments: Segment[] = [];
    const lines = (axis: Axis): number[] => {
      const per = CHUNK / SPACING[axis], first = (axis === 0 ? cx : cz) * per;
      return Array.from({ length: per }, (_, k) => first + k);
    };
    const found = new Map<string, Junction>();
    for (const i of lines(0)) for (const j of lines(1)) {
      const node = this.junction(i, j);
      if (node) { junctions.push(node); found.set(`${i},${j}`, node); }
    }
    for (const axis of [0, 1] as const) {
      const other: Axis = axis === 0 ? 1 : 0;
      const start = lo[other], end = start + CHUNK;
      const cross = lines(other);
      for (const n of lines(axis)) {
        const roadClass = this.lineClass(axis, n);
        // Walk along the line through this chunk, one stretch between cross lines at a time.
        let open: Segment | null = null;
        for (let k = 0; k <= cross.length; k++) {
          const m = cross[0]! - 1 + k; // the stretch from cross line m to m + 1
          const exists = this.edge(axis, n, m);
          const before = k > 0 ? found.get(axis === 0 ? `${n},${m}` : `${m},${n}`) : undefined;
          if (exists && !open) {
            const arm = before?.arms.find((a) => a.dir === (axis === 0 ? 1 : 0));
            open = { axis, line: n, roadClass, from: arm ? arm.s : start, to: end, fromJunction: arm ? before!.arms.length : 0, toJunction: 0 };
          }
          if (!open) continue;
          if (k === cross.length) { segments.push(open); break; }
          const next = found.get(axis === 0 ? `${n},${m + 1}` : `${m + 1},${n}`);
          const arm = next?.arms.find((a) => a.dir === (axis === 0 ? 3 : 2));
          if (arm) {
            open.to = arm.s;
            open.toJunction = next!.arms.length;
            segments.push(open);
            open = null;
          }
        }
      }
    }
    return { cx, cz, origin: this.warp(lo[0] + CHUNK / 2, lo[1] + CHUNK / 2), segments, junctions };
  }

  /** A good place to begin: the right-hand lane of the avenue nearest the middle of the map, between junctions. */
  start(line = 0, cross = 0): Vec & { yaw: number; line: number; s: number } {
    while (this.lineClass(0, line) !== 'avenue') line++;
    const s = (this.lineAt(1, cross) + this.lineAt(1, cross + 1)) / 2;
    const p = this.point(0, line, s);
    const side = laneOffset('avenue', 1);
    return { x: p.x - p.dz * side, z: p.z + p.dx * side, yaw: Math.atan2(p.dx, p.dz), line, s };
  }
}

/** Metres from the centre line to the middle of a lane, counting from the median. */
export function laneOffset(c: RoadClass, lane: number): number {
  const r = ROADS[c];
  return r.median + (lane + 0.5) * r.laneWidth;
}

function step(i: number, j: number, dir: Dir): [number, number] {
  return dir === 0 ? [i + 1, j] : dir === 1 ? [i, j + 1] : dir === 2 ? [i - 1, j] : [i, j - 1];
}
