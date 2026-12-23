/** City blocks: the land between roads. Outlines follow the tarmac exactly, so pavement and road always meet. */
import type { Character } from './country.ts';
import type { Place } from './districts.ts';
import { armEnds, kerbCurve, type ArmEnd } from './roadMesh.ts';
import { ROADS, type Axis, type Dir, type Junction, type RoadClass, type RoadMap, type Vec } from './roads.ts';

/** Sides in walking order, with the block always on the right hand: along +u, +v, -u, -v. */
export type SideIndex = 0 | 1 | 2 | 3;
export interface Side {
  axis: Axis;
  line: number;
  /** Which stretch of the line: between cross lines `cross` and `cross + 1`. */
  cross: number;
  /** Null where no road runs along this side and the block joins its neighbour. */
  roadClass: RoadClass | null;
  /** Range of s in walking order (from > to on sides 2 and 3), clear of the junctions. */
  from: number;
  to: number;
}
/** A point on the edge of a block. (nx, nz) points into the block; `walk` is how wide the pavement is there. */
export interface Rim extends Vec { nx: number; nz: number; walk: number }
/** What a block is, without its exact outline: enough to know which buildings stand on it. */
export interface BlockPlan { i: number; j: number; place: Place; character: Character; u0: number; u1: number; v0: number; v1: number; roads: [RoadClass | null, RoadClass | null, RoadClass | null, RoadClass | null] }
export interface Block extends BlockPlan { sides: [Side, Side, Side, Side]; rim: Rim[] }

export const PAVEMENT: Record<RoadClass, number> = { street: 3.2, avenue: 4.4, highway: 5 };
/** Pavements stand this far above the road. */
export const KERB = 0.1;
const STEP = 12.5;

/** The block between lines i, i + 1 of axis 0 and lines j, j + 1 of axis 1. */
export function planBlock(map: RoadMap, i: number, j: number): BlockPlan {
  const u0 = map.lineAt(0, i), u1 = map.lineAt(0, i + 1), v0 = map.lineAt(1, j), v1 = map.lineAt(1, j + 1);
  const road = (axis: Axis, n: number, m: number) => (map.edge(axis, n, m) ? map.lineClass(axis, n) : null);
  return { i, j, u0, u1, v0, v1, place: map.placeOf(i, j), character: map.country?.characterAt((u0 + u1) / 2, (v0 + v1) / 2) ?? 'classic', roads: [road(1, j, i), road(0, i + 1, j), road(1, j + 1, i), road(0, i, j)] };
}

export function blockAt(map: RoadMap, i: number, j: number): Block {
  const plan = planBlock(map, i, j), { u0, u1, v0, v1 } = plan;
  const corners: [number, number][] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
  const nodes = corners.map(([a, b]) => map.junction(a, b));
  const ends = nodes.map((n) => (n ? armEnds(map, n) : []));
  const lines: [Axis, number, number, number, number][] = [[1, j, i, u0, u1], [0, i + 1, j, v0, v1], [1, j + 1, i, u1, u0], [0, i, j, v1, v0]];
  const sides = lines.map(([axis, line, cross, from, to], k): Side => {
    if (!plan.roads[k]) return { axis, line, cross, roadClass: null, from, to };
    const a = armOf(nodes[k]!, k as Dir), b = armOf(nodes[(k + 1) & 3]!, ((k + 2) & 3) as Dir);
    return { axis, line, cross, roadClass: plan.roads[k]!, from: a?.s ?? from, to: b?.s ?? to };
  }) as Block['sides'];

  const curved = (k: number): boolean => {
    const has = [k, (k + 1) & 3].filter((d) => ends[k]!.some((x) => x.arm.dir === d)).length;
    return has === 2 || (has === 1 && ends[k]!.length === 2);
  };
  const rim: Rim[] = [];
  for (let k = 0; k < 4; k++) {
    // The corner where side k - 1 arrives and side k leaves.
    const before = sides[(k + 3) & 3]!, after = sides[k]!, e = ends[k]!;
    const arriving = e.find((x) => x.arm.dir === ((k + 1) & 3)), leaving = e.find((x) => x.arm.dir === k);
    const walkA = walk(before), walkB = walk(after);
    if (arriving && leaving) corner(rim, kerbCurve(leaving, arriving).reverse(), walkA, walkB);
    else if (e.length === 2 && (arriving || leaving)) {
      // Outside of a bend: follow the tarmac until it leaves this block.
      const [p, q] = (((e[1]!.arm.dir - e[0]!.arm.dir) & 3) === 1 ? [e[1]!, e[0]!] : [e[0]!, e[1]!]) as [ArmEnd, ArmEnd];
      const curve = kerbCurve(p, q).filter((c) => {
        const at = map.unwarp(c.x, c.z);
        return at.u > u0 && at.u < u1 && at.v > v0 && at.v < v1;
      });
      if (curve.length > 1) corner(rim, inOrder(curve, arriving), walkA || walkB, walkA || walkB);
    } else if (!arriving && !leaving && !before.roadClass && !after.roadClass) {
      const c = map.warp(map.lineAt(0, corners[k]![0]), map.lineAt(1, corners[k]![1]));
      rim.push({ x: c.x, z: c.z, nx: 0, nz: 0, walk: 0 });
    }
    // Past a T-junction the kerb runs straight on to the end of the line; elsewhere the corner took over.
    const [, , , from, to] = lines[k]!;
    side(map, rim, { ...after, from: curved(k) ? after.from : from, to: curved((k + 1) & 3) ? after.to : to }, k & 1 ? v1 - v0 : u1 - u0, before, sides[(k + 1) & 3]!);
  }
  return { ...plan, sides, rim };
}

const armOf = (n: Junction | null, dir: Dir) => n?.arms.find((a) => a.dir === dir);
const walk = (s: Side): number => (s.roadClass ? PAVEMENT[s.roadClass] : 0);
/** Walking order arrives along one arm or leaves along another; put the curve that way round. */
function inOrder(curve: Vec[], arriving: ArmEnd | undefined): Vec[] {
  if (!arriving) return curve.reverse();
  const d = (p: Vec) => Math.hypot(p.x - arriving.mid.x, p.z - arriving.mid.z);
  return d(curve[0]!) < d(curve.at(-1)!) ? curve : curve.reverse();
}

function corner(rim: Rim[], curve: Vec[], walkA: number, walkB: number): void {
  const last = curve.length - 1;
  /** Slope at an end of a smooth curve, from its first three points. */
  const slope = (a: Vec, b: Vec, c: Vec): Vec => ({ x: 4 * b.x - 3 * a.x - c.x, z: 4 * b.z - 3 * a.z - c.z });
  curve.forEach((p, t) => {
    const a = curve[Math.max(0, t - 1)]!, b = curve[Math.min(last, t + 1)]!;
    let d = { x: b.x - a.x, z: b.z - a.z };
    if (last > 1 && t === 0) d = slope(p, curve[1]!, curve[2]!);
    if (last > 1 && t === last) { const e = slope(p, curve[last - 1]!, curve[last - 2]!); d = { x: -e.x, z: -e.z }; }
    const dx = d.x, dz = d.z, len = Math.hypot(dx, dz) || 1;
    const f = t / last;
    rim.push({ x: p.x, z: p.z, nx: -dz / len, nz: dx / len, walk: walkA + (walkB - walkA) * f });
  });
}

/** The straight run of one side, without its end points where a corner already put them. */
function side(map: RoadMap, rim: Rim[], s: Side, length: number, before: Side, next: Side): void {
  const n = Math.max(2, Math.round(length / STEP));
  const half = s.roadClass ? ROADS[s.roadClass].half : 0;
  // Joined sides stop short of the roads they run between, or their ends would lie on the tarmac.
  const pad = (other: Side) => (s.roadClass || !other.roadClass ? 0 : (ROADS[other.roadClass].half + walk(other) + 0.6) / length);
  const a = pad(before), b = 1 - pad(next);
  for (let k = 0; k <= n; k++) {
    const p = sidePoint(map, s, a + (b - a) * (k / n), half);
    const last = rim.at(-1);
    if (last && Math.hypot(last.x - p.x, last.z - p.z) < 0.5) continue;
    rim.push({ x: p.x, z: p.z, nx: -p.dz, nz: p.dx, walk: walk(s) });
  }
}

/** A point `t` (0..1) along a side in walking order, `off` metres into the block from the road's centre line. */
export function sidePoint(map: RoadMap, s: Side, t: number, off: number): { x: number; z: number; dx: number; dz: number } {
  const p = map.point(s.axis, s.line, s.from + (s.to - s.from) * t);
  const sign = s.to > s.from ? 1 : -1;
  const dx = p.dx * sign, dz = p.dz * sign;
  return { x: p.x - dz * off, z: p.z + dx * off, dx, dz };
}
