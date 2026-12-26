/** Harbour basins and ponds as triangles: an opening in the ground, walls down to the water, and the water itself. */
import { KERB } from './blocks.ts';
import type { Pool } from './city.ts';
import type { Vec } from './roads.ts';

export const POOL_VERTS = 2400, POOL_INDEX = 5400;
/** How far from its edge a pool counts as open water, in metres. */
export const SHORE = 3;
/** Walls go on below the water by this much, so waves never show a gap. */
const DIP = 0.5;

export class PoolBuffer {
  readonly pos = new Float32Array(POOL_VERTS * 3);
  readonly normal = new Float32Array(POOL_VERTS * 3);
  /** Per corner: 0 water or 1 wall; metres from the edge (water) or above the water (wall); depth of the water; metres along the wall. */
  readonly data = new Float32Array(POOL_VERTS * 4);
  /** First the openings, lying in the ground, then walls and water. */
  readonly index = new Uint16Array(POOL_INDEX);
  verts = 0;
  indices = 0;
  /** How many of the index numbers belong to the openings. */
  openings = 0;
}

export function buildPools(pools: readonly Pool[], origin: Vec, out: PoolBuffer): void {
  out.verts = out.indices = 0;
  const vert = (x: number, y: number, z: number, n: readonly [number, number, number], data: readonly [number, number, number, number]): number => {
    const v = out.verts++;
    out.pos.set([x - origin.x, y, z - origin.z], v * 3);
    out.normal.set(n, v * 3);
    out.data.set(data, v * 4);
    return v;
  };
  const tri = (a: number, b: number, c: number): void => { out.index[out.indices++] = a; out.index[out.indices++] = b; out.index[out.indices++] = c; };
  const up = [0, 1, 0] as const;
  /** Triangles that look up whichever way round the outline runs. */
  const flat = (turned: boolean) => (a: number, b: number, c: number): void => { if (turned) tri(a, c, b); else tri(a, b, c); };
  for (const { points: p } of pools) {
    // From the middle outwards: a round pond has dents, and a fan from its edge would reach across them.
    const floor = flat(turns(p)), first = out.verts, mid = centre(p);
    for (const q of p) vert(q.x, KERB, q.z, up, [0, 0, 0, 0]);
    const hub = vert(mid.x, KERB, mid.z, up, [0, 0, 0, 0]);
    p.forEach((_, k) => floor(first + k, first + ((k + 1) % p.length), hub));
  }
  out.openings = out.indices;
  for (const { kind, points: p, level, deep } of pools) {
    const n = p.length, floor = flat(turns(p)), mid = centre(p), pond = kind === 'pond';
    // Directions into the water, one for each side.
    const into = p.map((a, k) => { const b = p[(k + 1) % n]!, len = Math.hypot(b.x - a.x, b.z - a.z) || 1, x = (b.z - a.z) / len, z = -(b.x - a.x) / len, s = (mid.x - a.x) * x + (mid.z - a.z) * z < 0 ? -1 : 1; return { x: x * s, z: z * s, s }; });
    const room = Math.min(...into.map((d, k) => (mid.x - p[k]!.x) * d.x + (mid.z - p[k]!.z) * d.z)), shore = Math.min(SHORE, room * 0.7);
    let along = 0;
    p.forEach((a, k) => {
      const b = p[(k + 1) % n]!, d = into[k]!, len = Math.hypot(b.x - a.x, b.z - a.z), dir = [d.x, 0, d.z] as const, high = KERB - level;
      const v = vert(a.x, KERB, a.z, dir, [1, high, deep, along]);
      vert(b.x, KERB, b.z, dir, [1, high, deep, along + len]);
      vert(a.x, level - DIP, a.z, dir, [1, -DIP, deep, along]);
      vert(b.x, level - DIP, b.z, dir, [1, -DIP, deep, along + len]);
      if (d.s > 0) { tri(v, v + 1, v + 2); tri(v + 1, v + 3, v + 2); } else { tri(v, v + 2, v + 1); tri(v + 1, v + 2, v + 3); }
      along += len;
    });
    const rim = out.verts;
    for (const a of p) vert(a.x, level, a.z, up, [0, 0, pond ? 0.12 : deep, 0]);
    p.forEach((a, k) => {
      // Moved in from both sides that meet here, so the distance to each of them is right.
      const d = into[k]!, e = into[(k + n - 1) % n]!, s = shore / Math.max(0.3, 1 + d.x * e.x + d.z * e.z);
      vert(a.x + (d.x + e.x) * s, level, a.z + (d.z + e.z) * s, up, [0, shore, pond ? deep * 0.8 : deep, 0]);
    });
    const hub = vert(mid.x, level, mid.z, up, [0, shore, deep, 0]);
    for (let k = 0; k < n; k++) {
      const q = (k + 1) % n;
      floor(rim + k, rim + q, rim + n + k);
      floor(rim + q, rim + n + q, rim + n + k);
      floor(rim + n + k, rim + n + q, hub);
    }
  }
}

/** True if an outline, followed in order, has to be turned round for its triangles to look up. */
function turns(p: readonly Vec[]): boolean {
  let area = 0;
  p.forEach((a, k) => { const b = p[(k + 1) % p.length]!; area += a.x * b.z - b.x * a.z; });
  return area > 0;
}
function centre(p: readonly Vec[]): Vec {
  let x = 0, z = 0;
  for (const a of p) { x += a.x; z += a.z; }
  return { x: x / p.length, z: z / p.length };
}
