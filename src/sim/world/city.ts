/**
 * Everything standing in the city, as plain lists of shapes: buildings, street furniture, trees,
 * parked cars, signs. No drawing here. Local axes of a shape: +z faces the street, +x along it.
 */
import { mulberry32 } from '../core/rng.ts';
import { blockAt, KERB, PAVEMENT, planBlock, sidePoint, type Block, type BlockPlan, type SideIndex } from './blocks.ts';
import { dressHouse, dressPark, dressPlaza, dressTerrace, dressTower, dressYard, streetLife } from './clutter.ts';
import { CITY_GAP, type Character } from './country.ts';
import { streetName, type District } from './districts.ts';
import { landThings, wildBlock, type WildBlock } from './land.ts';
import { hash } from './noise.ts';
import { ROADS, type Axis, type Dir, type RoadMap, type Vec } from './roads.ts';
import { dealer } from './shops.ts';
import { cityAhead } from './wayfinder.ts';

export type Shape = 'box' | 'gable' | 'wedge' | 'cylinder';
/** How a surface is dressed. The renderer turns these into window patterns and materials. */
export const LOOKS = { plain: 0, punched: 1, ribbon: 2, curtain: 3, fins: 4, balcony: 5, metal: 6, siding: 7, shingle: 8, brick: 9 } as const;
export type Look = keyof typeof LOOKS;

export interface Part {
  shape: Shape;
  x: number; y: number; z: number;
  yaw: number;
  w: number; h: number; d: number;
  colour: number;
  look: Look;
  /** 0..1, for small differences such as which windows are lit. */
  seed: number;
  /** Shop windows on the ground floor. */
  shop: boolean;
  /** Old shop fronts of painted wood instead of stone and glass. */
  painted?: boolean;
  /** 0: seen from kilometres away. 1: the building itself. 2: small detail, only drawn nearby. */
  detail: 0 | 1 | 2;
}
/** Small things that make a street look lived in. See clutter.ts. */
export const CLUTTER_KINDS = [
  'pole', 'wire', 'planter', 'news', 'cone', 'bags', 'dumpster', 'cafe', 'ac', 'meter', 'mail', 'bike', 'escape', 'bollard', 'flag', 'deck', 'fence',
  'hedge', 'bed', 'bed2', 'tuft', 'paddles', 'climber', 'climber2',
] as const;
export const PROP_KINDS = [
  'lamp', 'lampTall', 'signal', 'stop', 'post', 'tree', 'poplar', 'conifer', 'palm', 'bush', 'bench', 'hydrant', 'bin', 'boat', 'crane', 'mast', 'tank', 'cactus', 'rock', 'bale',
  'sedan', 'suv', 'van', 'truck', ...CLUTTER_KINDS,
] as const;
export type PropKind = (typeof PROP_KINDS)[number];
export interface Prop { kind: PropKind; x: number; y: number; z: number; yaw: number; scale: number; colour: number; seed: number }
/** A flat picture: shop signs, billboards, street names. */
export interface Sign { set: 'shop' | 'billboard' | 'street' | 'road' | 'guide' | 'place' | 'km'; art: number; x: number; y: number; z: number; yaw: number; w: number; h: number; glow: boolean }
/** Something the car bumps into. Half sizes. */
export interface Solid { x: number; z: number; /** Height of its foot, 0 unless given. */ y?: number; yaw: number; hw: number; hd: number; h: number; /** Goes away with things of this sort when they are switched off. A building unless given. */ sort?: 'building' | 'tree' | 'car' | 'furniture' | 'clutter' }
export type PatchKind = 'paving' | 'grass' | 'asphalt' | 'concrete' | 'water' | 'path' | 'paint';
export interface Patch { kind: PatchKind; points: Vec[] }
/** Water in a hollow of the ground: a harbour basin or a pond. Heights in metres, below the street. */
export interface Pool { kind: 'basin' | 'pond'; points: Vec[]; /** Height of the water. */ level: number; /** How deep the water is. */ deep: number }
/** One set of lights for traffic arriving along arm `dir` of junction (i, j). */
export interface SignalHead { i: number; j: number; dir: Dir; x: number; y: number; z: number; yaw: number }

export interface BlockContent { parts: Part[]; props: Prop[]; signs: Sign[]; solids: Solid[]; patches: Patch[]; pools: Pool[]; look?: Character; style?: Style; /** Hands out shop names and billboards without repeats. */ names?: ReturnType<typeof dealer> }
export interface CityChunk extends Omit<BlockContent, 'patches' | 'style' | 'look' | 'names'> { /** Open land in this chunk, which has no kerbs. */ wild: WildBlock[]; blocks: { block: Block; patches: Patch[] }[]; signals: SignalHead[]; /** Colour of the street lamps here. */ lamplight: readonly [number, number, number] }

const WALLS = {
  downtown: [0xcfcdc6, 0xd9d2c4, 0xa9adb0, 0xe2dccf, 0x9aa0a5, 0xc4b5a2, 0xe6e6e2, 0x8a8f94],
  brick: [0x8d4a36, 0xa2583e, 0x7a4334, 0x9b6b4a, 0xb08863, 0x6f3b30],
  plaster: [0xd9cdb8, 0xc9b79a, 0xd8d5cc, 0xb9a78f, 0xc7b8a8, 0xa9b0ae],
  siding: [0xe4e0d6, 0xc9d3d6, 0xd9cfb4, 0xa9b9a4, 0xb7c4d1, 0xe0c9b0, 0x9aa6ad, 0xd6b8a6],
  roof: [0x4a4644, 0x5b4a40, 0x3e444c, 0x6b4436, 0x55524e],
  metal: [0xa8adb0, 0x8a9aa6, 0xb7ae9a, 0x7c8b80, 0x9c8878, 0xc0c2c0],
  modern: [0xe6e4de, 0xd3d8da, 0xc7cbc9, 0xe9ddcb],
};
/** What makes one city look unlike the next. */
interface Style {
  walls: typeof WALLS;
  towers: readonly Look[];
  glass: readonly number[];
  /** Height of towers against the usual. */
  tall: number;
  /** The old neighbourhoods around downtown: share of brick houses, how many floors, colours of the plaster ones, share with a pitched roof. */
  old: number; floors: [least: number, more: number]; rows: readonly number[]; pitched: number;
  /** Share of shop fronts with a sign, and with a second one sticking out. */
  signs: number; blades: number;
  /** Share of downtown towers with a lit billboard over the street. */
  screens: number;
  trees: Partial<Record<District, readonly PropKind[]>>;
  leaves: readonly number[];
  lamp: readonly [number, number, number];
}
const GREEN = [0x6f8f3e, 0x5f8238, 0x7d9a45, 0x557a3c, 0x8a9a48, 0x6a8a4a];
const CLASSIC: Style = {
  walls: WALLS, towers: ['curtain', 'curtain', 'ribbon', 'fins', 'punched', 'punched'], glass: [0x6d8496, 0x5a7683, 0x7f959c, 0x54697c, 0x8ba0a8],
  tall: 1, old: 0.6, floors: [3, 2.8], rows: [0xe0c9a0, 0xbd9880, 0xb8c0a8, 0xd2b394, 0xe6dcc6], pitched: 0.4, signs: 0.78, blades: 0.16, screens: 0.2, trees: {}, leaves: GREEN, lamp: [1.5, 0.88, 0.42],
};
const PASTEL = [0xe8c9b0, 0xe6d3a8, 0xf0e4d0, 0xd9b8a0, 0xc9d8cf, 0xe3b9a4, 0xf2ead8];
const STYLES: Record<Character, Style> = {
  classic: CLASSIC,
  // Pale towers of glass, white light, planted avenues.
  glass: { ...CLASSIC, walls: { ...WALLS, downtown: [0xd5d9dc, 0xbfc6cb, 0xe4e6e6, 0x9fa9b0], plaster: [0xe6e6e2, 0xcfd3d3, 0xd9d2c6], siding: [0xe9e9e6, 0xcfd6d8, 0xb9c0c2, 0xddd6ca] }, towers: ['curtain', 'curtain', 'curtain', 'ribbon', 'fins'], glass: [0x7fa6b8, 0x6f9fb0, 0x8fb3b8, 0x5f8ba6, 0xa3c0c4], tall: 1.3, old: 0.35, floors: [3, 3], rows: [0xd9c3a5, 0xc8a58a, 0xa8b5a0, 0xe0d4c0, 0xb89a80], pitched: 0.3, screens: 0.3, lamp: [1.05, 1.08, 1.12] },
  // Low, old and red around a downtown of pale limestone, with autumn trees.
  brick: { ...CLASSIC, walls: { ...WALLS, downtown: [0xc9bda4, 0xb5a88f, 0xd4cab4, 0xa3977f, 0x8f8878], siding: [0xc9b79a, 0x9a4b38, 0xa9785a, 0xd9cdb8], roof: [0x3e3a38, 0x54382c, 0x4a4644] }, towers: ['punched', 'punched', 'fins', 'ribbon'], glass: [0x5b625e, 0x6a6f68], tall: 0.42, old: 0.9, floors: [2, 2.8], pitched: 0.6, screens: 0.08, leaves: [0xc8792c, 0xb9562a, 0xd29a38, 0x9c4a26, 0x8a8a3c, 0xd4863a], lamp: [1.7, 0.82, 0.3] },
  // White hotels and turquoise glass downtown, sweet-coloured houses around it, palms everywhere.
  sunny: { ...CLASSIC, walls: { ...WALLS, downtown: [0xf2efe6, 0xe6e8e6, 0xdfe6ea, 0xf0e8d8], plaster: PASTEL, brick: PASTEL, siding: PASTEL, roof: [0xa65a3c, 0xb5674a, 0x9a5238, 0xc07a55], modern: PASTEL }, towers: ['balcony', 'balcony', 'curtain', 'ribbon'], glass: [0x7fb6b8, 0x8fc0bc, 0x6fa6b0], tall: 0.6, old: 0, floors: [2, 2.2], rows: [0xd3a08c, 0xdcbb80, 0xa3c4ae, 0x9db8c4, 0xcfa6a4, 0xe8d8b0], pitched: 0.6, trees: { downtown: ['palm'], midrise: ['palm'], residential: ['palm', 'palm', 'tree'], industrial: ['palm'] }, leaves: [0x8a9a48, 0x7d9a45, 0x93a552], lamp: [1.45, 0.98, 0.55] },
  // A working port: weathered brick, steel and grey concrete.
  harbour: { ...CLASSIC, walls: { ...WALLS, downtown: [0xa9aeb0, 0xb5a692, 0x8b979d, 0xc7b8a3, 0xd2d0c8], plaster: [0xa9b0ae, 0x8e9a9e, 0xb9b2a2], siding: [0x7f98a6, 0xa9b9b9, 0x8c3f34, 0xd3d3cb, 0x5e7a86] }, towers: ['punched', 'punched', 'ribbon', 'ribbon'], tall: 0.72, old: 0.65, floors: [2, 2.8], rows: [0x9fb5bd, 0xd8c79a, 0xa67c72, 0x7f98a6, 0xd8d5cc], pitched: 0.6, screens: 0.1, leaves: [0x6a7f4e, 0x5b7046, 0x7a8752], lamp: [1.1, 1.02, 0.85] },
  // Dark towers and signs on every corner, with warm old streets around them.
  neon: { ...CLASSIC, walls: { ...WALLS, downtown: [0xc9bfb8, 0x8f8888, 0xddd3c8, 0x7a7678, 0xa8aab0, 0xe3dcd6, 0xb89f94], plaster: [0xb3a9a8, 0x9aa1a8, 0xcbbcae] }, towers: ['curtain', 'fins', 'fins', 'ribbon', 'punched'], glass: [0x5c7c8c, 0x7c8086, 0x4f8488, 0x8c8278], tall: 1.45, old: 0.45, floors: [3, 2.8], rows: [0xa67f6c, 0xc0a07c, 0x8fa08c, 0xa69092, 0xd0b48c], pitched: 0.4, signs: 1, blades: 0.75, screens: 0.7, lamp: [1.22, 0.88, 1.02] },
  // A few shops and houses along the highway.
  town: { ...CLASSIC, tall: 0.3, pitched: 0.6, old: 0.7, floors: [1, 1.9], signs: 0.9, blades: 0.1 },
};
export const styleOf = (c: Character): Pick<Style, 'lamp' | 'tall'> => STYLES[c];
export const CAR_PAINT: readonly number[] = [0xd8dadc, 0x1b1d20, 0x8a8f94, 0xb9bcc0, 0x27405f, 0x7d1c20, 0x3c4a3d, 0xc8c2b2, 0x5b6470, 0x9c5a2c];
const CONTAINERS = [0xa8432f, 0x2f5f8a, 0x3e7a52, 0xc28a2e, 0x7b7f84];

/** Builds in metres around a point on the ground, facing a direction. */
export class Frame {
  readonly x: number; readonly z: number; readonly yaw: number; readonly w: number; readonly d: number;
  /** Height of the ground it stands on. */
  readonly y: number;
  private out: BlockContent;
  get style(): Style { return this.out.style ?? CLASSIC; }
  get look(): Character { return this.out.look ?? 'classic'; }
  /** The next shop name or billboard text for this block. */
  shopName(): number { return this.out.names?.shop() ?? 0; }
  boardText(): number { return this.out.names?.board() ?? 0; }
  constructor(out: BlockContent, x: number, z: number, yaw: number, w: number, d: number, y = 0) {
    this.y = y;
    this.out = out; this.x = x; this.z = z; this.yaw = yaw; this.w = w; this.d = d;
  }
  at(x: number, z: number): Vec {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    return { x: this.x + x * c + z * s, z: this.z - x * s + z * c };
  }
  part(shape: Shape, x: number, y: number, z: number, w: number, h: number, d: number, colour: number, look: Look, more: Partial<Pick<Part, 'seed' | 'shop' | 'painted' | 'detail'>> & { turn?: number } = {}): void {
    const p = this.at(x, z);
    this.out.parts.push({ shape, x: p.x, y: y + this.y, z: p.z, yaw: this.yaw + (more.turn ?? 0), w, h, d, colour, look, seed: more.seed ?? 0.5, shop: more.shop ?? false, ...(more.painted && { painted: true }), detail: more.detail ?? 1 });
  }
  solid(x: number, z: number, w: number, d: number, h: number): void {
    const p = this.at(x, z);
    this.out.solids.push({ x: p.x, y: this.y, z: p.z, yaw: this.yaw, hw: w / 2, hd: d / 2, h });
  }
  prop(kind: PropKind, x: number, z: number, turn = 0, scale = 1, colour = 0xffffff, seed = 0.5, y = KERB): void {
    const p = this.at(x, z);
    this.out.props.push({ kind, x: p.x, y: y + this.y, z: p.z, yaw: this.yaw + turn, scale, colour, seed });
    addPropSolid(this.out.solids, kind, p.x, p.z, this.yaw + turn, scale, this.y);
  }
  sign(set: Sign['set'], art: number, x: number, y: number, z: number, w: number, h: number, glow = true, turn = 0): void {
    const p = this.at(x, z);
    this.out.signs.push({ set, art, x: p.x, y: y + this.y, z: p.z, yaw: this.yaw + turn, w, h, glow });
  }
  /** Sinks water into the ground. The flat patch below it is what mirrors and far views show. */
  pool(kind: Pool['kind'], points: Vec[], level: number, deep: number): void {
    this.out.patches.push({ kind: 'water', points });
    this.out.pools.push({ kind, points, level, deep });
  }
  area(kind: PatchKind, points: Vec[]): void { this.out.patches.push({ kind, points }); }
  patch(kind: PatchKind, x: number, z: number, w: number, d: number): void {
    const [a, b] = [w / 2, d / 2];
    this.out.patches.push({ kind, points: [this.at(x - a, z - b), this.at(x + a, z - b), this.at(x + a, z + b), this.at(x - a, z + b)] });
  }
}

/** Sizes the car can hit, for props that are solid. Thin poles are left out: clipping one should not end a relaxed drive. */
const PROP_SOLIDS: Partial<Record<PropKind, [hw: number, hd: number, h: number]>> = {
  sedan: [0.9, 2.3, 1.4], suv: [0.95, 2.3, 1.7], van: [1, 2.6, 2.2], truck: [1.2, 3.9, 3], tree: [0.2, 0.2, 3], poplar: [0.2, 0.2, 3], conifer: [0.25, 0.25, 3], palm: [0.2, 0.2, 3],
  crane: [2.6, 2.6, 8], tank: [3, 3, 6], bench: [0.8, 0.3, 0.6], rock: [0.9, 0.8, 1], cactus: [0.2, 0.2, 2.5], bale: [0.75, 0.6, 1.3],
  planter: [0.95, 0.36, 0.6], dumpster: [0.95, 0.52, 1.2], deck: [2.9, 0.95, 1],
};
const SORT: Partial<Record<PropKind, Solid['sort']>> = { sedan: 'car', suv: 'car', van: 'car', truck: 'car', crane: 'building', tank: 'building', bench: 'furniture', planter: 'clutter', dumpster: 'clutter', deck: 'clutter' };
export function addPropSolid(list: Solid[], kind: PropKind, x: number, z: number, yaw: number, scale: number, y = 0): void {
  const s = PROP_SOLIDS[kind];
  if (s) list.push({ x, z, y, yaw, hw: s[0] * scale, hd: s[1] * scale, h: s[2] * scale, sort: SORT[kind] ?? 'tree' });
}

type Rand = () => number;
export const pick = <T>(r: Rand, list: readonly T[]): T => list[Math.floor(r() * list.length)]!;
export const range = (r: Rand, a: number, b: number) => a + r() * (b - a);

/** The land inside a block's pavements, in plan coordinates, with helpers to place metre-sized things on it. */
class Land {
  u0: number; u1: number; v0: number; v1: number;
  /** Metres per plan unit across (u) and along (v). */
  readonly su: number; readonly sv: number;
  private map: RoadMap; private out: BlockContent;
  constructor(map: RoadMap, out: BlockContent, b: BlockPlan, setback: number) {
    this.map = map; this.out = out;
    const { a, c } = this.axes((b.u0 + b.u1) / 2, (b.v0 + b.v1) / 2);
    const cross = Math.abs(a.x * c.z - a.z * c.x);
    this.su = cross / Math.hypot(c.x, c.z);
    this.sv = cross / Math.hypot(a.x, a.z);
    const gap = (k: SideIndex) => { const r = b.roads[k]; return r ? ROADS[r].half + PAVEMENT[r] + setback + 0.6 : 1.5; };
    this.u0 = b.u0 + gap(3) / this.su; this.u1 = b.u1 - gap(1) / this.su;
    this.v0 = b.v0 + gap(0) / this.sv; this.v1 = b.v1 - gap(2) / this.sv;
  }
  private axes(u: number, v: number): { p: Vec; a: Vec; c: Vec } {
    const p = this.map.warp(u, v), q = this.map.warp(u + 1, v), r = this.map.warp(u, v + 1);
    return { p, a: { x: q.x - p.x, z: q.z - p.z }, c: { x: r.x - p.x, z: r.z - p.z } };
  }
  get width(): number { return (this.u1 - this.u0) * this.su; }
  get length(): number { return (this.v1 - this.v0) * this.sv; }

  /** The largest straight box inside a piece of plan land, facing side `front`. */
  lot(u0: number, u1: number, v0: number, v1: number, front: SideIndex): Frame {
    const { p, a, c } = this.axes((u0 + u1) / 2, (v0 + v1) / 2);
    const [along, deep] = front & 1 ? [c, a] : [a, c];
    const [la, ld] = front & 1 ? [v1 - v0, u1 - u0] : [u1 - u0, v1 - v0];
    const size = Math.hypot(along.x, along.z), ax = along.x / size, az = along.z / size;
    const perp = ax * deep.z - az * deep.x, shear = Math.abs(ax * deep.x + az * deep.z);
    // Outward: sides 0 and 3 face lower plan coordinates, 1 and 2 higher ones.
    const sign = (front === 1 || front === 2 ? 1 : -1) * Math.sign(perp);
    const yaw = Math.atan2(-az * sign, ax * sign);
    return new Frame(this.out, p.x, p.z, yaw, size * la - shear * ld, Math.abs(perp) * ld);
  }
  /** Fractions 0..1 of the land. */
  piece(a0: number, a1: number, b0: number, b1: number, front: SideIndex): Frame {
    const u = (f: number) => this.u0 + (this.u1 - this.u0) * f, v = (f: number) => this.v0 + (this.v1 - this.v0) * f;
    return this.lot(u(a0), u(a1), v(b0), v(b1), front);
  }
  /** Cuts the long direction into pieces of roughly min..max metres, as fractions. */
  cuts(r: Rand, min: number, max: number): [number, number][] {
    const sizes: number[] = [];
    let left = this.length;
    while (left > max + min) { const s = range(r, min, max); sizes.push(s); left -= s; }
    if (left > max) sizes.push(left / 2, left / 2); else sizes.push(left);
    let at = 0;
    return sizes.map((s) => { const a = at; at += s / this.length; return [a, Math.min(1, at)]; });
  }
}

// Blocks -----------------------------------------------------------------------

/** What stands on a block. Depends only on the seed and the block, so the far skyline and the near street always agree. */
export function fillBlock(map: RoadMap, b: BlockPlan): BlockContent {
  const out: BlockContent = { parts: [], props: [], signs: [], solids: [], patches: [], pools: [], look: b.character, style: STYLES[b.character], names: dealer(map.seed, b.i, b.j) };
  const r = mulberry32(hash(map.seed, 41, b.i, b.j));
  const { district } = b.place;
  if (district === 'country') return out;
  const land = new Land(map, out, b, district === 'residential' ? 5 : district === 'industrial' ? 4 : 0.6);
  if (land.width < 14 || land.length < 20) return out;
  if (district !== 'industrial' && district !== 'waterfront' && r() < 0.07) park(land, r);
  else BUILD[district](land, r, b);
  return out;
}

const BUILD: Record<Exclude<District, 'country'>, (land: Land, r: Rand, b: BlockPlan) => void> = {
  downtown: (land, r, b) => {
    const twoRows = land.width > 62;
    for (const front of (twoRows ? [3, 1] : [r() < 0.5 ? 3 : 1]) as SideIndex[]) {
      const [a0, a1] = !twoRows ? [0, 1] : front === 3 ? [0, 0.49] : [0.51, 1];
      for (const [c0, c1] of land.cuts(r, 30, 56)) {
        const f = land.piece(a0, a1, c0, c1, front);
        if (r() < 0.07) plaza(f, r);
        else tower(f, r, b.place.density);
      }
    }
  },
  midrise: (land, r) => {
    const deep = Math.min(0.5, 17 / land.width), twoRows = land.width > 40;
    for (const front of (twoRows ? [3, 1] : [3]) as SideIndex[]) {
      const [a0, a1] = !twoRows ? [0, 1] : front === 3 ? [0, deep] : [1 - deep, 1];
      for (const [c0, c1] of land.cuts(r, 14, 30)) {
        const f = land.piece(a0, a1, c0, c1, front);
        if (r() < 0.06) carPark(f, r);
        else terrace(f, r);
      }
    }
    if (!twoRows || land.width < 50) return;
    const yard = land.piece(deep + 0.05, 1 - deep - 0.05, 0.05, 0.95, 3);
    // Behind the houses: a garden, or a yard with parked cars.
    const green = r() < 0.55;
    yard.patch(green ? 'grass' : 'asphalt', 0, 0, yard.w, yard.d);
    if (green) yard.patch('path', 0, 0, yard.w, 1.8);
    else for (let x = -yard.w / 2 + 8; x < yard.w / 2 - 6; x += 2.7) for (const z of [-1, 1]) {
      yard.patch('paint', x - 1.35, z * (yard.d / 2 - 2.6), 0.1, 4.8);
      if (r() < 0.45) yard.prop(pick(r, ['sedan', 'suv', 'van'] as const), x, z * (yard.d / 2 - 2.6), r() < 0.5 ? Math.PI : 0, 1, pick(r, CAR_PAINT), r());
    }
    if (!green) dressYard(yard, yard.w * 0.9, 0, 0.35);
    if (green) for (let x = -yard.w / 2 + 6; x < yard.w / 2 - 4; x += range(r, 5, 10)) yard.prop(r() < 0.7 ? 'tree' : 'bush', x, range(r, -0.38, 0.38) * yard.d, r() * 6, range(r, 0.6, 0.9), pick(r, yard.style.leaves), r());
  },
  residential: (land, r) => {
    const twoRows = land.width > 44;
    for (const front of (twoRows ? [3, 1] : [3]) as SideIndex[]) {
      const [a0, a1] = !twoRows ? [0, 1] : front === 3 ? [0, 0.5] : [0.5, 1];
      for (const [c0, c1] of land.cuts(r, 17, 23)) house(land.piece(a0, a1, c0, c1, front), r);
    }
  },
  industrial: (land, r) => {
    const yard = land.piece(0, 1, 0, 1, 3);
    yard.patch('concrete', 0, 0, yard.w, yard.d);
    const front = (r() < 0.5 ? 3 : 1) as SideIndex;
    for (const [c0, c1] of land.cuts(r, 36, 70)) {
      const kind = r();
      const deep = Math.min(1, Math.max(0.45, 40 / land.width));
      const shed = front === 3 ? [0, deep] : [1 - deep, 1], rest = front === 3 ? [deep, 1] : [0, 1 - deep];
      if (kind < 0.7) warehouse(land.piece(shed[0]!, shed[1]!, c0, c1, front), r);
      else if (kind < 0.86) tankFarm(land.piece(shed[0]!, shed[1]!, c0, c1, front), r);
      else containers(land.piece(shed[0]!, shed[1]!, c0, c1, front), r);
      if ((rest[1]! - rest[0]!) * land.width > 16) containers(land.piece(rest[0]!, rest[1]!, c0, c1, front), r);
    }
  },
  waterfront: (land, r) => {
    const homes = land.width > 58 && r() < 0.6, front = (r() < 0.5 ? 3 : 1) as SideIndex;
    const deep = homes ? 20 / land.width : 0;
    if (homes) for (const [c0, c1] of land.cuts(r, 26, 44)) quayHouse(land.piece(front === 3 ? 0 : 1 - deep, front === 3 ? deep : 1, c0, c1, front), r);
    basin(land.piece(front === 3 ? deep : 0, front === 3 ? 1 : 1 - deep, 0, 1, front), r);
  },
};

function tower(f: Frame, r: Rand, density: number): void {
  const w = f.w - range(r, 0, 3), d = f.d - range(r, 0, 3), seed = r();
  const { style } = f, height = (26 + (30 + 190 * density ** 1.6) * range(r, 0.35, 1.05)) * style.tall;
  const look = pick(r, style.towers);
  const colour = look === 'curtain' ? pick(r, style.glass) : pick(r, style.walls.downtown);
  const tall: 0 | 1 = height > 44 ? 0 : 1;
  const form = r();
  f.solid(0, 0, w, d, 12);
  dressTower(f, f.look, w, d);
  let topW = w, topD = d, topY = height;
  if (form < 0.32 && height > 50) {
    // Podium with a slimmer tower on it.
    const base = range(r, 9, 20), k = range(r, 0.58, 0.8);
    f.part('box', 0, 0, 0, w, base, d, pick(r, style.walls.downtown), 'punched', { seed, shop: true });
    topW = w * k; topD = d * k;
    if (r() < 0.22) { topW = topD = Math.min(topW, topD) * 1.1; f.part('cylinder', 0, base, 0, topW, height - base, topD, colour, 'curtain', { seed, detail: tall }); }
    else f.part('box', 0, base, 0, topW, height - base, topD, colour, look, { seed, detail: tall });
  } else if (form < 0.62 && height > 60) {
    // Stepping back towards the top.
    let y = 0, k = 1;
    const steps = 3 + Math.floor(r() * 2);
    for (let s = 0; s < steps; s++) {
      const h = (height / steps) * (s === 0 ? 1.1 : s === steps - 1 ? 0.9 : 1);
      f.part('box', 0, y, 0, w * k, h, d * k, colour, look, { seed, shop: s === 0, detail: tall });
      topW = w * k; topD = d * k; y += h;
      k -= range(r, 0.12, 0.2);
    }
    topY = y;
  } else if (form < 0.76 && height > 50) {
    // Two slabs of different height, side by side.
    const cut = range(r, 0.4, 0.6), low = height * range(r, 0.6, 0.85);
    f.part('box', -w / 2 + (w * cut) / 2, 0, 0, w * cut, height, d, colour, look, { seed, shop: true, detail: tall });
    f.part('box', w / 2 - (w * (1 - cut)) / 2, 0, 0, w * (1 - cut), low, d * 0.9, pick(r, style.walls.downtown), look === 'curtain' ? 'ribbon' : 'curtain', { seed: 1 - seed, shop: true, detail: tall });
    topW = w * cut; topD = d;
    roof(f, r, -w / 2 + (w * cut) / 2, topY, topW, topD, height > 90);
    awnings(f, r, w, d);
    return;
  } else f.part('box', 0, 0, 0, w, height, d, colour, look, { seed, shop: true, detail: tall });
  roof(f, r, 0, topY, topW, topD, height > 90);
  awnings(f, r, w, d);
  // Lit billboard between the shop signs and the lowest set-back.
  if (r() < style.screens && w > 16) { const wide = Math.min(12, w * 0.5); r(); f.sign('billboard', f.boardText(), range(r, -0.2, 0.2) * w, 7.4, d / 2 + 0.2, wide, wide / 4, true); }
}

/** Plant rooms, cooling units and masts, so no roof is just a flat lid. */
function roof(f: Frame, r: Rand, x: number, y: number, w: number, d: number, tall: boolean): void {
  if (tall) {
    f.part('box', x, y, 0, w * range(r, 0.45, 0.75), range(r, 4, 9), d * range(r, 0.45, 0.75), 0x6a6f75, 'plain', { detail: 0 });
    if (r() < 0.4) f.prop('mast', x, 0, 0, range(r, 0.8, 1.6), 0xffffff, r(), y + 5);
  } else f.part('box', x + range(r, -0.2, 0.2) * w, y, range(r, -0.2, 0.2) * d, Math.min(7, w * 0.3), 3.2, Math.min(6, d * 0.3), 0x7d7f80, 'plain');
  for (let k = 0; k < 3; k++) f.part('box', x + range(r, -0.36, 0.36) * w, y, range(r, -0.36, 0.36) * d, range(r, 1.5, 3), range(r, 1, 1.8), range(r, 1.5, 3), 0x9a9da0, 'metal', { detail: 2 });
}

/** Shop signs and awnings along the street front. */
function awnings(f: Frame, r: Rand, w: number, d: number, blades = f.style.blades): void {
  const n = Math.max(1, Math.floor(w / 9));
  for (let k = 0; k < n; k++) {
    const x = -w / 2 + ((k + 0.5) * w) / n, wide = Math.min(6.5, w / n - 1.4), art = f.shopName();
    r(); // Names were once drawn by chance here. Keeping the draw keeps every known city as it was.
    if (r() < f.style.signs) f.sign('shop', art, x, 3.95, d / 2 + 0.16, wide, wide / 5.2);
    if (r() < 0.4) f.part('wedge', x, 3, d / 2 + 0.75, wide, 0.55, 1.5, pick(r, [0x8c2f2b, 0x2f5a4a, 0x31486e, 0xb58a3a, 0x40434a]), 'plain', { detail: 2 });
    if (r() < blades) f.sign('shop', art, x + wide / 2 + 0.4, 5.6, d / 2 + 1, 1.8, 0.7, true, Math.PI / 2);
  }
}

/** A house in an old row: a shop at the pavement, or a home behind a small front garden. */
function terrace(f: Frame, r: Rand): void {
  const { style } = f, floors = style.floors[0] + Math.floor(r() * style.floors[1]), seed = r();
  const old = r() < style.old, look: Look = old ? 'brick' : r() < 0.8 ? 'punched' : 'balcony';
  const colour = pick(r, old ? style.walls.brick : style.rows), shop = r() < 0.34, pitched = r() < style.pitched;
  const garden = shop ? 0 : 2.4, h = floors * 3.3 + 1.2, w = f.w + 0.3, d = f.d - garden, z = -garden / 2, face = z + d / 2;
  f.solid(0, z, w, d, 10);
  f.part('box', 0, 0, z, w, h, d, colour, look, { seed, shop, painted: shop });
  dressTerrace(f, f.look, { w, z, face, floors, look, old, shop, seed });
  if (pitched) {
    f.part('gable', 0, h, z, w + 0.1, range(r, 3.4, 5), d + 0.9, pick(r, style.walls.roof), 'shingle', { seed });
    f.part('box', range(r, -0.38, 0.38) * w, h + 1, z - d * 0.12, 1.1, 4.6, 0.9, old ? 0x7a4838 : 0x9a8f80, 'plain');
  } else {
    // Cornice or parapet, and what stands on a flat roof.
    f.part('box', 0, h - 0.5, z, w + (old ? 0.5 : 0.2), old ? 0.9 : 0.7, d + (old ? 0.7 : 0.2), old ? 0xb9a88e : 0xd8d0c0, 'plain');
    if (old && r() < 0.3) f.prop('tank', range(r, -0.25, 0.25) * w, z - d * 0.2, 0, 0.42, 0x7a5238, r(), h);
    else f.part('box', range(r, -0.3, 0.3) * w, h, z - d * 0.2, 3, 2.6, 3.4, 0x8a8a88, 'plain');
    for (let k = 0; k < 2; k++) f.part('box', range(r, -0.4, 0.4) * w, h, z + range(r, -0.3, 0.3) * d, 1.5, 1.1, 1.2, 0xa6a9ab, 'metal', { detail: 2 });
  }
  if (shop) return awnings(f, r, w, d, style.blades * 0.3);
  // Front garden: grass, a hedge, and steps up to every door.
  const edge = f.d / 2 + 0.5, deep = edge - face, n = Math.max(1, Math.round(w / 9));
  f.patch('grass', 0, (edge + face) / 2, w, deep);
  for (let k = 0; k < n; k++) {
    const x = ((k + 0.5) / n - 0.5) * w;
    f.patch('path', x, (edge + face) / 2, 1.9, deep);
    f.part('box', x, 0, face + 0.8, 1.9, 0.5, 1.6, 0xa09c94, 'plain', { detail: 2 });
    for (const side of [-1, 1]) if (r() < 0.8) f.prop('bush', x + side * range(r, 2.4, 3.2), face + 1.2, r() * 6, range(r, 0.6, 0.95), pick(r, style.leaves), r());
  }
}

export const leafOf = (r: Rand, c: Character): number => pick(r, STYLES[c].leaves);

function house(f: Frame, r: Rand): void {
  const { style } = f, wall = pick(r, style.walls.siding), roofing = pick(r, style.walls.roof), seed = r();
  const w = Math.min(f.w - 6.5, range(r, 9.5, 13)), d = Math.min(f.d - 8, range(r, 8.5, 11)), two = r() < 0.62;
  if (w < 6 || d < 6) return;
  const side = r() < 0.5 ? -1 : 1, x = -side * 1.9, z = f.d / 2 - d / 2 - range(r, 0.5, 3.5), h = two ? 5.9 : 3.3;
  const look: Look = r() < 0.25 ? 'brick' : 'siding', body = look === 'brick' ? pick(r, style.walls.brick) : wall;
  const along = r() < 0.6, rise = range(r, 2.2, 3.4);
  f.part('box', x, 0, z, w, h, d, body, look, { seed });
  f.part('gable', x, h, z, (along ? w : d) + 0.9, rise, (along ? d : w) + 1, roofing, 'shingle', { turn: along ? 0 : Math.PI / 2, seed });
  f.solid(x, z, w, d, 5);
  // Porch, chimney, garage.
  f.part('box', x - side * w * 0.2, 0, z + d / 2 + 0.9, w * 0.45, 0.35, 1.8, 0xb0aca4, 'plain', { detail: 2 });
  f.part('wedge', x - side * w * 0.2, 2.6, z + d / 2 + 0.95, w * 0.48, 0.7, 1.9, roofing, 'shingle', { detail: 2 });
  for (const p of [-1, 1]) f.part('box', x - side * w * 0.2 + p * w * 0.21, 0.35, z + d / 2 + 1.7, 0.16, 2.3, 0.16, 0xe8e6e0, 'plain', { detail: 2 });
  if (r() < 0.6) f.part('box', x + side * w * 0.3, h, z - d * 0.15, 0.8, rise + 0.7, 0.8, 0x84503e, 'plain', { detail: 2 });
  const gx = x + side * (w / 2 + 1.75);
  const garage = Math.abs(gx) + 1.7 < f.w / 2;
  if (garage) {
    f.part('box', gx, 0, z - 1.2, 3.4, 2.7, d * 0.62, body, 'plain');
    f.part('box', gx, 0.05, z - 1.2 + d * 0.31 + 0.03, 2.7, 2.2, 0.08, 0xdedcd6, 'metal', { detail: 2 });
    f.part('gable', gx, 2.7, z - 1.2, 4, 1.3, d * 0.62 + 0.8, roofing, 'shingle', { turn: 0 });
  }
  // Driveway to the pavement, front path, a car at home sometimes.
  const front = f.d / 2 + 5.7, dz = z - 1.2 + (garage ? d * 0.31 : 0);
  f.patch('concrete', gx, (front + dz) / 2, 3, front - dz);
  f.patch('path', x - side * w * 0.2, (front + z + d / 2 + 1.8) / 2, 1.3, front - z - d / 2 - 1.8);
  if (r() < 0.5) f.prop(pick(r, ['sedan', 'suv', 'sedan', 'van'] as const), gx, dz + 3.1, r() < 0.3 ? Math.PI : 0, 1, pick(r, CAR_PAINT), r());
  dressHouse(f, f.look, { gx, path: x - side * w * 0.2, x, w, face: z + d / 2, side });
  // Garden.
  for (let k = 0, n = 1 + Math.floor(r() * 3); k < n; k++) f.prop(pick(r, ['tree', 'tree', 'conifer', 'poplar'] as const), range(r, -0.42, 0.42) * f.w, -f.d / 2 + range(r, 2, 5), r() * 6, range(r, 0.7, 1.15), pick(r, f.style.leaves), r());
  for (let k = 0; k < 4; k++) f.prop('bush', x + (k - 1.5) * w * 0.27, z + d / 2 + 0.7, r() * 6, range(r, 0.6, 0.95), pick(r, f.style.leaves), r());
  if (r() < 0.55) for (const p of [-1, 1]) f.part('box', p * (f.w / 2 - 0.1), 0, -f.d * 0.1, 0.1, 1.5, f.d * 0.8, 0xc9c1b2, 'siding', { detail: 2 });
}

function warehouse(f: Frame, r: Rand): void {
  const w = f.w - range(r, 5, 10), d = f.d - 3, h = range(r, 7, 12), colour = pick(r, WALLS.metal), seed = r();
  if (w < 10 || d < 10) return;
  f.solid(0, 0, w, d, h);
  const brick = r() < 0.3;
  f.part('box', 0, 0, 0, w, h, d, brick ? pick(r, WALLS.brick) : colour, brick ? 'brick' : 'metal', { seed });
  dressYard(f, w, d / 2 + 0.75);
  const form = r();
  if (form < 0.45) {
    const n = Math.max(2, Math.round(w / 9));
    for (let k = 0; k < n; k++) f.part('wedge', -w / 2 + ((k + 0.5) * w) / n, h, 0, d, 3, w / n, 0x6f7477, 'metal', { turn: Math.PI / 2 });
  } else if (form < 0.75) f.part('gable', 0, h, 0, w + 0.6, 2.4, d + 0.6, 0x7d8284, 'metal', {});
  else for (let k = 0; k < 4; k++) f.part('box', (k - 1.5) * w * 0.22, h, 0, 2.4, 1.6, d * 0.3, 0x9ea2a4, 'metal');
  if (r() < 0.45) f.part('cylinder', w * 0.36, h, -d * 0.3, 2.4, range(r, 9, 22), 2.4, 0xa6573f, 'plain', { detail: 1 });
  if (r() < 0.6) { r(); f.sign('billboard', f.boardText(), -w * 0.22, h - 1.9, d / 2 + 0.1, Math.min(10, w * 0.35), Math.min(10, w * 0.35) / 4, false); }
  for (let x = -w / 2 + 7; x < w / 2 - 4; x += 9) if (r() < 0.45) f.prop(r() < 0.6 ? 'truck' : 'van', x, d / 2 + 5.4, r() < 0.7 ? Math.PI : 0, 1, r() < 0.6 ? 0xdcdcd8 : pick(r, CAR_PAINT), r());
}

function tankFarm(f: Frame, r: Rand): void {
  for (let x = -f.w / 2 + 8; x < f.w / 2 - 6; x += 15) for (let z = -f.d / 2 + 8; z < f.d / 2 - 6; z += 15) {
    const s = range(r, 9, 12.5), h = range(r, 7, 13);
    f.part('cylinder', x, 0, z, s, h, s, pick(r, [0xd6d6d0, 0xc4c8c8, 0xb9a88a]), 'metal', { seed: r() });
    f.solid(x, z, s * 0.85, s * 0.85, h);
    f.part('box', x + s / 2 + 0.4, 0, z, 0.9, h, 0.9, 0x8b8f92, 'plain', { detail: 2 });
  }
  if (r() < 0.6) f.part('cylinder', f.w * 0.42, 0, -f.d * 0.4, 3, range(r, 26, 48), 3, 0xb4b0a8, 'plain', { detail: 1 });
}

function containers(f: Frame, r: Rand): void {
  for (let x = -f.w / 2 + 5; x < f.w / 2 - 4; x += 8.2) for (let z = -f.d / 2 + 4; z < f.d / 2 - 3; z += 4.4) {
    // Stacks stand in groups with room to drive between them.
    if (Math.sin(x * 0.21 + z * 0.13 + f.x) + r() * 0.9 < 0.75) continue;
    const n = 1 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) f.part('box', x, k * 2.6, z, 6.1, 2.55, 2.44, pick(r, CONTAINERS), 'metal', { seed: r() });
    f.solid(x, z, 6.1, 2.44, n * 2.6);
  }
}

function quayHouse(f: Frame, r: Rand): void {
  const h = (5 + Math.floor(r() * 9)) * 3.3, w = f.w - range(r, 3, 7), colour = pick(r, f.style.walls.modern), seed = r();
  f.solid(0, 0, w, f.d - 2, 10);
  f.part('box', 0, 0, 0, w, h, f.d - 2, colour, 'balcony', { seed, shop: true, detail: h > 44 ? 0 : 1 });
  f.part('box', 0, h, 0, w * 0.6, 3.4, f.d * 0.55, 0xd8d9d6, 'curtain', { seed });
  awnings(f, r, w, f.d - 2);
}

/** Height of the water in a harbour, measured from the street. */
const BASIN = -1.35;
/** A harbour basin with a promenade, railings, palms, jetties and boats. */
function basin(f: Frame, r: Rand): void {
  f.patch('paving', 0, 0, f.w, f.d);
  const w = f.w - 13, d = f.d - 13;
  if (w < 12 || d < 10) return;
  f.patch('concrete', 0, 0, w + 0.9, d + 0.9);
  f.pool('basin', [f.at(-w / 2, -d / 2), f.at(w / 2, -d / 2), f.at(w / 2, d / 2), f.at(-w / 2, d / 2)], BASIN, 4.5);
  for (const p of [-1, 1]) {
    // Taller than the railing looks: a car that hits it at speed must not climb over into the water.
    f.solid(p * (w / 2 + 0.3), 0, 0.7, d + 1.3, 6);
    f.solid(0, p * (d / 2 + 0.3), w + 1.3, 0.7, 6);
    for (const y of [0.55, 1.02]) {
      f.part('box', p * (w / 2 + 0.3), y, 0, 0.06, 0.06, d, 0xdfe3e4, 'plain', { detail: 2 });
      f.part('box', 0, y, p * (d / 2 + 0.3), w, 0.06, 0.06, 0xdfe3e4, 'plain', { detail: 2 });
    }
    for (let x = -w / 2; x <= w / 2; x += 4) f.part('box', x, 0, p * (d / 2 + 0.3), 0.09, 1.08, 0.09, 0xdfe3e4, 'plain', { detail: 2 });
    for (let z = -d / 2; z <= d / 2; z += 4) f.part('box', p * (w / 2 + 0.3), 0, z, 0.09, 1.08, 0.09, 0xdfe3e4, 'plain', { detail: 2 });
    for (let x = -w / 2 + 3; x < w / 2; x += range(r, 9, 13)) f.prop('palm', x, p * (d / 2 + 3.4), r() * 6, range(r, 0.85, 1.2), 0x7d9a4a, r());
    for (let x = -w / 2 + 8; x < w / 2; x += 18) f.prop('bench', x, p * (d / 2 + 2), p > 0 ? Math.PI : 0);
  }
  for (let x = -w / 2 + 7; x < w / 2 - 6; x += range(r, 7, 13)) if (r() < 0.75) {
    const side = r() < 0.5 ? -1 : 1, turn = r() < 0.5 ? 0 : Math.PI, size = range(r, 0.8, 1.15), paint = pick(r, [0xf2f2ee, 0xe6e9ec, 0x2d4a6a, 0xb23b30]);
    f.prop('boat', x, side * (d / 2 - 5.2), turn, size, paint, r(), BASIN - 0.18);
    // A floating jetty beside the boat, with a post at its end.
    if (d < 24) continue;
    f.part('box', x + 2.3, BASIN + 0.18, side * (d / 2 - 4.6), 1.15, 0.24, 9.2, 0x8a6a48, 'plain', { detail: 1 });
    f.part('box', x + 2.3, BASIN - 0.1, side * (d / 2 - 4.6), 0.9, 0.3, 9, 0x3a3f42, 'plain', { detail: 2 });
    f.part('cylinder', x + 2.95, BASIN - 0.2, side * (d / 2 - 8.9), 0.24, 1.9, 0.24, 0x4d3f32, 'plain', { detail: 2 });
  }
  if (r() < 0.3) f.prop('crane', w * 0.3, d / 2 + 4, Math.PI, 1, pick(r, [0xd08a2c, 0x3f7fae, 0xb5452f]), r());
}

function park(land: Land, r: Rand): void {
  const f = land.piece(0, 1, 0, 1, 3);
  f.patch('grass', 0, 0, f.w + 2, f.d + 2);
  f.patch('path', 0, 0, f.w + 2, 2.6);
  f.patch('path', range(r, -0.2, 0.2) * f.w, 0, 2.6, f.d + 2);
  const pond = r() < 0.6 && f.d > 34 && f.w > 60, px = f.w * 0.3;
  if (pond) {
    const shore = (s: number) => Array.from({ length: 18 }, (_, k) => { const a = (k / 18) * Math.PI * 2; return f.at(px + Math.cos(a) * 13 * s * (1 + 0.14 * Math.sin(a * 3)), -f.d * 0.24 + Math.sin(a) * f.d * 0.17 * s); });
    f.area('concrete', shore(1.09));
    f.pool('pond', shore(1), -0.2, 0.9);
  }
  const n = Math.round((f.w * f.d) / 190);
  for (let k = 0; k < n; k++) {
    const x = range(r, -0.47, 0.47) * f.w, z = range(r, -0.47, 0.47) * f.d;
    if (Math.abs(z) < 3 || (pond && Math.abs(x - px) < 17 && Math.abs(z + f.d * 0.24) < f.d * 0.2 + 2)) continue;
    f.prop(pick(r, ['tree', 'tree', 'tree', 'poplar', 'conifer', 'bush'] as const), x, z, r() * 6, range(r, 0.85, 1.4), pick(r, f.style.leaves), r());
  }
  for (let x = -f.w / 2 + 8; x < f.w / 2; x += 16) { f.prop('bench', x, 2.2, Math.PI); f.prop('lamp', x + 8, -2.1, 0, 0.62); }
  dressPark(f);
}

function plaza(f: Frame, r: Rand): void {
  f.patch('paving', 0, 0, f.w, f.d);
  for (let x = -f.w / 2 + 5; x < f.w / 2 - 3; x += 7) for (const z of [-f.d * 0.28, f.d * 0.28]) {
    f.part('box', x, 0, z, 2.6, 0.5, 2.6, 0xb4b0a8, 'plain', { detail: 2 });
    f.prop('tree', x, z, r() * 6, range(r, 0.65, 0.85), pick(r, f.style.leaves), r());
  }
  f.part('box', 0, 0, 0, 5, 0.9, 5, 0x8f8c86, 'plain');
  f.part('box', 0, 0.9, 0, 1.6, range(r, 3, 7), 1.6, pick(r, [0x9c5a2c, 0x3f5f6a, 0xb7b9bb]), 'metal', { turn: r() * 3 });
  f.solid(0, 0, 5, 5, 3);
  for (const x of [-4.5, 4.5]) f.prop('bench', x, 0, Math.PI / 2);
  dressPlaza(f, f.look);
}

function carPark(f: Frame, r: Rand): void {
  f.patch('asphalt', 0, 0, f.w, f.d);
  for (let x = -f.w / 2 + 2; x < f.w / 2 - 1; x += 2.7) {
    f.patch('paint', x - 1.35, -f.d / 2 + 3, 0.1, 5);
    if (r() < 0.6) f.prop(pick(r, ['sedan', 'suv', 'sedan'] as const), x, -f.d / 2 + 3, r() < 0.4 ? Math.PI : 0, 1, pick(r, CAR_PAINT), r());
  }
  f.part('box', f.w / 2 - 1.8, 0, f.d / 2 - 1.8, 0.4, 9, 0.4, 0x55585c, 'plain');
  r();
  f.sign('billboard', f.boardText(), f.w / 2 - 1.8 - 3, 8.4, f.d / 2 - 1.5, 9, 2.25, true);
}

// Streets ------------------------------------------------------------------------

const TREES: Record<District, [chance: number, kinds: PropKind[], scale: number]> = {
  downtown: [0.3, ['tree'], 0.78], midrise: [0.88, ['tree', 'tree', 'tree', 'poplar'], 1.1], residential: [0.72, ['tree', 'tree', 'tree', 'conifer'], 1.15],
  industrial: [0.1, ['tree', 'poplar'], 0.8], waterfront: [0.7, ['palm'], 1.1], country: [0.3, ['tree', 'poplar', 'bush'], 1],
};
const PARKED: Record<District, number> = { downtown: 0.72, midrise: 0.7, residential: 0.3, industrial: 0.24, waterfront: 0.42, country: 0 };

function furnish(map: RoadMap, b: Block, out: BlockContent): void {
  const r = mulberry32(hash(map.seed, 42, b.i, b.j)), { district } = b.place;
  const style = out.style ?? CLASSIC, [chance, usual, size] = TREES[district], kinds = style.trees[district] ?? usual;
  b.sides.forEach((s, k) => {
    if (!s.roadClass) return;
    const half = ROADS[s.roadClass].half, highway = s.roadClass === 'highway';
    const mid = map.point(s.axis, s.line, (s.from + s.to) / 2);
    const length = Math.abs(s.to - s.from) * mid.stretch;
    /** Puts something `d` metres along the side and `off` metres in from the kerb, turned to face the road. */
    const put = (kind: PropKind, d: number, off: number, turn = 0, scale = 1, colour = 0xffffff): void => {
      const p = sidePoint(map, s, d / length, half + off), yaw = Math.atan2(p.dz, -p.dx) + turn;
      out.props.push({ kind, x: p.x, y: off > 0 ? KERB : 0, z: p.z, yaw, scale, colour, seed: r() });
      addPropSolid(out.solids, kind, p.x, p.z, yaw, scale);
    };
    if (s.roadClass !== 'street' && length > 60) {
      const d = 34 + r() * 8, p = sidePoint(map, s, d / length, half + 0.8), yaw = Math.atan2(-p.dx, -p.dz);
      put('post', d, 0.8);
      out.signs.push({ set: 'road', art: highway ? 3 : 1 + Math.floor(r() * 2), x: p.x - p.dx * 0.08, y: 2.6, z: p.z - p.dz * 0.08, yaw, w: 0.76, h: 0.95, glow: false });
    }
    const gap = highway ? 44 : s.roadClass === 'avenue' ? 30 : 34, first = k < 2 ? 7 : 7 + gap / 2;
    for (let d = first; d < length - 3; d += gap) put(highway ? 'lampTall' : 'lamp', d, 0.7);
    if (s.roadClass === 'avenue') highwayBoard(map, b, k as SideIndex, length, out);
    if (highway) {
      // Each road lies between two blocks; the one on its far side builds the wall down the middle.
      if (k === 0 || k === 3) {
        for (let d = 5; d < length; d += 10) {
          const p = sidePoint(map, s, d / length, 0), f = new Frame(out, p.x, p.z, Math.atan2(p.dx, p.dz), 1, 1);
          medianWall(f, 10.05);
        }
      }
      gantry(map, b, k as SideIndex, length, out);
      for (let d = 4; d < length - 4; d += range(r, 7, 15)) put(pick(r, ['poplar', 'bush', 'conifer', 'bush'] as const), d, 4.2, r() * 6, range(r, 0.8, 1.1), pick(r, style.leaves));
      return;
    }
    for (let d = 9; d < length - 8; d += district === 'residential' ? 12 : 10.5) {
      const near = Math.abs(((d - first) % gap + gap) % gap);
      if (near < 3 || near > gap - 3 || r() > chance) continue;
      const kind = pick(r, kinds);
      put(kind, d, district === 'residential' ? 0.9 : 1.05, r() * 6, size * range(r, 0.8, 1.15), kind === 'palm' ? 0x7d9a4a : pick(r, style.leaves));
    }
    if (s.roadClass === 'street') for (let d = 12; d < length - 14; d += 6.3) {
      if (r() > PARKED[district]) continue;
      const kind = pick(r, district === 'industrial' ? (['van', 'truck', 'sedan'] as const) : (['sedan', 'sedan', 'suv', 'suv', 'van'] as const));
      // Facing the way traffic goes on this side.
      put(kind, d, -1.15 - (kind === 'truck' ? 0.2 : 0), -Math.PI / 2, 1, kind === 'truck' ? 0xdcdcd8 : pick(r, CAR_PAINT));
      if (kind === 'truck') d += 4;
    }
    if (district === 'downtown' || district === 'midrise') {
      for (let d = 13; d < length - 10; d += range(r, 24, 46)) put(pick(r, ['bin', 'hydrant', 'bench', 'bin'] as const), d, 0.75, Math.PI);
    } else if (r() < 0.6) put('hydrant', range(r, 12, Math.max(13, length - 12)), 0.6);
  });
}

/** A concrete wall between the two directions, so a highway looks and drives like one. Runs along local z. */
export function medianWall(f: Frame, long: number, sink = 0): void {
  f.part('box', 0, -sink, 0, 0.62, 0.3 + sink, long, 0xa9a69e, 'plain', { detail: 2 });
  f.part('box', 0, 0.3, 0, 0.3, 0.6, long, 0xb9b6ae, 'plain', { detail: 1 });
  f.solid(0, 0, 0.5, long, 1.4);
}
const SIGN_GREEN = 0x0f5b3c, ARROW = { left: 32, right: 33, ahead: 34 } as const;
/** The junction at the end of a side, in walking order, which is also the way traffic beside it goes. */
function endOf(map: RoadMap, b: Block, k: SideIndex): { i: number; j: number; crossing: Axis; line: number } | null {
  const [i, j] = ([[b.i + 1, b.j], [b.i + 1, b.j + 1], [b.i, b.j + 1], [b.i, b.j]] as const)[k], node = map.junction(i, j), crossing: Axis = k & 1 ? 1 : 0;
  return node && node.arms.length > 2 ? { i, j, crossing, line: crossing === 0 ? i : j } : null;
}
/** Green signs over the highway before it meets an avenue: straight on to the next city, or right into the avenue. */
function gantry(map: RoadMap, b: Block, k: SideIndex, length: number, out: BlockContent): void {
  const end = endOf(map, b, k), s = b.sides[k]!, half = ROADS.highway.half;
  if (!end || length < 90) return;
  const p = sidePoint(map, s, 1 - 70 / length, half / 2 + 0.3), f = new Frame(out, p.x, p.z, Math.atan2(-p.dx, -p.dz), 1, 1), wide = half + 1.4, c = map.country;
  for (const x of [-half / 2 - 0.3, half / 2 + 0.6]) { f.part('box', x, 0, -0.1, 0.34, 7.6, 0.34, 0x8b9094, 'metal'); f.solid(x, -0.1, 0.4, 0.4, 6); }
  for (const y of [6, 7.35]) f.part('box', 0.15, y, -0.1, wide, 0.2, 0.2, 0x8b9094, 'metal');
  const panel = (x: number, w: number) => f.part('box', x, 5.55, 0.08, w, 2.1, 0.1, SIGN_GREEN, 'plain');
  panel(-2.6, 7.2);
  f.sign('km', ARROW.ahead, -5.4, 6.6, 0.16, 1.3, 1.1, false);
  if (c?.isTrunk(s.axis, s.line)) {
    const sign = s.to > s.from ? 1 : -1, at = (s.from + s.to) / 2, row = Math.round(map.lineAt(s.axis, s.line) / CITY_GAP), city = cityAhead(map, s.axis, row, at, sign), far = Math.abs((s.axis === 0 ? city.v : city.u) - at) - city.r;
    f.sign('place', city.name, -1.9, 7.1, 0.16, 5, 1, false);
    f.sign('km', Math.min(31, Math.max(1, Math.round(far / 1000))), -1.9, 6.05, 0.16, 2, 0.8, false);
  } else f.sign('guide', 4, -1.9, 6.6, 0.16, 5, 0.96, false);
  panel(4.6, 6);
  f.sign('street', streetName(map.seed, end.crossing, end.line), 3.9, 6.6, 0.16, 4.2, 0.74, false);
  f.sign('km', ARROW.right, 6.8, 6.6, 0.16, 1.2, 1, false);
}
/** On an avenue that meets a highway: which way leads where. */
function highwayBoard(map: RoadMap, b: Block, k: SideIndex, length: number, out: BlockContent): void {
  const end = endOf(map, b, k), s = b.sides[k]!;
  if (!end || length < 70 || map.lineClass(end.crossing, end.line) !== 'highway') return;
  const p = sidePoint(map, s, 1 - 42 / length, ROADS.avenue.half + 2.2), f = new Frame(out, p.x, p.z, Math.atan2(-p.dx, -p.dz), 1, 1), c = map.country;
  for (const x of [-1.7, 1.7]) f.part('box', x, 0, -0.1, 0.12, 5.4, 0.12, 0x8b9094, 'metal');
  const rows: [text: 'guide' | 'place', art: number, arrow: number | null][] = [['guide', 4, null]];
  if (c?.isTrunk(end.crossing, end.line)) {
    const at = map.lineAt(end.crossing === 0 ? 1 : 0, end.crossing === 0 ? end.j : end.i), q = map.point(end.crossing, end.line, at), row = Math.round(map.lineAt(end.crossing, end.line) / CITY_GAP);
    // Right of the way traffic goes here.
    const right = -p.dz * q.dx + p.dx * q.dz > 0 ? 1 : -1;
    for (const [sign, arrow] of [[-right, ARROW.left], [right, ARROW.right]] as const) rows.push(['place', cityAhead(map, end.crossing, row, at, sign as 1 | -1).name, arrow]);
  }
  const high = rows.length * 0.8 + 0.2;
  f.part('box', 0, 5.4 - high, -0.02, 4.7, high, 0.06, SIGN_GREEN, 'plain');
  rows.forEach(([set, art, arrow], n) => {
    const y = 5.3 - (n + 0.5) * 0.8, side = arrow === ARROW.left ? -1 : 1;
    f.sign(set, art, arrow === null ? 0 : -side * 0.5, y, 0.03, 3.4, set === 'guide' ? 0.65 : 0.69, false);
    if (arrow !== null) f.sign('km', arrow, side * 1.75, y, 0.03, 0.85, 0.69, false);
  });
}

/** Flat land right outside a city: a few trees, and slip roads where the highway meets the ring road. */
function rimOfCity(map: RoadMap, b: Block, out: BlockContent): void {
  const r = mulberry32(hash(map.seed, 43, b.i, b.j)), ways: Vec[][] = [];
  b.sides.forEach((s, k) => {
    const next = b.sides[(k + 1) & 3]!;
    if (!s.roadClass || !next.roadClass || (s.roadClass === 'highway') === (next.roadClass === 'highway')) return;
    // Traffic beside a block goes round it the same way as its sides, so every slip road is a right turn.
    const length = (q: typeof s) => Math.abs(q.to - q.from) * map.point(q.axis, q.line, (q.from + q.to) / 2).stretch;
    const back = (q: typeof s) => Math.min(q.roadClass === 'highway' ? 120 : 70, length(q) * 0.72) / length(q);
    const a = sidePoint(map, s, 1 - back(s), ROADS[s.roadClass].half - 1.2), e = sidePoint(map, next, back(next), ROADS[next.roadClass].half - 1.2);
    const far = Math.hypot(e.x - a.x, e.z - a.z) * 0.5, line: Vec[] = [], N = 14;
    for (let n = 0; n <= N; n++) {
      const t = n / N, u = 1 - t, [c0, c1, c2, c3] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      line.push({ x: c0 * a.x + c1 * (a.x + a.dx * far) + c2 * (e.x - e.dx * far) + c3 * e.x, z: c0 * a.z + c1 * (a.z + a.dz * far) + c2 * (e.z - e.dz * far) + c3 * e.z });
    }
    ways.push(line);
    const side = line.map((_, n) => { const q = line[Math.max(0, n - 1)]!, w = line[Math.min(N, n + 1)]!, l = Math.hypot(w.x - q.x, w.z - q.z); return { x: -(w.z - q.z) / l, z: (w.x - q.x) / l }; });
    const strip = (kind: PatchKind, from: number, to: number) => {
      for (let n = 0; n < N; n++) {
        const at = (m: number, d: number): Vec => ({ x: line[m]!.x + side[m]!.x * d, z: line[m]!.z + side[m]!.z * d });
        out.patches.push({ kind, points: [at(n, from), at(n + 1, from), at(n + 1, to), at(n, to)] });
      }
    };
    strip('asphalt', -2.7, 2.7);
    for (const d of [-2.3, 2.3]) strip('paint', d - 0.07, d + 0.07);
  });
  const inside = (q: Vec) => b.rim.every((p, k) => { const w = b.rim[(k + 1) % b.rim.length]!, l = Math.hypot(w.x - p.x, w.z - p.z) || 1; return ((q.z - p.z) * (w.x - p.x) - (q.x - p.x) * (w.z - p.z)) / l > 9; });
  for (let k = 0; k < 9; k++) {
    const q = map.warp(b.u0 + (b.u1 - b.u0) * r(), b.v0 + (b.v1 - b.v0) * r());
    if (inside(q)) new Frame(out, q.x, q.z, 0, 1, 1).prop(pick(r, ['tree', 'tree', 'conifer', 'bush', 'poplar'] as const), 0, 0, r() * 6, range(r, 0.8, 1.4), pick(r, GREEN), r());
  }
  if (!ways.length) return;
  const clear = (q: Vec) => ways.every((w) => w.every((p) => Math.hypot(p.x - q.x, p.z - q.z) > 7.5));
  out.props = out.props.filter(clear);
  out.solids = out.solids.filter(clear);
  out.signs = out.signs.filter(clear);
}

/** Which junctions have lights. The rest have stop signs where a small street meets a bigger one. */
export function hasSignals(map: RoadMap, i: number, j: number): boolean {
  const arms = map.arms(i, j);
  if (arms.length < 3) return false;
  return arms.some((d) => map.lineClass(d & 1 ? 0 : 1, d & 1 ? i : j) !== 'street');
}

function junctionFurniture(map: RoadMap, i: number, j: number, out: CityChunk): void {
  const node = map.junction(i, j);
  if (!node || node.arms.length < 3) return;
  const lights = hasSignals(map, i, j);
  for (const arm of node.arms) {
    const axis: Axis = arm.dir & 1 ? 0 : 1, line = axis === 0 ? i : j;
    const p = map.point(axis, line, arm.s), out1 = arm.dir < 2 ? 1 : -1;
    // Travelling into the junction along this arm, and that direction's right-hand side.
    const dx = -p.dx * out1, dz = -p.dz * out1, rx = -dz, rz = dx;
    const half = ROADS[arm.roadClass].half, yaw = Math.atan2(-dx, -dz);
    if (lights) {
      const far = node.arms.find((a) => a.dir === ((arm.dir + 2) & 3));
      const q = far ? map.point(axis, line, far.s) : null;
      const cross = ROADS[map.lineClass(axis === 0 ? 1 : 0, axis === 0 ? j : i)].half;
      let base: Vec;
      if (q) base = { x: q.x + rx * (half + 0.9) + dx, z: q.z + rz * (half + 0.9) + dz };
      else {
        // The road ends here: stand on the pavement straight across the road it meets.
        const c = map.point(axis === 0 ? 1 : 0, axis === 0 ? j : i, map.lineAt(axis, line));
        const n = Math.sign(-c.dz * dx + c.dx * dz) * (cross + 1), a = Math.sign(c.dx * rx + c.dz * rz) * (half + 0.9);
        base = { x: c.x - c.dz * n + c.dx * a, z: c.z + c.dx * n + c.dz * a };
      }
      const reach = Math.min(half - 1.2, 6);
      // For signals the scale is the length of the arm over the road.
      out.props.push({ kind: 'signal', ...base, y: KERB, yaw, scale: reach + 0.9, colour: 0xffffff, seed: 0 });
      for (const back of reach > 4.5 ? [reach, 1.6] : [reach]) out.signals.push({ i, j, dir: arm.dir, x: base.x - rx * (back + 0.9), y: 5.5, z: base.z - rz * (back + 0.9), yaw });
    } else {
      const x = p.x + rx * (half + 0.7), z = p.z + rz * (half + 0.7);
      out.props.push({ kind: 'stop', x, y: KERB, z, yaw, scale: 1, colour: 0xffffff, seed: 0 });
      out.signs.push({ set: 'road', art: 0, x: x - dx * 0.09, y: 2.45, z: z - dz * 0.09, yaw, w: 0.58, h: 0.4, glow: false });
    }
  }
  // Street name plates on two opposite corners, one plate per road.
  for (const [a, b] of [[0, 1], [2, 3]] as const) {
    const first = node.arms.find((x) => x.dir === a), second = node.arms.find((x) => x.dir === b);
    if (!first || !second) continue;
    const p = map.point(1, j, first.s), q = map.point(0, i, second.s), side = a === 0 ? 1 : -1;
    const x = (p.x - p.dz * side * (ROADS[first.roadClass].half + 0.8) + q.x + q.dz * side * (ROADS[second.roadClass].half + 0.8)) / 2;
    const z = (p.z + p.dx * side * (ROADS[first.roadClass].half + 0.8) + q.z - q.dx * side * (ROADS[second.roadClass].half + 0.8)) / 2;
    out.props.push({ kind: 'post', x, y: KERB, z, yaw: 0, scale: 1, colour: 0xffffff, seed: 0 });
    const plate = (art: number, dx: number, dz: number, y: number) => {
      for (const turn of [0, Math.PI]) out.signs.push({ set: 'street', art, x, y, z, yaw: Math.atan2(-dz, dx) + turn, w: 1.5, h: 0.32, glow: false });
    };
    plate(streetName(map.seed, 1, j), p.dx, p.dz, 3.1);
    plate(streetName(map.seed, 0, i), q.dx, q.dz, 2.74);
  }
}

/** Everything in one chunk that is not road surface. */
export function cityChunk(map: RoadMap, cx: number, cz: number): CityChunk {
  const out: CityChunk = { blocks: [], wild: [], parts: [], props: [], signs: [], solids: [], pools: [], signals: [], lamplight: CLASSIC.lamp }, { country } = map;
  for (const i of [cx * 2, cx * 2 + 1]) {
    const land = country?.land(i, cz) ?? 'urban';
    let fill: BlockContent;
    if (land === 'wild') {
      const wild = wildBlock(map, i, cz);
      out.wild.push(wild);
      fill = landThings(map, wild);
    } else {
      const block = blockAt(map, i, cz);
      fill = fillBlock(map, block);
      furnish(map, block, fill);
      streetLife(map, block, fill);
      if (land === 'edge') rimOfCity(map, block, fill);
      out.blocks.push({ block, patches: fill.patches });
      if (land === 'urban') out.lamplight = STYLES[block.character].lamp;
    }
    out.parts.push(...fill.parts);
    out.props.push(...fill.props);
    out.signs.push(...fill.signs);
    out.solids.push(...fill.solids);
    out.pools.push(...fill.pools);
    junctionFurniture(map, i, cz, out);
  }
  return out;
}

/** Only what shows above the rooftops from kilometres away: the same towers that stand there when you arrive. */
export function skylineChunk(map: RoadMap, cx: number, cz: number): Part[] {
  const out: Part[] = [];
  for (const i of [cx * 2, cx * 2 + 1]) {
    const plan = planBlock(map, i, cz);
    if (plan.place.district === 'downtown' || plan.place.district === 'waterfront') out.push(...fillBlock(map, plan).parts.filter((p) => p.detail === 0));
  }
  return out;
}

/** Where a visit to a city begins: on an avenue in the nearest downtown. */
export function startPoint(map: RoadMap): ReturnType<RoadMap['start']> {
  let best: [i: number, j: number] | null = null, least = Infinity;
  for (let i = -45; i < 45; i++) {
    if (map.lineClass(0, i) !== 'avenue') continue;
    for (let j = -14; j < 14; j++) {
      const place = planBlock(map, i, j).place, d = Math.hypot(i, j * 2) + (1 - place.density) * 12;
      if (place.district === 'downtown' && d < least) { best = [i, j]; least = d; }
    }
  }
  return best ? map.start(best[0], best[1]) : map.start();
}
