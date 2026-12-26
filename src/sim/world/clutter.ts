/**
 * What makes a street look lived in: power lines, café tables, bicycles, flower beds, fire escapes.
 * Everything here draws from its own random numbers, so the cities people know keep their houses,
 * trees and streets. No drawing here, only places.
 */
import { mulberry32 } from '../core/rng.ts';
import { KERB, PAVEMENT, sidePoint, type Block } from './blocks.ts';
import { addPropSolid, pick, range, type BlockContent, type Frame, type Look, type PropKind } from './city.ts';
import type { Character } from './country.ts';
import { hash } from './noise.ts';
import { ROADS, type RoadMap } from './roads.ts';

/** How green and flowery the gardens are, 0..1. */
const LUSH: Record<Character, number> = { sunny: 1, neon: 0.65, glass: 0.45, classic: 0.4, harbour: 0.25, brick: 0.25, town: 0.35 };
/** Where power still comes over wires. */
const WIRED: Record<Character, boolean> = { sunny: true, neon: true, glass: false, classic: true, harbour: true, brick: true, town: true };
/** Share of old houses with iron stairs on the front, and of windows with a cooling unit. */
const STAIRS: Record<Character, number> = { sunny: 0, neon: 0.35, glass: 0.05, classic: 0.4, harbour: 0.35, brick: 0.55, town: 0 };
const COOLED: Record<Character, number> = { sunny: 0.14, neon: 0.2, glass: 0.02, classic: 0.1, harbour: 0.08, brick: 0.1, town: 0.06 };

const BOXES = [0x8a3a34, 0x3a5468, 0xb39a55, 0x4b6654, 0xc9c8c2, 0x3b3f44], BIKES = [0x23262a, 0x9a2f2a, 0x2f6f8a, 0xe4ddcb, 0x3f6b4a, 0xd98a2e], SHADES = [0xe9e2d0, 0xc8432f, 0x2f6f73, 0xe0a23a, 0xf0efe8, 0x34507a, 0xe8d8b8];
const SKIPS = [0x35563f, 0x3b5a78, 0x6a4a33, 0x5d6366], FLAGS = [0x2f6f8a, 0xd2512f, 0xe0a23a, 0x3a6b4f, 0x7a3f6b, 0xe8e2d2], DRY = [0x8f8f4a, 0x7f8a44, 0xa39a58, 0x6f8240];
const HEDGE = [0x4f7434, 0x5b7f38, 0x476a34, 0x688a3e];

type Rand = () => number;
/** Random numbers that belong to one plot and one purpose. */
export const own = (f: Frame, purpose: number): Rand => mulberry32(hash(Math.round(f.x * 4), purpose, Math.round(f.z * 4), Math.round(f.w * 16)));
const flowers = (r: Rand): PropKind => (r() < 0.5 ? 'bed' : 'bed2');

/** Along the pavements of a block. Call it when the block's own trees, lamps and parked cars are in place. */
export function streetLife(map: RoadMap, b: Block, out: BlockContent): void {
  const r = mulberry32(hash(map.seed, 47, b.i, b.j)), { district } = b.place, look = b.character, lush = LUSH[look];
  if (district === 'country') return;
  const taken = out.props.map((p) => ({ x: p.x, z: p.z, car: p.kind === 'sedan' || p.kind === 'suv' || p.kind === 'van' ? 2.5 : p.kind === 'truck' ? 4.1 : 0, room: p.kind === 'bench' ? 1.1 : 0.45 }));
  const busy = district === 'downtown' || district === 'midrise' || district === 'waterfront', flag = pick(r, FLAGS), flagged = busy && r() < 0.6;
  b.sides.forEach((s, k) => {
    if (!s.roadClass || s.roadClass === 'highway') return;
    const half = ROADS[s.roadClass].half, walk = PAVEMENT[s.roadClass], length = Math.abs(s.to - s.from) * map.point(s.axis, s.line, (s.from + s.to) / 2).stretch;
    if (length < 34) return;
    /** A place `d` metres along the side and `off` metres in from the kerb. */
    const at = (d: number, off: number) => { const p = sidePoint(map, s, d / length, half + off); return { x: p.x, z: p.z, yaw: Math.atan2(p.dz, -p.dx) }; };
    const free = (p: { x: number; z: number }, room: number) => taken.every((t) => t.car > 0 || Math.hypot(t.x - p.x, t.z - p.z) > room + t.room);
    const put = (kind: PropKind, d: number, off: number, turn = 0, room = 0.4, colour = 0xffffff, scale = 1, y = off > 0 ? KERB : 0): boolean => {
      const p = at(d, off);
      if (room > 0) { if (!free(p, room)) return false; taken.push({ x: p.x, z: p.z, car: 0, room }); }
      out.props.push({ kind, x: p.x, y, z: p.z, yaw: p.yaw + turn, scale, colour, seed: r() });
      addPropSolid(out.solids, kind, p.x, p.z, p.yaw + turn, scale);
      return true;
    };
    const street = s.roadClass === 'street', gap = street ? 34 : 30, first = k < 2 ? 7 : 7 + gap / 2;

    // Power and telephone wires, on one side of small streets.
    if (street && (k === 0 || k === 3) && WIRED[look] && district !== 'downtown' && district !== 'waterfront') {
      let last: { x: number; z: number } | null = null;
      for (let d = first + 4; d < length - 6; d += gap) {
        const on = [0, 1.6, -1.6, 3].find((e) => d + e < length - 5 && free(at(d + e, 0.5), 0.35));
        if (on === undefined) { last = null; continue; }
        const p = at(d + on, 0.5);
        put('pole', d + on, 0.5, 0, 0.35);
        if (last) { const x = p.x - last.x, z = p.z - last.z; out.props.push({ kind: 'wire', x: last.x, y: KERB, z: last.z, yaw: Math.atan2(-z, x), scale: Math.hypot(x, z), colour: 0xffffff, seed: 0 }); }
        last = p;
      }
    }
    if (flagged) for (let d = first; d < length - 3; d += gap) put('flag', d, 0.7, Math.PI / 2, 0, flag);
    if (busy && !street && district === 'downtown') for (const from of [6, length - 11]) for (let n = 0; n < 4; n++) put('bollard', from + n * 1.6, 0.4, 0, 0.1);

    // The strip between the kerb and where people walk.
    if (busy) for (let d = 9.5; d < length - 9; d += range(r, 3.2, 8)) {
      const what = r();
      if (what < 0.24) { const n = 1 + Math.floor(r() * 4), lean = range(r, -0.12, 0.12); for (let e = 0; e < n; e++) put('bike', d + e * 0.62, 0.92, Math.PI / 2 + lean, 0.28, pick(r, BIKES)); d += n * 0.62; }
      else if (what < 0.42) { const n = 1 + Math.floor(r() * 3); for (let e = 0; e < n; e++) put('news', d + e * 0.53, 0.5, Math.PI, 0.24, pick(r, BOXES)); d += n * 0.53; }
      else if (what < 0.5) put('mail', d, 0.52, Math.PI, 0.4);
      else if (what < 0.5 + 0.26 * (0.5 + lush)) {
        if (put('planter', d, 0.66, 0, 1.0)) { const tall = r() < lush * 0.6; put(tall ? 'paddles' : r() < 0.35 ? 'hedge' : flowers(r), d, 0.66, 0, 0, pick(r, HEDGE), tall ? 0.62 : 0.78, KERB + 0.48); d += 1.4; }
      } else if (what > 0.93 && district === 'midrise') put('bags', d, 0.72, r() * 6, 0.6);
    } else if (r() < 0.5) put('mail', range(r, 11, length - 11), 0.52, Math.PI, 0.4);

    // In the parking lane: meters beside it, and here and there a terrace for a café, or a space kept free by cones.
    if (street && busy) {
      const cars = taken.filter((t) => t.car > 0), empty = (d: number, long: number) => { const p = at(d, -1.1); return cars.every((c) => Math.hypot(c.x - p.x, c.z - p.z) > c.car + long); };
      if (district !== 'waterfront') for (let d = 15.2; d < length - 13; d += 12.6) put('meter', d, 0.42, 0, 0.15);
      for (let d = 15; d < length - 16; d += 6.3) {
        if (!empty(d, 2.9)) continue;
        const what = r();
        if (what < 0.3) {
          const shade = pick(r, SHADES);
          put('deck', d, -1.05, 0, 0);
          for (const e of [-1.25, 1.35]) put('cafe', d + e, -1.0, r() < 0.5 ? 0 : 0.5, 0, shade, 0.92, 0.14);
          for (const e of [-2.62, 2.62]) { put('planter', d + e, -1.05, Math.PI / 2, 0, 0xffffff, 0.86, 0.12); put(r() < 0.5 ? 'hedge' : flowers(r), d + e, -1.05, Math.PI / 2, 0, pick(r, HEDGE), 0.72, 0.52); }
          cars.push({ x: at(d, -1.1).x, z: at(d, -1.1).z, car: 3, room: 0 });
        } else if (what < 0.38) {
          for (const e of [-2.2, 0, 2.2]) put('cone', d + e, -2.0, r() * 6, 0);
          if (r() < 0.5) put('dumpster', d, -0.95, Math.PI, 0, pick(r, SKIPS));
        }
      }
    }
    // Grass that comes up along walls and kerbs.
    if (district !== 'downtown') for (let d = 7; d < length - 7; d += range(r, 0.8, district === 'midrise' ? 9 : 4.5)) {
      const back = r() < 0.65;
      put('tuft', d, back ? walk - 0.06 : 0.12, r() * 6, 0, pick(r, DRY), range(r, 0.35, back ? 0.95 : 0.6));
    }
  });
}

/** A row along the front of a garden, two metres at a time, with openings where people and cars go in. */
function frontRow(f: Frame, r: Rand, z: number, w: number, lush: number, open: readonly (readonly [x: number, half: number])[]): void {
  const what = r(), green = pick(r, HEDGE), tall = range(r, 0.72, 1.05), paint = pick(r, [0xe9e7e0, 0xe9e7e0, 0x6d5644, 0x3a3f42]);
  const kind: PropKind | 'mixed' | null = what < 0.36 ? 'hedge' : what < 0.58 ? 'fence' : what < 0.62 + 0.3 * lush ? 'mixed' : null;
  if (!kind) return;
  const n = Math.max(1, Math.floor((w - 0.6) / 1.95));
  for (let k = 0; k < n; k++) {
    const x = (k + 0.5 - n / 2) * 1.95;
    if (open.some(([o, half]) => Math.abs(x - o) < half + 0.95)) continue;
    if (kind === 'mixed') f.prop(r() < 0.75 ? flowers(r) : 'tuft', x, z, r() < 0.5 ? 0 : Math.PI, range(r, 0.8, 1.15), pick(r, HEDGE), r(), KERB * 0.5);
    else f.prop(kind, x, z, 0, kind === 'hedge' ? tall : 1, kind === 'hedge' ? green : paint, r(), KERB * 0.5);
  }
}

/** The garden of a house: `face` is where its front wall stands, `gx` the driveway and `path` the way to the door. */
export function dressHouse(f: Frame, look: Character, h: { gx: number; path: number; x: number; w: number; face: number; side: number }): void {
  const r = own(f, 61), lush = LUSH[look];
  frontRow(f, r, f.d / 2 + 5.0, f.w, lush, [[h.gx, 1.7], [h.path, 0.8]]);
  if (r() < 0.25 + lush * 0.5) f.prop(r() < 0.6 ? 'climber' : 'climber2', h.x + h.side * h.w * 0.24, h.face + 0.02, 0, range(r, 0.85, 1.05), pick(r, HEDGE), r(), 0);
  for (const e of [-0.36, 0.08, 0.36]) if (r() < 0.3 + lush * 0.4) f.prop(flowers(r), h.x + e * h.w, h.face + 1.5, 0, range(r, 0.8, 1.1), pick(r, HEDGE), r(), 0);
  for (let k = 0; k < 3; k++) if (r() < lush * 0.7) f.prop('paddles', h.x + range(r, -0.6, 0.6) * h.w, h.face + range(r, 1.4, 3.4), r() * 6, range(r, 0.7, 1.15), pick(r, HEDGE), r(), 0);
  for (let k = 0; k < 7; k++) f.prop('tuft', range(r, -0.48, 0.48) * f.w, h.face + range(r, 0.4, 4.6), r() * 6, range(r, 0.4, 0.8), pick(r, DRY), r(), 0);
}

/** The front of a house in a row: what hangs on its wall, and its small garden. */
export function dressTerrace(f: Frame, look: Character, h: { w: number; z: number; face: number; floors: number; look: Look; old: boolean; shop: boolean; seed: number }): void {
  const r = own(f, 62), lush = LUSH[look], street = h.shop ? 4.5 : 0;
  // The same measures as the windows that are drawn on the wall.
  const bay = (h.look === 'brick' ? 2.5 : h.look === 'punched' ? 2.6 : 4.2) * (0.9 + 0.35 * h.seed), n = Math.max(1, Math.floor(h.w / bay)), cell = h.w / n, col = (c: number) => (c + 0.5) * cell - h.w / 2;
  const levels = Math.floor((h.floors * 3.3 + 1.2 - street) / 3.3), sill = (level: number) => street + (level + 0.24) * 3.3;
  let stairs = NaN;
  if (h.old && levels >= 3 && n >= 2 && r() < STAIRS[look]) {
    stairs = Math.max(-h.w / 2 + 1.6, Math.min(h.w / 2 - 1.6, col(Math.floor(r() * (n - 1))) + cell / 2));
    for (let level = h.shop ? 0 : 1; level < levels - 1; level++) f.prop('escape', stairs, h.face, 0, 1, 0xffffff, 0.5, sill(level) - 0.2);
  }
  if (h.look !== 'balcony') for (let level = h.shop ? 0 : 1; level < levels; level++) for (let c = 0; c < n; c++) {
    if (r() < COOLED[look] && !(Math.abs(col(c) - stairs) < 2.2)) f.prop('ac', col(c), h.face - 0.16, 0, 1, 0xffffff, r(), sill(level) + 0.02);
  }
  if (h.shop) return;
  const doors = Math.max(1, Math.round(h.w / 9)), open = Array.from({ length: doors }, (_, k) => [((k + 0.5) / doors - 0.5) * h.w, 0.85] as const);
  frontRow(f, r, f.d / 2 + 0.2, h.w, lush, open);
  for (const [x] of open) if (r() < 0.12 + lush * 0.45) f.prop(r() < 0.6 ? 'climber' : 'climber2', x + (r() < 0.5 ? -1 : 1) * range(r, 2.2, 2.9), h.face + 0.02, 0, range(r, 0.9, 1.2), pick(r, HEDGE), r(), 0);
}

/** Plants in tubs along the foot of a tower. */
export function dressTower(f: Frame, look: Character, w: number, d: number): void {
  const r = own(f, 63), n = Math.max(1, Math.floor(w / 9)), lush = LUSH[look], tall = r() < 0.3 + lush * 0.4;
  if (r() > 0.55) return;
  for (let k = 1; k < n; k++) {
    const x = -w / 2 + (k * w) / n;
    f.prop('planter', x, d / 2 + 0.42, 0, 0.72, 0xffffff, r());
    f.prop(tall ? 'paddles' : 'hedge', x, d / 2 + 0.42, r() * 6 * (tall ? 1 : 0), tall ? 0.6 : 0.62, pick(r, HEDGE), r(), KERB + 0.34);
  }
}

/** Tables on a square. */
export function dressPlaza(f: Frame, look: Character): void {
  const r = own(f, 64), shade = pick(r, SHADES);
  for (let x = -f.w / 2 + 3; x < f.w / 2 - 2; x += 3.1) if (Math.abs(x) > 6 && r() < 0.55) f.prop('cafe', x, range(r, -0.08, 0.08) * f.d, r() * 3, 1, shade, r());
  for (let x = -f.w / 2 + 8.5; x < f.w / 2 - 4; x += 7) if (r() < 0.6) { f.prop('planter', x, f.d * 0.42, 0, 1, 0xffffff, r()); f.prop(LUSH[look] > 0.5 && r() < 0.5 ? 'paddles' : flowers(r), x, f.d * 0.42, 0, 0.75, pick(r, HEDGE), r(), KERB + 0.48); }
}

/** Long grass and flowers in a park. */
export function dressPark(f: Frame): void {
  const r = own(f, 65);
  for (let k = 0, n = Math.min(160, (f.w * f.d) / 30); k < n; k++) { const z = range(r, -0.49, 0.49) * f.d; if (Math.abs(z) > 1.7) f.prop('tuft', range(r, -0.49, 0.49) * f.w, z, r() * 6, range(r, 0.4, 1), pick(r, HEDGE), r(), 0.02); }
  for (let x = -f.w / 2 + 5; x < f.w / 2 - 3; x += range(r, 5, 11)) f.prop(flowers(r), x, r() < 0.5 ? 1.9 : -1.9, 0, range(r, 0.9, 1.2), pick(r, HEDGE), r(), 0.02);
}

/** Behind and beside sheds, and in back yards. `z` is the line along which things stand. */
export function dressYard(f: Frame, w: number, z: number, some = 0.4): void {
  const r = own(f, 66), paint = pick(r, SKIPS);
  for (let x = -w / 2 + 2; x < w / 2 - 2; x += range(r, 4.5, 9)) {
    if (r() > some) continue;
    f.prop('dumpster', x, z, 0, 1, paint, r(), 0.02);
    if (r() < 0.5) f.prop('bags', x + 1.9, z, r() * 6, 1, 0xffffff, r(), 0.02);
  }
  for (let k = 0; k < 10; k++) f.prop('tuft', range(r, -0.5, 0.5) * w, z - range(r, 0.3, 0.8), r() * 6, range(r, 0.5, 1), pick(r, DRY), r(), 0);
}
