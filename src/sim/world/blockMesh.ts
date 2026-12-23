/** Turns blocks into ground triangles: kerbs, pavements, lawns, yards, water. Later triangles cover earlier ones. */
import { KERB, PAVEMENT, type Block, type Rim } from './blocks.ts';
import type { CityChunk, PatchKind } from './city.ts';
import type { District } from './districts.ts';
import type { Vec } from './roads.ts';

export const GROUND_VERTS = 7000;
export const GROUND_INDEX = 12000;
/** What the ground is made of. The number travels to the renderer with each vertex. */
export const GROUND = { paving: 0, grass: 1, asphalt: 2, concrete: 3, water: 4, path: 5, paint: 6, kerb: 7 } as const satisfies Record<PatchKind | 'kerb', number>;
type Kind = keyof typeof GROUND;

export class GroundBuffer {
  readonly pos = new Float32Array(GROUND_VERTS * 3);
  readonly uv = new Float32Array(GROUND_VERTS * 2);
  /** Ground kind per vertex. */
  readonly kind = new Uint8Array(GROUND_VERTS);
  readonly index = new Uint16Array(GROUND_INDEX);
  verts = 0;
  indices = 0;
}

/** Strips from the kerb inwards, as metres or (when 1 or less than nothing) up to the end of the pavement. */
type Band = [kind: Kind, from: number, to: number];
const END = Infinity;
const BANDS: Record<District, Band[]> = {
  downtown: [['paving', 0.3, END]], midrise: [['paving', 0.3, END]], waterfront: [['paving', 0.3, END]],
  residential: [['grass', 0.3, 1.5], ['path', 1.5, END]], industrial: [['concrete', 0.3, END]], country: [['grass', 0.3, END]],
};
const INSIDE: Record<District, Kind> = { downtown: 'concrete', midrise: 'concrete', residential: 'grass', industrial: 'grass', waterfront: 'paving', country: 'grass' };

export function buildGroundMesh(blocks: CityChunk['blocks'], origin: Vec, out: GroundBuffer): void {
  out.verts = 0;
  out.indices = 0;
  for (const { block, patches } of blocks) {
    const { rim } = block, n = rim.length;
    // Texture runs along the block's own streets, starting at its first corner.
    const a = rim[0]!, b = rim[Math.floor(n / 4)]!, len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const ex = (b.x - a.x) / len, ez = (b.z - a.z) / len;
    const vert = (x: number, y: number, z: number, kind: Kind): number => {
      const v = out.verts++;
      out.pos[v * 3] = x - origin.x; out.pos[v * 3 + 1] = y; out.pos[v * 3 + 2] = z - origin.z;
      out.uv[v * 2] = (x - a.x) * ex + (z - a.z) * ez;
      out.uv[v * 2 + 1] = (z - a.z) * ex - (x - a.x) * ez;
      out.kind[v] = GROUND[kind];
      return v;
    };
    const tri = (p: number, q: number, r: number): void => { out.index[out.indices++] = p; out.index[out.indices++] = q; out.index[out.indices++] = r; };
    /** A ring between two distances from the kerb. Joined sides have no pavement, so there it has no width. */
    const ring = (kind: Kind, from: number, y0: number, to: number, y1: number, verge?: Kind): void => {
      const off = (r: Rim, d: number) => Math.min(d, r.walk);
      for (let k = 0; k < n; k++) {
        const p = rim[k]!, q = rim[(k + 1) % n]!;
        if (p.walk === 0 && q.walk === 0) continue;
        const what = verge && p.walk > PAVEMENT.avenue + 0.3 && q.walk > PAVEMENT.avenue + 0.3 ? verge : kind;
        const [o0, i0, o1, i1] = [off(p, from), off(p, to), off(q, from), off(q, to)];
        const s = vert(p.x + p.nx * o0, y0, p.z + p.nz * o0, what);
        vert(p.x + p.nx * i0, y1, p.z + p.nz * i0, what);
        vert(q.x + q.nx * o1, y0, q.z + q.nz * o1, what);
        vert(q.x + q.nx * i1, y1, q.z + q.nz * i1, what);
        tri(s, s + 1, s + 2);
        tri(s + 1, s + 3, s + 2);
      }
    };
    const { district } = block.place;
    ring('kerb', 0, 0, 0.05, KERB);
    ring('kerb', 0.05, KERB, 0.3, KERB);
    for (const [kind, from, to] of BANDS[district]) ring(kind, from, KERB, to, KERB, 'grass');
    const c = centre(rim), hub = vert(c.x, KERB, c.z, INSIDE[district]);
    for (const p of rim) vert(p.x + p.nx * p.walk, KERB, p.z + p.nz * p.walk, INSIDE[district]);
    for (let k = 0; k < n; k++) tri(hub + 1 + k, hub, hub + 1 + ((k + 1) % n));

    for (const patch of patches) {
      const pts = patch.points, y = KERB;
      let area = 0;
      pts.forEach((p, k) => { const q = pts[(k + 1) % pts.length]!; area += p.x * q.z - q.x * p.z; });
      const first = out.verts;
      for (const p of pts) vert(p.x, y, p.z, patch.kind);
      for (let k = 1; k < pts.length - 1; k++) if (area > 0) tri(first, first + k + 1, first + k); else tri(first, first + k, first + k + 1);
    }
  }
}

function centre(rim: Rim[]): Vec {
  let x = 0, z = 0;
  for (const p of rim) { x += p.x; z += p.z; }
  return { x: x / rim.length, z: z / rim.length };
}

/** A gentle ramp up to pavement height, for the physics. Real kerbs would kick the car. */
export function kerbShape(block: Block, origin: Vec): { vertices: Float32Array; indices: Uint32Array } {
  const { rim } = block, n = rim.length, c = centre(rim);
  const vertices = new Float32Array((n * 2 + 1) * 3), indices: number[] = [];
  const put = (k: number, x: number, y: number, z: number) => vertices.set([x - origin.x, y, z - origin.z], k * 3);
  rim.forEach((p, k) => {
    const joined = p.walk === 0;
    put(k, p.x, joined ? KERB : -0.02, p.z);
    put(n + k, p.x + p.nx * (joined ? 0 : 0.5), KERB, p.z + p.nz * (joined ? 0 : 0.5));
    const q = (k + 1) % n;
    indices.push(k, n + k, q, n + k, n + q, q, n + k, 2 * n, n + q);
  });
  put(2 * n, c.x, KERB, c.z);
  return { vertices, indices: new Uint32Array(indices) };
}
