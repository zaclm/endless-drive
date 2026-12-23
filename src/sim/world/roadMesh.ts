/** Turns a chunk's roads into flat triangles: tarmac first, paint after, so later triangles cover earlier ones. */
import { STOP_LENGTH } from './country.ts';
import { laneOffset, RoadMap, ROADS, type Arm, type ChunkRoads, type Junction, type RoadClass, type Segment, type Vec } from './roads.ts';

export const MAX_VERTS = 6000;
export const MAX_INDEX = 9000;

/** Reusable buffers. One of these is filled again and again instead of creating garbage. */
export class MeshBuffer {
  readonly pos = new Float32Array(MAX_VERTS * 3);
  /** Metres across the road from its middle, plus 100 times the class of road (see LANES), and metres along it. */
  readonly uv = new Float32Array(MAX_VERTS * 2);
  readonly colour = new Uint8Array(MAX_VERTS * 4);
  readonly index = new Uint16Array(MAX_INDEX);
  verts = 0;
  indices = 0;
  /** Where the paint starts in the index: everything before it is solid road. */
  paint = 0;
}

type Rgb = readonly [number, number, number];
/** Colours are picked by eye (sRGB) but lighting needs them linear. */
const rgb = (...c: Rgb): Rgb => c.map((v) => Math.round(255 * (v / 255) ** 2.2)) as unknown as Rgb;
const TARMAC: Record<RoadClass, Rgb> = { street: rgb(92, 94, 98), avenue: rgb(80, 82, 86), highway: rgb(104, 105, 108) };
const PLAIN: ReadonlySet<Rgb> = new Set(Object.values(TARMAC));
const WHITE = rgb(235, 235, 228);
const YELLOW = rgb(236, 178, 48);
const MEDIAN = rgb(110, 122, 88), DUST = rgb(196, 160, 116);
/** The strip between the lanes is grass, or sand where a highway crosses a desert. */
function verge(map: RoadMap, seg: Segment): Rgb {
  const c = map.country, s = (seg.from + seg.to) / 2;
  if (!c?.isTrunk(seg.axis, seg.line)) return MEDIAN;
  const v = c.mix(c.on(seg.axis, seg.line, s), s)[3]! * Math.min(1, c.roadHeight(seg.axis, seg.line, s) / 2);
  return [0, 1, 2].map((k) => MEDIAN[k]! * (1 - v) + DUST[k]! * v) as unknown as Rgb;
}
/** Classes of road surface, for the renderer: where wheels run and patches lie. `plain` has no lanes. */
export const LANES = { street: 0, avenue: 1, highway: 2, plain: 3 } as const;
/** What a vertex belongs to, in the last byte of its colour. */
export const SURFACE = { tarmac: 0, median: 128, paint: 255 } as const;
const STEP = 10;
const DASH = 4, GAP = 8;
const ease = (t: number): number => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

export function buildRoadMesh(map: RoadMap, chunk: ChunkRoads, out: MeshBuffer): void {
  out.verts = 0;
  out.indices = 0;
  const o = chunk.origin;
  const vert = (x: number, z: number, c: Rgb, y = 0, across = LANES.plain * 100, along = 0): number => {
    const n = out.verts++;
    out.pos[n * 3] = x - o.x;
    out.pos[n * 3 + 1] = y;
    out.pos[n * 3 + 2] = z - o.z;
    out.uv[n * 2] = across;
    out.uv[n * 2 + 1] = along;
    out.colour.set(c, n * 4);
    out.colour[n * 4 + 3] = c === WHITE || c === YELLOW ? SURFACE.paint : PLAIN.has(c) ? SURFACE.tarmac : SURFACE.median;
    return n;
  };
  const tri = (a: number, b: number, c: number): void => {
    out.index[out.indices++] = a;
    out.index[out.indices++] = b;
    out.index[out.indices++] = c;
  };

  /** A ribbon following the road from s0 to s1, between two sideways offsets (positive is right of travel). */
  const ribbon = (seg: Segment, s0: number, s1: number, a: number | ((s: number) => number), b: number | ((s: number) => number), c: Rgb, step = STEP, lanes: number = LANES[seg.roadClass]): void => {
    if (s1 <= s0) return;
    // Counted from a round number near this piece, so it stays precise far from the start.
    const zero = Math.floor(seg.from / 1000) * 1000;
    const n = Math.max(1, Math.ceil((s1 - s0) / step));
    let last = -1;
    for (let k = 0; k <= n; k++) {
      const s = k === n ? s1 : s0 + ((s1 - s0) * k) / n, p = map.point(seg.axis, seg.line, s), y = map.heightOn(seg.axis, seg.line, s);
      const l = typeof a === 'number' ? a : a(s), h = typeof b === 'number' ? b : b(s);
      const left = vert(p.x - p.dz * l, p.z + p.dx * l, c, y, lanes * 100 + l, s - zero);
      vert(p.x - p.dz * h, p.z + p.dx * h, c, y, lanes * 100 + h, s - zero);
      if (last >= 0) { tri(last, last + 1, left); tri(last + 1, left + 1, left); }
      last = left;
    }
  };
  const dashes = (seg: Segment, s0: number, s1: number, at: number, c: Rgb): void => {
    // Counted from the start of the whole road, so a dash cut by a chunk border continues on the other side.
    for (let k = Math.floor(s0 / (DASH + GAP)); k * (DASH + GAP) < s1; k++) {
      const d = k * (DASH + GAP);
      ribbon(seg, Math.max(s0, d), Math.min(s1, d + DASH), at - 0.07, at + 0.07, c);
    }
  };

  for (const seg of chunk.segments) ribbon(seg, seg.from, seg.to, -ROADS[seg.roadClass].half, ROADS[seg.roadClass].half, TARMAC[seg.roadClass]);
  for (const j of chunk.junctions) junctionMesh(map, j, vert, tri);
  /** Stops beside a country highway: ramps off and on, and the paving between them. */
  const stops = (paint: boolean) => {
    for (const seg of chunk.segments) if (map.country?.isTrunk(seg.axis, seg.line)) for (const p of map.country.on(seg.axis, seg.line, seg.from).stops) {
      const strip = (from: number, to: number, a: (t: number) => number, b: (t: number) => number, c: Rgb) => {
        // Both ends of a stop look alike, so t only counts metres from its middle.
        const t = (s: number) => Math.abs(s - p.s), lo = Math.max(seg.from, p.s + from), hi = Math.min(seg.to, p.s + to);
        // Travelling in direction 1 the right-hand side is the positive one.
        const f = (g: (t: number) => number) => (s: number) => p.sign * g(t(s));
        if (p.sign > 0) ribbon(seg, lo, hi, f(a), f(b), c, 6, LANES.plain); else ribbon(seg, lo, hi, f(b), f(a), c, 6, LANES.plain);
      };
      const middle = (t: number) => 13 + 20 * (1 - ease((t - 72) / 118)), taper = (t: number) => ROADS.highway.half + 1.3 * Math.min(1, (STOP_LENGTH - t) / 40);
      if (!paint) {
        strip(-STOP_LENGTH, -190, () => 12.5, taper, TARMAC.highway);
        strip(190, STOP_LENGTH, () => 12.5, taper, TARMAC.highway);
        for (const e of [-1, 1]) strip(e < 0 ? -190 : 74, e < 0 ? -74 : 190, (t) => middle(t) - 2.5, (t) => middle(t) + 2.5, TARMAC.highway);
        strip(-80, 80, () => 30.4, () => 60, TARMAC.avenue);
        continue;
      }
      for (const e of [-1, 1]) for (const d of [-2.15, 2.15]) strip(e < 0 ? -168 : 84, e < 0 ? -84 : 168, (t) => middle(t) + d - 0.08, (t) => middle(t) + d + 0.08, WHITE);
      for (let x = -58; x < -24; x += 3) strip(x - 0.06, x + 0.06, () => 53.5, () => 58.5, WHITE);
      for (let x = 24; x < 46; x += 3) strip(x - 0.06, x + 0.06, () => 53.5, () => 58.5, WHITE);
    }
  };
  stops(false);
  out.paint = out.indices;

  for (const seg of chunk.segments) {
    const r = ROADS[seg.roadClass];
    const crossing = (arms: number) => (arms > 2 ? (seg.roadClass === 'highway' ? 3 : 6.5) : 0);
    const s0 = seg.from + crossing(seg.fromJunction), s1 = seg.to - crossing(seg.toJunction);
    for (const side of [-1, 1]) {
      if (seg.roadClass === 'highway') {
        ribbon(seg, s0, s1, side * r.median - 0.09, side * r.median + 0.09, YELLOW);
        const edge = side * (r.median + r.lanesPerSide * r.laneWidth);
        ribbon(seg, s0, s1, edge - 0.09, edge + 0.09, WHITE);
      } else ribbon(seg, s0, s1, side * 0.17 - 0.06, side * 0.17 + 0.06, YELLOW);
      for (let lane = 1; lane < r.lanesPerSide; lane++) dashes(seg, s0, s1, side * (r.median + lane * r.laneWidth), WHITE);
    }
    if (seg.roadClass === 'highway') ribbon(seg, s0, s1, -r.median + 0.3, r.median - 0.3, verge(map, seg));

    // Stop lines for traffic arriving at a junction, and zebra crossings except on highways.
    const ends: [number, number, number][] = [[seg.from, 1, seg.fromJunction], [seg.to, -1, seg.toJunction]];
    for (const [end, inward, arms] of ends) {
      if (arms <= 2) continue;
      const far = r.median + r.lanesPerSide * r.laneWidth;
      const stop = seg.roadClass === 'highway' ? 1.5 : 5.2;
      const a = end + inward * stop, b = end + inward * (stop + 0.45);
      // Traffic keeps right, so arriving cars are on the right of their own direction.
      const [l, h] = inward < 0 ? [r.median + 0.3, far] : [-far, -r.median - 0.3];
      ribbon(seg, Math.min(a, b), Math.max(a, b), l, h, WHITE);
      if (seg.roadClass === 'highway') continue;
      const z0 = end + inward * 0.9, z1 = end + inward * 3.9;
      for (let x = -r.half + 0.7; x < r.half - 0.6; x += 1.2) ribbon(seg, Math.min(z0, z1), Math.max(z0, z1), x, x + 0.6, WHITE);
    }
  }
  stops(true);
}

export interface ArmEnd { arm: Arm; dx: number; dz: number; mid: Vec; before: Vec; after: Vec }

/** Where each road of a junction ends: `before` is the edge facing the previous arm in turning order, `after` the next one. */
export function armEnds(map: RoadMap, node: Junction): ArmEnd[] {
  return node.arms.map((arm) => {
    const p = map.point(arm.dir & 1 ? 0 : 1, arm.dir & 1 ? node.i : node.j, arm.s);
    const sign = arm.dir < 2 ? 1 : -1;
    const half = ROADS[arm.roadClass].half;
    const dx = p.dx * sign, dz = p.dz * sign;
    return { arm, dx, dz, mid: { x: p.x, z: p.z }, before: { x: p.x + dz * half, z: p.z - dx * half }, after: { x: p.x - dz * half, z: p.z + dx * half } };
  });
}

/** The rounded corner from one arm's `after` edge to the next arm's `before` edge, both ends included. */
export function kerbCurve(from: ArmEnd, to: ArmEnd): Vec[] {
  const c = meet(from.after, from, to.before, to);
  return Array.from({ length: 7 }, (_, t) => bezier(from.after, c, to.before, t / 6));
}

/** Fills a junction: each arm's end, joined by rounded corners. */
function junctionMesh(map: RoadMap, node: Junction, vert: (x: number, z: number, c: Rgb, y?: number) => number, tri: (a: number, b: number, c: number) => void): void {
  const ends = armEnds(map, node);
  const biggest = node.arms.some((a) => a.roadClass === 'highway') ? 'highway' : node.arms.some((a) => a.roadClass === 'avenue') ? 'avenue' : 'street';
  const colour = TARMAC[biggest];
  const middle = map.warp(map.lineAt(0, node.i), map.lineAt(1, node.j));
  const rim: Vec[] = [];
  ends.forEach((e, k) => {
    rim.push(e.before, e.after);
    const next = ends[(k + 1) % ends.length]!;
    const turn = (next.arm.dir - e.arm.dir + 4) % 4;
    if (turn === 2) return; // straight across: the road edge simply carries on
    const curve = kerbCurve(e, next);
    for (let t = 1; t < 6; t++) rim.push(curve[t]!);
  });
  const centre = ends.length === 2 ? bezier(ends[0]!.mid, middle, ends[1]!.mid, 0.5) : middle;
  const hub = vert(centre.x, centre.z, colour);
  const first = hub + 1;
  for (const p of rim) vert(p.x, p.z, colour);
  for (let k = 0; k < rim.length; k++) tri(hub, first + ((k + 1) % rim.length), first + k);

  if (ends.length !== 2) return;
  // A bend: carry the double yellow line round it.
  for (const side of [-0.17, 0.17]) {
    let last = -1;
    for (let t = 0; t <= 8; t++) {
      const [a, b] = [ends[0]!.mid, ends[1]!.mid];
      const p = bezier(a, middle, b, t / 8), q = bezier(a, middle, b, t / 8 + 0.01);
      const len = Math.hypot(q.x - p.x, q.z - p.z) || 1;
      const nx = -(q.z - p.z) / len, nz = (q.x - p.x) / len;
      const l = vert(p.x + nx * (side - 0.06), p.z + nz * (side - 0.06), YELLOW);
      vert(p.x + nx * (side + 0.06), p.z + nz * (side + 0.06), YELLOW);
      if (last >= 0) { tri(last, last + 1, l); tri(last + 1, l + 1, l); }
      last = l;
    }
  }
}

function bezier(a: Vec, c: Vec, b: Vec, t: number): Vec {
  const m = 1 - t;
  return { x: m * m * a.x + 2 * m * t * c.x + t * t * b.x, z: m * m * a.z + 2 * m * t * c.z + t * t * b.z };
}

/** Where two road edges would cross if they carried straight on. */
function meet(p: Vec, d: { dx: number; dz: number }, q: Vec, e: { dx: number; dz: number }): Vec {
  const det = d.dx * e.dz - d.dz * e.dx;
  if (Math.abs(det) < 0.05) return { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 };
  const t = ((q.x - p.x) * e.dz - (q.z - p.z) * e.dx) / det;
  return { x: p.x + d.dx * t, z: p.z + d.dz * t };
}

export { laneOffset };
