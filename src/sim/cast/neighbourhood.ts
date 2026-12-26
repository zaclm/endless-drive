/** Finds the places of the fifty in whatever city there is. Plain rules on plain data. */
import { blockAt, planBlock, type Block, type BlockPlan } from '../world/blocks.ts';
import { cityChunk, startPoint, type CityChunk, type Sign } from '../world/city.ts';
import type { RoadMap, Vec } from '../world/roads.ts';
import { PLACES, type Ground } from './places.ts';
import type { PlaceName } from './soul.ts';

/** A run of pavement along a block. Everybody with a name moves on one of these. (nx, nz) points away from the road. */
export interface Strip { key: string; length: number; pts: readonly { x: number; z: number; nx: number; nz: number; walk: number; s: number }[] }
/** Where one person can stand, `s` metres along a strip and `off` metres from the kerb. */
export interface Slot { s: number; off: number }
export interface Place extends Vec { name: PlaceName; strip: Strip; s: number; /** Room for this many people, nearest first. */ slots: Slot[]; /** The shop front it belongs to. */ front: Sign | null }
export type Places = Readonly<Record<PlaceName, Place>>;

/** Turns the edge of a block into runs of pavement. Where two blocks join there is none. */
export function stripsOf(b: Block): Strip[] {
  const out: Strip[] = [], n = b.rim.length, open = b.rim.findIndex((p) => p.walk < 1);
  let run: { x: number; z: number; nx: number; nz: number; walk: number; s: number }[] = [];
  const close = () => { if (run.length > 1 && run.at(-1)!.s > 12) out.push({ key: `${b.i},${b.j},${out.length}`, length: run.at(-1)!.s, pts: run }); run = []; };
  for (let k = 0; k <= n; k++) {
    const p = b.rim[(k + Math.max(0, open)) % n]!;
    if (p.walk < 1) { close(); continue; }
    const last = run.at(-1);
    run.push({ x: p.x, z: p.z, nx: p.nx, nz: p.nz, walk: p.walk, s: last ? last.s + Math.hypot(p.x - last.x, p.z - last.z) : 0 });
  }
  close();
  return out;
}

/** The point `s` metres along a strip and `off` metres from the kerb, and which way the strip runs there. */
export function onStrip(strip: Strip, s: number, off: number, out = { x: 0, z: 0, dx: 0, dz: 1, nx: 0, nz: 0, walk: 0 }): { x: number; z: number; dx: number; dz: number; nx: number; nz: number; walk: number } {
  const { pts } = strip;
  let a = 0, b = pts.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (pts[m]!.s <= s) a = m; else b = m; }
  const p = pts[a]!, q = pts[b]!, t = Math.max(0, Math.min(1, (s - p.s) / (q.s - p.s || 1))), len = Math.hypot(q.x - p.x, q.z - p.z) || 1;
  const nx = p.nx + (q.nx - p.nx) * t, nz = p.nz + (q.nz - p.nz) * t, size = Math.hypot(nx, nz) || 1;
  out.nx = nx / size; out.nz = nz / size;
  out.x = p.x + (q.x - p.x) * t + out.nx * off; out.z = p.z + (q.z - p.z) * t + out.nz * off;
  out.dx = (q.x - p.x) / len; out.dz = (q.z - p.z) / len; out.walk = p.walk + (q.walk - p.walk) * t;
  return out;
}
/** How far along a strip the nearest point to (x, z) is, and how far away. */
export function nearestOn(strip: Strip, x: number, z: number): { s: number; far: number } {
  let s = 0, far = Infinity;
  for (let k = 1; k < strip.pts.length; k++) {
    const p = strip.pts[k - 1]!, q = strip.pts[k]!, dx = q.x - p.x, dz = q.z - p.z, t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(p.x + dx * t - x, p.z + dz * t - z);
    if (d < far) { far = d; s = p.s + (q.s - p.s) * t; }
  }
  return { s, far };
}

interface Lot { plan: BlockPlan; far: number; strips: Strip[]; fronts: { sign: Sign; strip: Strip; s: number }[]; kind: 'park' | 'plaza' | null }
const SLOTS = 12, STEP = 1.35;
/** Things that people do not mind standing beside. */
const THIN = new Set(['wire', 'ac', 'escape', 'flag', 'deck', 'fence']);

export function findPlaces(map: RoadMap): Places {
  const start = startPoint(map), chunks = new Map<string, CityChunk>(), lots: Lot[] = [];
  const { u, v } = map.unwarp(start.x, start.z), i0 = map.lineNear(0, u), j0 = map.lineNear(1, v);
  const chunkOf = (b: BlockPlan) => { const cx = Math.floor(b.i / 2), key = `${cx},${b.j}`; let c = chunks.get(key); if (!c) chunks.set(key, (c = cityChunk(map, cx, b.j))); return c; };
  // Everything within walking distance first; the harbour and the quiet streets may lie further out.
  for (let i = i0 - 16; i <= i0 + 16; i++) for (let j = j0 - 9; j <= j0 + 9; j++) {
    const plan = planBlock(map, i, j), at = map.warp((plan.u0 + plan.u1) / 2, (plan.v0 + plan.v1) / 2), far = Math.hypot(at.x - start.x, at.z - start.z);
    if (plan.place.district !== 'country' && plan.place.district !== 'industrial') lots.push({ plan, far, strips: [], fronts: [], kind: null });
  }
  lots.sort((a, b) => a.far - b.far);
  const open = (l: Lot): Lot => {
    if (l.strips.length) return l;
    const block = blockAt(map, l.plan.i, l.plan.j), c = chunkOf(l.plan), own = c.blocks.find((x) => x.block.i === l.plan.i);
    l.strips = stripsOf(block).filter((s) => s.length > 30);
    for (const sign of c.signs) {
      if (sign.set !== 'shop' || sign.w < 2.4) continue;
      for (const strip of l.strips) { const n = nearestOn(strip, sign.x, sign.z); if (n.far < 9 && n.s > 6 && n.s < strip.length - 6) { l.fronts.push({ sign, strip, s: n.s }); break; } }
    }
    const inside = (k: string) => own?.patches.some((p) => p.kind === k) ?? false, { district } = l.plan.place;
    if (district !== 'waterfront' && district !== 'residential' && inside('path') && inside('grass') && !l.fronts.length) l.kind = 'park';
    else if (district === 'downtown' && inside('paving')) l.kind = 'plaza';
    return l;
  };
  const near = lots.filter((l) => l.far < 620 && (l.plan.place.district === 'downtown' || l.plan.place.district === 'midrise')).map(open);

  // The café street: where most shops stand side by side, not too far from where a visit begins.
  const fronts = near.flatMap((l) => l.fronts), close = (f: (typeof fronts)[number]) => fronts.reduce((n, g) => n + (g !== f && Math.hypot(g.sign.x - f.sign.x, g.sign.z - f.sign.z) < 55 ? 1 : 0), 0);
  const scored = fronts.map((f) => ({ f, score: Math.min(9, close(f)) - Math.hypot(f.sign.x - start.x, f.sign.z - start.z) / 70 })).sort((a, b) => b.score - a.score);
  const free = new Set(fronts), used: { strip: Strip; s: number }[] = [], found = {} as Record<PlaceName, Place>;
  const clear = (strip: Strip, s: number, gap: number) => used.every((q) => q.strip !== strip || Math.abs(q.s - s) > gap);
  const settle = (name: PlaceName, strip: Strip, s: number, front: Sign | null) => {
    used.push({ strip, s });
    const p = onStrip(strip, s, 2);
    found[name] = { name, x: p.x, z: p.z, strip, s, front, slots: slotsAt(strip, s) };
  };
  /** Free standing room on both sides of a point, clear of lamps, trees, tables and house walls. */
  const slotsAt = (strip: Strip, s: number): Slot[] => {
    const out: Slot[] = [], [bi, bj] = strip.key.split(',').map(Number) as [number, number], c = chunks.get(`${Math.floor(bi / 2)},${bj}`);
    for (let k = 0; k < 60 && out.length < SLOTS; k++) {
      const at = s + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * STEP * 0.5;
      if (at < 2 || at > strip.length - 2 || out.some((q) => Math.abs(q.s - at) < STEP * 0.98)) continue;
      const wide = onStrip(strip, at, 0).walk;
      for (const share of [0.82, 0.7, 0.6]) {
        const off = wide * share, p = onStrip(strip, at, off);
        if (c?.props.some((q) => !THIN.has(q.kind) && Math.hypot(q.x - p.x, q.z - p.z) < (q.kind === 'cafe' ? 1.7 : q.kind === 'bench' || q.kind === 'planter' || q.kind === 'dumpster' ? 1.5 : 0.85))) continue;
        if (c?.solids.some((q) => { const x = p.x - q.x, z = p.z - q.z, cos = Math.cos(q.yaw), sin = Math.sin(q.yaw); return Math.abs(x * cos - z * sin) < q.hw + 0.45 && Math.abs(x * sin + z * cos) < q.hd + 0.45; })) continue;
        out.push({ s: at, off });
        break;
      }
    }
    // Nobody is left without a place: at worst they stand a little further along.
    for (let k = out.length; k < 4; k++) out.push({ s: Math.max(3, Math.min(strip.length - 3, s + (k - 1.5) * STEP)), off: onStrip(strip, s, 0).walk * 0.6 });
    return out;
  };
  const shop = (name: PlaceName, by: { x: number; z: number } | null, least: number, most = Infinity): void => {
    const list = by ? [...free].map((f) => ({ f, d: Math.hypot(f.sign.x - by.x, f.sign.z - by.z) })).filter((q) => q.d > least && q.d < most && clear(q.f.strip, q.f.s, 7)).sort((a, b) => a.d - b.d) : scored;
    const f = list[0]?.f ?? [...free].find((q) => clear(q.strip, q.s, 7));
    if (!f) return spot(name, near, 14);
    free.delete(f);
    settle(name, f.strip, f.s, f.sign);
  };
  const spot = (name: PlaceName, from: readonly Lot[], gap: number): void => {
    for (const g of [gap, gap / 2, 6, 0]) for (const l of from) for (const strip of open(l).strips) for (let s = Math.min(14, strip.length / 3); s < strip.length - 10; s += 7) if (clear(strip, s, g)) return settle(name, strip, s, null);
    const any = open(lots[0]!).strips[0]!;
    settle(name, any, any.length / 2, null);
  };

  shop('rosa', null, 0);
  const rosa = found.rosa;
  shop('flowers', rosa, 6);
  shop('bakery', rosa, 12);
  shop('raj', found.bakery, 6);
  for (const name of ['barber', 'seam', 'moon', 'wall'] as const) shop(name, rosa, 16);
  shop('garage', rosa, 70);
  shop('clinic', rosa, 90);
  // The chess table stands on the café's own pavement, a few steps along.
  const side = clear(rosa.strip, Math.min(rosa.strip.length - 4, rosa.s + 6), 3) && rosa.s + 8 < rosa.strip.length ? 1 : -1;
  settle('chess', rosa.strip, Math.max(4, rosa.s + 6 * side), null);
  const round = [...near].sort((a, b) => reach(a, rosa) - reach(b, rosa));
  spot('corner', round, 12);
  spot('stop', round, 22);
  spot('roof', round, 18);
  const of = (g: Ground): Lot[] => {
    const like = lots.filter((l) => (g === 'water' ? l.plan.place.district === 'waterfront' : g === 'homes' ? l.plan.place.district === 'residential' : l.plan.place.district === 'downtown'));
    const list = g === 'park' || g === 'plaza' ? near.filter((l) => l.kind === g) : like.sort((a, b) => reach(a, rosa) - reach(b, rosa)).slice(0, 4);
    return list.length ? list : round;
  };
  function reach(l: Lot, p: Vec): number { const c = map.warp((l.plan.u0 + l.plan.u1) / 2, (l.plan.v0 + l.plan.v1) / 2); return Math.hypot(c.x - p.x, c.z - p.z); }
  for (const [ground, gap] of [['water', 26], ['tall', 34], ['plaza', 16], ['park', 26], ['homes', 40]] as const) {
    const from = of(ground);
    for (const name of Object.keys(PLACES) as PlaceName[]) if (PLACES[name].ground === ground) spot(name, from, gap);
  }
  return found;
}
