/** Open country: the shape and colour of the ground between the roads, and everything that stands on it. */
import { clamp, lerp } from '../core/maths.ts';
import { mulberry32 } from '../core/rng.ts';
import { CAR_PAINT, Frame, leafOf, medianWall, pick, range, type BlockContent, type PropKind } from './city.ts';
import { BIOMES, SEA, STOP_DEPTH, STOP_LENGTH, type Country, type Spot, type Stop, type Stretch } from './country.ts';
import { hash, hash01, noise2 } from './noise.ts';
import { ROADS, type Axis, type RoadMap, type Vec } from './roads.ts';
import { BOARD_TEXTS, HIGHWAY_SHOPS } from './shops.ts';

/** Cells of the ground grid across a block: ten metres each way. */
const NU = 10, NV = 20;
const HALF = ROADS.highway.half;
export const LAND_VERTS = 2 * ((NU + 1) * (NV + 1) + (NV + 1) * 4 + 10), LAND_INDEX = 2 * (NU * NV * 6 + NV * 24);
/** Kinds of ground, for the renderer. */
export const LAND = { ground: 0, rows: 1, metal: 2 } as const;

export class LandBuffer {
  readonly pos = new Float32Array(LAND_VERTS * 3);
  readonly normal = new Float32Array(LAND_VERTS * 3);
  readonly colour = new Float32Array(LAND_VERTS * 3);
  /** Height above the water, kind of ground, and a coordinate across the rows of a field. */
  readonly extra = new Float32Array(LAND_VERTS * 3);
  readonly index = new Uint16Array(LAND_INDEX);
  verts = 0;
  indices = 0;
}

type Rgb = readonly [number, number, number];
const GRASS: Rgb = [0.1, 0.15, 0.042];
const GROUND: readonly Rgb[] = [[0.115, 0.16, 0.045], [0.06, 0.095, 0.03], [0.12, 0.145, 0.05], [0.44, 0.27, 0.145], [0.13, 0.15, 0.06]];
const ROCK: readonly Rgb[] = [[0.2, 0.18, 0.15], [0.15, 0.14, 0.12], [0.22, 0.21, 0.19], [0.36, 0.165, 0.085], [0.25, 0.23, 0.2]];
const SAND: Rgb = [0.52, 0.43, 0.29];
const CROPS: readonly Rgb[] = [[0.36, 0.27, 0.075], [0.42, 0.36, 0.035], [0.1, 0.19, 0.035], [0.16, 0.1, 0.06], [0.3, 0.25, 0.12], [0.13, 0.17, 0.05]];
const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** One block of open land: corners in plan coordinates and the highway along one side, if there is one. */
export interface WildBlock { i: number; j: number; u0: number; u1: number; v0: number; v1: number; road: { axis: Axis; line: number; /** Which way the land lies from the road. */ side: 1 | -1 } | null; near: Spot; crop: number }

export function wildBlock(map: RoadMap, i: number, j: number): WildBlock {
  const c = map.country!, u0 = map.lineAt(0, i), u1 = map.lineAt(0, i + 1), v0 = map.lineAt(1, j), v1 = map.lineAt(1, j + 1);
  const road: WildBlock['road'] = c.isTrunk(0, i) ? { axis: 0, line: i, side: 1 } : c.isTrunk(0, i + 1) ? { axis: 0, line: i + 1, side: -1 }
    : c.isTrunk(1, j) ? { axis: 1, line: j, side: 1 } : c.isTrunk(1, j + 1) ? { axis: 1, line: j + 1, side: -1 } : null;
  const near = c.nearest((u0 + u1) / 2, (v0 + v1) / 2), w = c.mix(near.stretch, near.s), h = hash01(map.seed, 81, i, j);
  return { i, j, u0, u1, v0, v1, road, near, crop: w[0]! > 0.5 && h < 0.8 ? 1 + Math.floor(h * 7.49) : 0 };
}

/** World position of a plan point in a block. Close to the highway it is measured straight out from the road, so land and tarmac share an edge. */
export function landAt(map: RoadMap, b: WildBlock, u: number, v: number): Vec {
  const w = map.warp(u, v);
  if (!b.road) return w;
  const { axis, line } = b.road, d = (axis === 0 ? u : v) - map.lineAt(axis, line), t = smooth(HALF + 2, 62, Math.abs(d));
  if (t === 1) return w;
  const p = beside(map, axis, line, axis === 0 ? v : u, d);
  return { x: lerp(p.x, w.x, t), z: lerp(p.z, w.z, t) };
}
/** The point `d` metres beside a road, growing with u or v. */
export function beside(map: RoadMap, axis: Axis, line: number, s: number, d: number): Vec {
  const p = map.point(axis, line, s);
  return axis === 0 ? { x: p.x + p.dz * d, z: p.z - p.dx * d } : { x: p.x - p.dz * d, z: p.z + p.dx * d };
}

const spotIn = (map: RoadMap, b: WildBlock, u: number, v: number): Spot => {
  const { axis, line, stretch } = b.near;
  return { axis, line, stretch, s: axis === 0 ? v : u, d: (axis === 0 ? u : v) - map.lineAt(axis, line) };
};
const heightIn = (map: RoadMap, b: WildBlock, u: number, v: number): number => map.country!.heightNear(u, v, spotIn(map, b, u, v));

/** Adds the ground of a block to a mesh. */
export function buildLand(map: RoadMap, b: WildBlock, origin: Vec, out: LandBuffer): void {
  const c = map.country!, first = out.verts, { seed } = map;
  const lerpTo = (from: number, to: number, k: number, n: number, axis: Axis): number => {
    if (b.road?.axis !== axis) return lerp(from, to, k / n);
    return b.road.side > 0 ? lerp(from + HALF, to, k / n) : lerp(from, to - HALF, k / n);
  };
  const vert = (x: number, y: number, z: number, n: Rgb, col: Rgb, depth: number, kind: number, row: number): number => {
    const v = out.verts++;
    out.pos.set([x - origin.x, y, z - origin.z], v * 3);
    out.normal.set(n, v * 3);
    out.colour.set(col, v * 3);
    out.extra.set([depth, kind, row], v * 3);
    return v;
  };
  for (let n = 0; n <= NV; n++) for (let k = 0; k <= NU; k++) {
    const u = lerpTo(b.u0, b.u1, k, NU, 0), v = lerpTo(b.v0, b.v1, n, NV, 1), p = landAt(map, b, u, v), at = spotIn(map, b, u, v);
    const h = c.heightNear(u, v, at), hu = heightIn(map, b, u + 3, v) - h, hv = heightIn(map, b, u, v + 3) - h, len = Math.hypot(hu, 3, hv);
    const w = c.mix(at.stretch, at.s), open = c.wild(u, v, at.stretch.town), steep = smooth(0.32, 0.75, Math.hypot(hu, hv) / 3), far = Math.abs(at.d);
    const patchy = 0.5 + 0.7 * noise2(seed ^ 0x91, u / 170, v / 170), dry = 0.75 + 0.55 * patchy;
    const beach = w[4]! > 0.01 ? smooth(4.2, 1.2, h - SEA) : 0, rows = b.crop > 0 && far > 34;
    const col = [0, 1, 2].map((q) => {
      let ground = 0, rock = 0;
      for (let m = 0; m < 5; m++) { ground += w[m]! * GROUND[m]![q]!; rock += w[m]! * ROCK[m]![q]!; }
      // Desert rock lies in bands.
      if (w[3]! > 0.5) rock *= 0.8 + 0.35 * (Math.abs((h / 9) % 1) > 0.5 ? 1 : 0);
      if (rows) ground = CROPS[b.crop - 1]![q]!;
      const land = lerp(ground * dry, rock, steep);
      return lerp(GRASS[q]!, lerp(land, SAND[q]!, beach), open);
    }) as unknown as Rgb;
    // The edge tucks in under the tarmac, and the ground at a stop lies just below its paving.
    const edge = b.road !== null && far < HALF + 1, paved = far < STOP_DEPTH + 8 && at.stretch.stops.some((q) => Math.abs(at.s - q.s) < STOP_LENGTH + 12);
    vert(p.x, Math.max(h, SEA) - (edge ? 0.04 : paved ? 0.06 : 0), p.z, h < SEA ? [0, 1, 0] : [-hu / len, 3 / len, -hv / len], col, h - SEA, rows ? LAND.rows : LAND.ground, b.crop % 2 ? u - b.u0 : v - b.v0);
  }
  const add = (...t: number[]) => { for (const q of t) out.index[out.indices++] = q; };
  for (let n = 0; n < NV; n++) for (let k = 0; k < NU; k++) {
    const a = first + n * (NU + 1) + k, e = a + NU + 1;
    // Cut each square along its flatter diagonal.
    const y = (q: number) => out.pos[q * 3 + 1]!;
    if (Math.abs(y(a) - y(e + 1)) < Math.abs(y(a + 1) - y(e))) add(a, e, e + 1, a, e + 1, a + 1); else add(a, e, a + 1, a + 1, e, e + 1);
  }
  // Guard rails where the road runs along the sea.
  if (!b.road) return;
  const { axis, line, side } = b.road, n = axis === 0 ? NV : NU, lo = axis === 0 ? b.v0 : b.u0, hi = axis === 0 ? b.v1 : b.u1;
  let last = -1;
  for (let k = 0; k <= n; k++) {
    const s = lerp(lo, hi, k / n);
    if (!railed(c, b.near.stretch, s, side)) { last = -1; continue; }
    const p = beside(map, axis, line, s, side * (HALF + 0.5)), y = c.roadHeight(axis, line, s), q = beside(map, axis, line, s, side * HALF), nx = (q.x - p.x) * 2, nz = (q.z - p.z) * 2;
    const a = vert(p.x, y + 0.42, p.z, [nx, 0.2, nz], [0.42, 0.43, 0.44], 9, LAND.metal, 0);
    vert(p.x, y + 0.78, p.z, [nx, 0.6, nz], [0.5, 0.51, 0.52], 9, LAND.metal, 0);
    if (last >= 0) add(last, last + 1, a, last + 1, a + 1, a, a, last + 1, last, a, a + 1, last + 1);
    last = a;
  }
}
const railed = (c: Country, t: Stretch, s: number, side: 1 | -1): boolean => side === t.seaSide && c.mix(t, s)[4]! > 0.35 && !t.stops.some((p) => c.sideOf(t.axis, p.sign) === side && Math.abs(p.s - s) < STOP_LENGTH + 20);

/** The ground of a block with its half of the road, for the physics. */
export function landShape(map: RoadMap, b: WildBlock, origin: Vec): { vertices: Float32Array; indices: Uint32Array } {
  const cols = NU + 2, rows = NV + 2, vertices: number[] = [], indices: number[] = [];
  const line = (k: number, n: number, from: number, to: number, axis: Axis): number => {
    // One extra line: the middle of the road, or a repeat of the border where there is none.
    if (b.road?.axis !== axis) return lerp(from, to, Math.min(k, n) / n);
    if (b.road.side > 0) return k === 0 ? from : lerp(from + HALF, to, (k - 1) / n);
    return k === n + 1 ? to : lerp(from, to - HALF, k / n);
  };
  for (let n = 0; n < rows; n++) for (let k = 0; k < cols; k++) {
    const u = line(k, NU, b.u0, b.u1, 0), v = line(n, NV, b.v0, b.v1, 1), p = landAt(map, b, u, v);
    vertices.push(p.x - origin.x, Math.max(SEA, heightIn(map, b, u, v)), p.z - origin.z);
    if (k < cols - 1 && n < rows - 1) { const a = n * cols + k, e = a + cols; indices.push(a, e, a + 1, a + 1, e, e + 1); }
  }
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
}

// What stands there -------------------------------------------------------------------------

type Rand = () => number;
/** Trees and stones per block for each kind of land, in the order of BIOMES. */
const GROWTH: readonly { n: number; kinds: readonly PropKind[]; scale: [number, number] }[] = [
  { n: 3, kinds: ['tree', 'poplar', 'bush', 'tree'], scale: [0.9, 1.5] },
  { n: 74, kinds: ['conifer', 'conifer', 'conifer', 'tree', 'conifer', 'bush'], scale: [0.9, 1.7] },
  { n: 24, kinds: ['conifer', 'tree', 'rock', 'conifer', 'bush'], scale: [0.8, 1.5] },
  { n: 26, kinds: ['cactus', 'rock', 'bush', 'cactus', 'rock', 'bush'], scale: [0.6, 1.5] },
  { n: 17, kinds: ['palm', 'bush', 'tree', 'rock', 'bush'], scale: [0.8, 1.3] },
];

export function landThings(map: RoadMap, b: WildBlock): BlockContent {
  const out: BlockContent = { parts: [], props: [], signs: [], solids: [], patches: [], pools: [] };
  const c = map.country!, r = mulberry32(hash(map.seed, 82, b.i, b.j)), { stretch: t } = b.near, w = c.mix(t, b.near.s);
  const open = c.wild((b.u0 + b.u1) / 2, (b.v0 + b.v1) / 2, t.town);
  let sum = r(), kind = 0;
  while (kind < 4 && (sum -= w[kind]!) > 0) kind++;
  const g = GROWTH[kind]!, beachy = kind === 4;
  const free = (at: Spot): boolean => Math.abs(at.d) > 24 && !(Math.abs(at.d) < STOP_DEPTH + 6 && t.stops.some((p) => c.sideOf(t.axis, p.sign) === Math.sign(at.d) && Math.abs(p.s - at.s) < STOP_LENGTH + 15));
  const stand = (u: number, v: number, what: PropKind, size: number): void => {
    const at = spotIn(map, b, u, v);
    if (!free(at)) return;
    const h = c.heightNear(u, v, at);
    if (h < SEA + (what === 'rock' ? -1 : 1.6)) return;
    // Trees thin out on cliffs.
    if (what !== 'rock' && Math.abs(c.heightNear(u + 4, v, { ...at, ...(at.axis === 0 ? { d: at.d + 4 } : { s: at.s + 4 }) }) - h) > 3.2) return;
    const p = landAt(map, b, u, v), colour = what === 'rock' ? (kind === 3 ? 0xb0714a : 0x8f8b84) : what === 'cactus' ? 0x6f8a4e : what === 'palm' ? 0x7d9a4a : leafOf(r, 'classic');
    new Frame(out, p.x, p.z, 0, 1, 1, h - 0.12).prop(what, 0, 0, r() * 6.28, size, colour, r(), 0);
  };
  const n = Math.round(g.n * (0.35 + 0.65 * open) * range(r, 0.6, 1.2));
  // Woods and bushes grow in clumps with clearings between them.
  if (!b.crop) for (let k = 0; k < n * 2; k++) {
    const u = lerp(b.u0, b.u1, r()), v = lerp(b.v0, b.v1, r()), thick = 0.5 + 0.75 * noise2(map.seed + 91, u / 70, v / 70);
    if (thick > (kind === 1 ? 0.36 : 0.52)) stand(u, v, pick(r, g.kinds), range(r, ...g.scale) * (0.75 + 0.5 * thick));
  }
  else {
    // Fields: a hedge row on one border, bales on stubble, a farm now and then.
    if (r() < 0.45) for (let v = b.v0 + 6; v < b.v1; v += range(r, 9, 22)) stand(b.u1 - 2, v, r() < 0.4 ? 'bush' : r() < 0.6 ? 'poplar' : 'tree', range(r, 0.8, 1.25));
    if (b.crop === 5) for (let k = 0; k < 9; k++) stand(lerp(b.u0 + 8, b.u1 - 8, r()), lerp(b.v0 + 8, b.v1 - 8, r()), 'bale', 1);
    else if (r() < 0.16) farm(map, b, out, r, stand);
  }
  if (beachy && b.road?.side === t.seaSide) for (let k = 0; k < 5; k++) { const s = r(), d = range(r, 25, 50); if (b.road.axis === 0) stand(b.road.side > 0 ? b.u0 + d : b.u1 - d, lerp(b.v0, b.v1, s), 'palm', range(r, 0.8, 1.2)); else stand(lerp(b.u0, b.u1, s), b.road.side > 0 ? b.v0 + d : b.v1 - d, 'palm', range(r, 0.8, 1.2)); }
  if (b.road) roadside(map, b, out, r);
  return out;
}

function farm(map: RoadMap, b: WildBlock, out: BlockContent, r: Rand, stand: (u: number, v: number, what: PropKind, size: number) => void): void {
  const u = (b.u0 + b.u1) / 2, v = lerp(b.v0, b.v1, range(r, 0.3, 0.7)), at = spotIn(map, b, u, v);
  if (Math.abs(at.d) < 45) return;
  const p = landAt(map, b, u, v), f = new Frame(out, p.x, p.z, r() * 6.28, 60, 50, heightIn(map, b, u, v) - 0.9), red = pick(r, [0x8c2f26, 0x8c2f26, 0xd9d2c2, 0x6d4a34]);
  f.part('box', -12, 0, 0, 12, 6.4, 18, red, 'siding', { seed: 0.02 });
  f.part('gable', -12, 6.4, 0, 19, 3.6, 13, 0x5b5f63, 'metal', { turn: Math.PI / 2 });
  f.solid(-12, 0, 12, 18, 8);
  f.part('cylinder', -22, 0, 4, 4.6, 12.5, 4.6, 0xb9bdbd, 'metal');
  f.part('cylinder', -22, 12.5, 4, 4.7, 1, 4.7, 0x8f9496, 'plain');
  f.solid(-22, 4, 4, 4, 12);
  f.part('box', 10, 0, 4, 11, 4.2, 9, pick(r, [0xe4e0d6, 0xc9d3d6, 0xd9cfb4]), 'siding', { seed: r() });
  f.part('gable', 10, 4.2, 4, 12, 2.8, 10, 0x4a4644, 'shingle');
  f.solid(10, 4, 11, 9, 6);
  for (const [x, z] of [[18, -6], [20, 10], [2, 16], [-2, -14]] as const) f.prop('tree', x, z, r() * 6, range(r, 1, 1.5), leafOf(r, 'classic'), r(), 0.8);
  f.prop(pick(r, ['truck', 'suv', 'van'] as const), 0, -2, r() * 6, 1, pick(r, CAR_PAINT), r(), 0.85);
  stand(u + 20, v + 24, 'bale', 1);
}

// Along the highway ----------------------------------------------------------------------------

/** One board beside the road: rows of text. */
export interface Board { s: number; sign: 1 | -1; rows: { place?: number; km?: number; guide?: number }[] }
/** Texts on the guide signs, by number. Names of towns come after those of the cities. */
export const GUIDE_TEXT = ['WELCOME TO', 'FUEL · FOOD', 'REST AREA', 'EXIT  ↗', 'HIGHWAY'] as const;
const TOWN_NAME_FROM = 32;

/** Every sign along one stretch for one direction of travel, in no special order. */
export function boards(t: Stretch, sign: 1 | -1): Board[] {
  const out: Board[] = [], to = sign > 0 ? t.to : t.from, from = sign > 0 ? t.from : t.to, along = (q: { u: number; v: number }) => (t.axis === 0 ? q.v : q.u);
  /** Where the built-up area of a city begins, about. */
  const edge = (q: typeof to, way: number) => along(q) + way * q.r;
  const start = edge(from, sign), end = edge(to, -sign), half = (t.axis === 0 ? t.town.v1 - t.town.v0 : t.town.u1 - t.town.u0) / 2;
  const km = (a: number, b: number) => Math.max(1, Math.round(Math.abs(a - b) / 1000));
  const add = (s: number, ...rows: Board['rows']) => out.push({ s, sign, rows });
  const town = TOWN_NAME_FROM + t.town.name;
  for (const away of [3300, 6300]) { const s = start + sign * away; add(s, { place: town, km: km(s, t.town.s) }, { place: to.name, km: km(s, end) }); }
  for (const away of [900, 4200]) { const s = t.town.s + sign * (half + away); add(s, { place: to.name, km: km(s, end) }); }
  add(t.town.s - sign * (half + 380), { guide: 0 }, { place: town });
  add(along(to) - sign * (to.r * 1.12 + 1560), { guide: 0 }, { place: to.name });
  for (const p of t.stops) if (p.sign === sign) {
    const what = p.kind === 'fuel' ? 1 : 2;
    add(p.s - sign * 1230, { guide: what }, { km: 1 });
    add(p.s - sign * 262, { guide: what }, { guide: 3 });
  }
  return out;
}

function roadside(map: RoadMap, b: WildBlock, out: BlockContent, r: Rand): void {
  const c = map.country!, { axis, line, side } = b.road!, t = b.near.stretch, lo = axis === 0 ? b.v0 : b.u0, hi = axis === 0 ? b.v1 : b.u1;
  // Drivers on this side of the road travel this way.
  const sign = (c.sideOf(axis, 1) === side ? 1 : -1) as 1 | -1;
  /** A frame beside the road. Its front (+z) looks at oncoming traffic, or at the road itself. */
  const frame = (s: number, d: number, face: 'traffic' | 'road'): Frame => {
    const p = beside(map, axis, line, s, side * d), q = map.point(axis, line, s), dx = q.dx * sign, dz = q.dz * sign;
    return new Frame(out, p.x, p.z, face === 'traffic' ? Math.atan2(-dx, -dz) : Math.atan2(dz, -dx), 1, 1, c.roadHeight(axis, line, s));
  };
  // The wall down the middle, built once for both directions.
  // It is made of short pieces, like a real one, so it follows the hills.
  if (side === 1) for (let s = lo; s < hi - 0.5; s += 4) {
    const m = Math.min(s + 2, hi), q = map.point(axis, line, m), y = c.roadHeight(axis, line, m);
    medianWall(new Frame(out, q.x, q.z, Math.atan2(q.dx, q.dz), 1, 1, y), 3.97, 0.3);
  }
  for (const q of boards(t, sign)) if (q.s >= lo && q.s < hi) board(frame(q.s, HALF + 5.4, 'traffic'), q);
  for (const p of t.stops) if (p.sign === sign && p.s >= lo && p.s < hi) stop(frame(p.s, 45, 'road'), p, mulberry32(hash(map.seed, 83, Math.round(p.s), line)));
  const s = lerp(lo, hi, r()), busy = t.stops.some((p) => Math.abs(p.s - s) < 700) || boards(t, sign).some((q) => Math.abs(q.s - s) < 160);
  if (busy) return;
  const roll = r();
  if (roll < 0.09) {
    const f = frame(s, HALF + 2, 'traffic');
    f.prop('post', 0, 0, 0, 1, 0xffffff, 0.5, 0);
    f.sign('road', 3, 0, 2.6, 0.08, 0.95, 1.2, false);
  } else if (roll < 0.2 && !railed(c, t, s, side)) {
    const f = frame(s, HALF + 13, 'traffic');
    for (const x of [-3.2, 3.2]) f.part('box', x, -0.8, -0.3, 0.3, 4.8, 0.3, 0x5a4b3c, 'plain');
    f.part('box', 0, 3.4, -0.2, 10.4, 3, 0.25, 0x3a3d40, 'plain');
    f.sign('billboard', Math.floor(r() * BOARD_TEXTS.length), 0, 4.9, 0, 10, 2.5, true);
  }
  // Rails can be bumped into.
  const n = axis === 0 ? NV : NU;
  for (let k = 0; k < n; k++) {
    const a = lerp(lo, hi, k / n), e = lerp(lo, hi, (k + 1) / n);
    if (!railed(c, t, a, side) || !railed(c, t, e, side)) continue;
    const m = frame((a + e) / 2, HALF + 0.5, 'road');
    m.solid(0, 0, (e - a) * map.point(axis, line, a).stretch, 0.3, 0.9);
  }
}

function board(f: Frame, q: Board): void {
  const wide = 6.2, row = 1.05, high = q.rows.length * row + 0.3, low = 2.3;
  for (const x of [-2.1, 2.1]) f.part('box', x, -0.6, -0.14, 0.16, low + high + 0.6, 0.12, 0x8b9094, 'metal');
  f.part('box', 0, low, -0.06, wide, high, 0.08, 0x0f5b3c, 'plain');
  q.rows.forEach((t, k) => {
    const y = low + high - 0.15 - (k + 0.5) * row;
    if (t.guide !== undefined) f.sign('guide', t.guide, 0, y, 0, wide - 0.3, row * 0.92, false);
    if (t.place !== undefined) f.sign('place', t.place, t.km === undefined ? 0 : -0.72, y, 0, 4.5, row * 0.86, false);
    if (t.km !== undefined) f.sign('km', Math.min(31, t.km), t.place === undefined ? 0 : 2.25, y, 0, 1.55, row * 0.86, false);
  });
  for (const x of [-2.1, 2.1]) f.solid(x, -0.14, 0.3, 0.3, 4);
}

/** Petrol station or picnic place. Local +z points at the highway, x runs along it; paving lies 15 m either way. */
function stop(f: Frame, p: Stop, r: Rand): void {
  for (const x of [-62, -21, 21, 62]) f.prop('lampTall', x, x % 2 ? 13 : 13, Math.PI, 0.75, 0xffffff, 0.5, 0);
  if (p.kind === 'fuel') {
    const paint = pick(r, [0xc23b2e, 0x2e6fb0, 0xd98a26, 0x2f8a5b]);
    f.part('box', 0, 4.9, 3.5, 24, 0.9, 11, 0xe9e9e4, 'plain');
    f.part('box', 0, 5.05, 3.5, 24.2, 0.55, 11.2, paint, 'plain');
    for (const x of [-7.5, 0, 7.5]) {
      for (const z of [1.2, 5.8]) f.part('box', x, 0, z, 0.35, 4.9, 0.35, 0xd6d8d8, 'plain');
      f.part('box', x, 0, 3.5, 1.1, 0.18, 6.4, 0xb8b6b0, 'plain', { detail: 2 });
      for (const z of [2, 5]) { f.part('box', x, 0.18, z, 0.6, 1.55, 0.5, paint, 'plain', { detail: 2 }); f.part('box', x, 1.2, z, 0.64, 0.4, 0.42, 0x16191c, 'plain', { detail: 2 }); }
      f.solid(x, 3.5, 0.8, 5.2, 4);
    }
    f.part('box', 0, 0, -11.5, 22, 4.3, 9, 0xe6e2d8, 'punched', { seed: r(), shop: true });
    f.part('box', 0, 4.2, -11.5, 22.4, 0.7, 9.4, paint, 'plain');
    f.solid(0, -11.5, 22, 9, 5);
    f.sign('shop', pick(r, HIGHWAY_SHOPS), 0, 3.9, -6.9, 7, 1.35);
    f.part('box', 32, 0, 13.4, 0.5, 9.4, 0.5, 0xc8caca, 'plain');
    f.part('box', 32, 6.4, 13.4, 0.36, 3, 4.2, paint, 'plain');
    f.sign('guide', 1, 32.45, 8.4, 13.4, 3.9, 0.9, true, Math.PI / 2);
    f.sign('guide', 1, 31.55, 8.4, 13.4, 3.9, 0.9, true, -Math.PI / 2);
    f.solid(32, 13.4, 0.5, 0.5, 6);
    for (const x of [-36, -33, -30, 15, 18, 40]) if (r() < 0.55) f.prop(pick(r, ['sedan', 'suv', 'van'] as const), x, -11, r() < 0.5 ? 0 : Math.PI, 1, pick(r, CAR_PAINT), r(), 0);
    if (r() < 0.7) f.prop('truck', -54, -8, Math.PI / 2, 1, 0xdcdcd8, r(), 0);
  } else {
    f.part('box', 6, 0, -11, 9, 3.2, 6, 0xb08863, 'brick', { seed: 0.4 });
    f.part('gable', 6, 3.2, -11, 10, 1.9, 7.4, 0x4a4644, 'shingle');
    f.solid(6, -11, 9, 6, 4);
    for (const x of [-44, -32, -20, 28, 40]) { f.prop('bench', x, -14.5, 0, 1, 0xffffff, 0.5, 0); if (r() < 0.8) f.prop('tree', x + 5, -18, r() * 6, range(r, 0.9, 1.3), leafOf(r, 'classic'), r(), -0.1); }
    for (const x of [-50, -40, -36, 18, 34]) if (r() < 0.5) f.prop(pick(r, ['sedan', 'suv', 'van', 'truck'] as const), x, -8, r() < 0.5 ? 0 : Math.PI, 1, pick(r, CAR_PAINT), r(), 0);
  }
}
export { BIOMES };
