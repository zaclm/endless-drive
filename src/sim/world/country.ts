/**
 * The world beyond the city: cities far apart, highways that join them, and the land between.
 * Everything is worked out from the seed and plan coordinates (u, v). Heights are in metres;
 * cities, their edges and small towns lie flat at 0.
 */
import { clamp } from '../core/maths.ts';
import { placeAt, type Place } from './districts.ts';
import { hash, hash01, noise2 } from './noise.ts';
import type { Axis, RoadMap } from './roads.ts';

/** Metres from one city to the next. */
export const CITY_GAP = 30000;
export const SEA = -5;
export type Biome = 'farmland' | 'forest' | 'hills' | 'desert' | 'coast';
export const BIOMES: readonly Biome[] = ['farmland', 'forest', 'hills', 'desert', 'coast'];
/** What gives a city its look. `town` is for the small ones along the way. */
export type Character = 'classic' | 'glass' | 'brick' | 'sunny' | 'harbour' | 'neon' | 'town';
const CHARACTERS: readonly Character[] = ['classic', 'glass', 'brick', 'sunny', 'harbour', 'neon'];

export const CITY_NAMES: readonly string[] = [
  'PORT AURELIA', 'NEW HALDEN', 'SAN ORELIO', 'KINGSFERRY', 'LAKE MERIDIAN', 'EAST VARLEY', 'CORAL POINT', 'GRANITE FALLS', 'MONTROSE CITY', 'BELLHAVEN', 'SILVERTON', 'CAPE ASTER',
  'FORT CALDER', 'NORTH ELLISON', 'SANTA LUMA', 'IRONBRIDGE', 'WESTMERE', 'PALOMA BAY', 'RED HARBOR', 'ST. CLAIRE', 'HARLOW HEIGHTS', 'VISTA GRANDE', 'BLACKWATER', 'EVERLY',
  'OLD CARDIFF', 'MARLOWE', 'SUNDOWN BEACH', 'HIGHGATE', 'COPPER CITY', 'TWIN RIVERS', 'LANTERN HILL', 'GOLDEN PASS',
];
export const TOWN_NAMES: readonly string[] = [
  'DRY CREEK', 'MILLBROOK', 'PINE HOLLOW', 'COTTONWOOD', 'LITTLE FORK', 'SADDLE RIDGE', 'WILLOW BEND', 'CLEARWATER', 'FOXFIELD', 'JUNIPER', 'STONY POINT', 'MAPLE CROSS',
  'EAGLE REST', 'HAPPY VALLEY', 'LONE TREE', 'BISON FLATS', 'APPLETON', 'ROCKY FORD', 'SWEETWATER', 'COPPER MILL', 'HAYES LANDING', 'WINDY GAP', 'OAK GROVE', 'BLUE LAKE',
  'CEDAR SPRINGS', 'MOSSWOOD', 'QUIET HARBOR', 'BIRCHFIELD', 'SANDSTONE', 'FAIRVIEW', 'HONEY RUN', 'NORTHWOOD',
];

export interface City { a: number; b: number; u: number; v: number; r: number; character: Character; name: number }
/** A small town on a highway: one group of blocks, given by its corners in plan coordinates. */
export interface Town { u0: number; u1: number; v0: number; v1: number; s: number; name: number }
/** A place to stop beside the highway, on the right for travel in direction `sign`. */
export interface Stop { s: number; sign: 1 | -1; kind: 'fuel' | 'rest' }
/** The road between two cities. */
export interface Stretch { axis: Axis; line: number; from: City; to: City; biomes: [Biome, Biome, Biome]; cuts: [number, number]; seaSide: 1 | -1; town: Town; stops: Stop[] }
export interface Spot { axis: Axis; line: number; s: number; d: number; stretch: Stretch }

/** Furthest a city's ring road can be from its centre, beyond its nominal radius. */
const RING = 1650, FADE = 1500;
const TOWN_EDGE = 420, TOWN_FADE = 900;
/** Half the length of a stop with its ramps, and how far it reaches from the middle of the road. */
export const STOP_LENGTH = 230, STOP_DEPTH = 64;
const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class Country {
  private map: RoadMap;
  private seed: number;
  private urbanCells = new Map<string, boolean>();
  private stretches = new Map<string, Stretch>();
  private trunks = new Map<number, number>();
  private avenues = new Map<number, number>();

  constructor(map: RoadMap) { this.map = map; this.seed = map.seed; }

  // Cities --------------------------------------------------------------------------

  city(a: number, b: number): City {
    const { seed } = this, home = a === 0 && b === 0, jitter = (k: number) => (home ? 0 : (hash01(seed, k, a, b) * 2 - 1) * 900);
    return { a, b, u: a * CITY_GAP + jitter(61), v: b * CITY_GAP + jitter(62), r: 3000 + 700 * hash01(seed, 63, a, b), character: this.character(a, b), name: this.cityName(a, b) };
  }
  /** Neighbours along a road never look the same: each step moves on through the list. */
  private character(a: number, b: number): Character {
    const n = CHARACTERS.length;
    return CHARACTERS[(((hash(this.seed, 64) % n) + a + 2 * b) % n + n) % n]!;
  }
  private cityName(a: number, b: number): number {
    const n = CITY_NAMES.length;
    return (((hash(this.seed, 65) % n) + 5 * a + 11 * b) % n + n) % n;
  }
  nearestCity(u: number, v: number): City { return this.city(Math.round(u / CITY_GAP), Math.round(v / CITY_GAP)); }

  // Highways between cities ---------------------------------------------------------------

  /** The highway line that carries on through the country for row or column `b` of cities. */
  trunkLine(axis: Axis, b: number): number {
    const key = b * 2 + axis;
    let best = this.trunks.get(key);
    if (best !== undefined) return best;
    const { map } = this, middle = map.lineNear(axis, b * CITY_GAP);
    best = middle;
    for (let k = 0; k < 60; k++) {
      if (map.lineClass(axis, middle + k) === 'highway') { best = middle + k; break; }
      if (map.lineClass(axis, middle - k) === 'highway') { best = middle - k; break; }
    }
    this.trunks.set(key, best);
    return best;
  }
  isTrunk(axis: Axis, n: number): boolean { return this.trunkLine(axis, Math.round(this.map.lineAt(axis, n) / CITY_GAP)) === n; }

  // Where the city is -------------------------------------------------------------------

  /** The last avenue at or before line n. Groups of blocks between avenues belong to a city or do not, as a whole. */
  private avenue(axis: Axis, n: number): number {
    const key = n * 2 + axis, known = this.avenues.get(key);
    if (known !== undefined) return known;
    let k = n;
    while (this.map.lineClass(axis, k) !== 'avenue') k--;
    if (this.avenues.size > 20000) this.avenues.clear();
    this.avenues.set(key, k);
    return k;
  }
  private nextAvenue(axis: Axis, n: number): number {
    let k = n + 1;
    while (this.map.lineClass(axis, k) !== 'avenue') k++;
    return k;
  }

  /** Is the block between lines i, i + 1 and j, j + 1 built up? */
  urban(i: number, j: number): boolean {
    const p = this.avenue(0, i), q = this.avenue(1, j), key = `${p},${q}`;
    let known = this.urbanCells.get(key);
    if (known === undefined) {
      const { map } = this, u0 = map.lineAt(0, p), u1 = map.lineAt(0, this.nextAvenue(0, p)), v0 = map.lineAt(1, q), v1 = map.lineAt(1, this.nextAvenue(1, q));
      const u = (u0 + u1) / 2, v = (v0 + v1) / 2, c = this.nearestCity(u, v), angle = Math.atan2(v - c.v, u - c.u);
      const wobble = 1 + 0.16 * noise2(this.seed ^ 0x6a11, Math.cos(angle) * 1.7 + c.a * 9, Math.sin(angle) * 1.7 + c.b * 9);
      known = Math.hypot(u - c.u, v - c.v) < c.r * wobble || this.inTown(u, v);
      if (this.urbanCells.size > 6000) this.urbanCells.clear();
      this.urbanCells.set(key, known);
    }
    return known;
  }
  private inTown(u: number, v: number): boolean {
    const t = this.nearest(u, v).stretch.town;
    return u > t.u0 && u < t.u1 && v > t.v0 && v < t.v1;
  }
  /** 'urban', 'edge' (flat land right outside a ring road) or 'wild'. */
  land(i: number, j: number): 'urban' | 'edge' | 'wild' {
    if (this.urban(i, j)) return 'urban';
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if ((a || b) && this.urban(i + a, j + b)) return 'edge';
    return 'wild';
  }

  place(u: number, v: number, i: number, j: number): Place {
    if (!this.urban(i, j)) return { district: 'country', density: 0 };
    const c = this.nearestCity(u, v), far = Math.hypot(u - c.u, v - c.v);
    if (far > CITY_GAP / 4) {
      const { axis, line } = this.nearest(u, v);
      const main = axis === 0 ? i === line || i + 1 === line : j === line || j + 1 === line;
      return { district: main ? 'midrise' : 'residential', density: 0 };
    }
    // Tall in the middle, lower towards the edge.
    return placeAt(this.seed, u, v, 0.22 - 0.5 * smooth(0.2, 1, far / c.r), c.character);
  }
  characterAt(u: number, v: number): Character {
    const c = this.nearestCity(u, v);
    return Math.hypot(u - c.u, v - c.v) > CITY_GAP / 4 ? 'town' : c.character;
  }

  // The road between two cities -------------------------------------------------------------

  /** `b` is the row (axis 1) or column (axis 0) of cities, `a` the city the stretch starts from. */
  stretch(axis: Axis, b: number, a: number): Stretch {
    const key = `${axis},${b},${a}`, known = this.stretches.get(key);
    if (known) return known;
    const { map, seed } = this, line = this.trunkLine(axis, b), id = hash(seed, 70 + axis, a, b);
    const r = (k: number) => hash01(id, k);
    const order = [...BIOMES];
    for (let k = order.length - 1; k > 0; k--) { const n = Math.floor(r(k) * (k + 1)); [order[k], order[n]] = [order[n]!, order[k]!]; }
    const base = a * CITY_GAP, at = base + CITY_GAP / 2 + (r(11) * 2 - 1) * 1000, other: Axis = axis === 0 ? 1 : 0;
    // The town is the group of blocks around the highway near the half-way point.
    const m = this.avenue(other, map.lineNear(other, at)), m1 = this.nextAvenue(other, m), n = this.avenue(axis, line), n1 = this.nextAvenue(axis, line);
    const lo = map.lineAt(other, m), hi = map.lineAt(other, m1), l0 = map.lineAt(axis, n), l1 = map.lineAt(axis, n1);
    const town: Town = { u0: axis === 0 ? l0 : lo, u1: axis === 0 ? l1 : hi, v0: axis === 0 ? lo : l0, v1: axis === 0 ? hi : l1, s: (lo + hi) / 2, name: Math.floor(r(12) * TOWN_NAMES.length) };
    const s1 = base + 8600 + r(13) * 900, s2 = base + CITY_GAP - 8600 - r(14) * 900, turn = r(15) < 0.5;
    const stops: Stop[] = [
      { s: s1, sign: 1, kind: turn ? 'fuel' : 'rest' }, { s: s1 + 620, sign: -1, kind: 'fuel' },
      { s: s2, sign: 1, kind: 'fuel' }, { s: s2 + 620, sign: -1, kind: turn ? 'rest' : 'fuel' },
    ];
    const made: Stretch = {
      axis, line, from: axis === 0 ? this.city(b, a) : this.city(a, b), to: axis === 0 ? this.city(b, a + 1) : this.city(a + 1, b),
      biomes: [order[0]!, order[1]!, order[2]!], cuts: [base + 11400 + r(16) * 900, base + 17700 + r(17) * 900], seaSide: r(18) < 0.5 ? 1 : -1, town, stops,
    };
    if (this.stretches.size > 200) this.stretches.clear();
    this.stretches.set(key, made);
    return made;
  }
  on(axis: Axis, line: number, s: number): Stretch { return this.stretch(axis, Math.round(this.map.lineAt(axis, line) / CITY_GAP), Math.floor(s / CITY_GAP)); }

  /** The nearest country highway: how far along it (s) and how far beside it (d, growing with u or v). */
  nearest(u: number, v: number): Spot {
    const { map } = this, c = Math.round(u / CITY_GAP), r = Math.round(v / CITY_GAP), li = this.trunkLine(0, c), lj = this.trunkLine(1, r);
    const du = u - map.lineAt(0, li), dv = v - map.lineAt(1, lj);
    return Math.abs(du) < Math.abs(dv) ? { axis: 0, line: li, s: v, d: du, stretch: this.stretch(0, c, Math.floor(v / CITY_GAP)) } : { axis: 1, line: lj, s: u, d: dv, stretch: this.stretch(1, r, Math.floor(u / CITY_GAP)) };
  }

  // The land ----------------------------------------------------------------------------------

  /** 0 in and around cities and towns, 1 in the open. */
  wild(u: number, v: number, t: Town = this.nearest(u, v).stretch.town): number {
    const c = this.nearestCity(u, v), city = smooth(c.r + RING, c.r + RING + FADE, Math.hypot(u - c.u, v - c.v));
    if (city === 0) return 0;
    const far = Math.hypot(Math.max(0, t.u0 - u, u - t.u1), Math.max(0, t.v0 - v, v - t.v1));
    return Math.min(city, smooth(TOWN_EDGE, TOWN_EDGE + TOWN_FADE, far));
  }
  /** How much of each kind of land there is along a stretch, in the order of BIOMES. */
  mix(t: Stretch, s: number): number[] {
    const x = smooth(t.cuts[0] - 500, t.cuts[0] + 500, s), y = smooth(t.cuts[1] - 500, t.cuts[1] + 500, s), w = [1 - x, x - y, y], out = [0, 0, 0, 0, 0];
    t.biomes.forEach((b, k) => { out[BIOMES.indexOf(b)]! += w[k]!; });
    return out;
  }

  /** Height of the middle of a country highway. The whole road is level from side to side. */
  roadHeight(axis: Axis, line: number, s: number): number {
    const t = this.on(axis, line, s), at = this.map.lineAt(axis, line), open = axis === 0 ? this.wild(at, s, t.town) : this.wild(s, at, t.town);
    return open === 0 ? 0 : open * this.rise(t, s, this.mix(t, s));
  }
  private rise(t: Stretch, s: number, w: number[]): number {
    const wave = clamp(1.35 * noise2(this.seed ^ 0x3d21 ^ (t.axis * 77 + t.line), s / 850, 0.37), -1, 1) + 1;
    const swell = 3 * w[0]! + 9 * w[1]! + 20 * w[2]! + 5 * w[3]! + 5 * w[4]!;
    // Nobody wants a petrol station on a slope. Stops come in pairs, one for each direction, on one level stretch.
    let level = 1;
    for (const k of [0, 2]) level = Math.min(level, smooth(STOP_LENGTH, STOP_LENGTH + 700, Math.max(t.stops[k]!.s - s, s - t.stops[k + 1]!.s)));
    return (swell * wave) * level + (1 - level) * swell + 4 * w[4]!;
  }

  /** Height of the land, whatever the road does. Below SEA there is water. */
  height(u: number, v: number): number { return this.heightNear(u, v, this.nearest(u, v)); }
  heightNear(u: number, v: number, near: Spot): number {
    const { stretch: t, s, d } = near, open = this.wild(u, v, t.town);
    const w = this.mix(t, s), far = Math.abs(d), side = d < 0 ? -1 : 1, { seed } = this;
    // The road's own height at this point along it, so its shoulders are level whatever the land does.
    const road = this.roadHeight(t.axis, t.line, s);
    if (open === 0 && (road === 0 || far > 200)) return 0;
    let level = 0;
    for (const p of t.stops) if (this.sideOf(t.axis, p.sign) === side) level = Math.max(level, 1 - smooth(STOP_LENGTH - 10, STOP_LENGTH + 90, Math.abs(s - p.s)));
    const start = 24 + level * (STOP_DEPTH - 16), loose = smooth(start, start + 170, far);
    if (loose === 0) return road;
    const base = road + loose * (open * this.rise(t, s, w) - road);
    const n = (k: number, size: number) => noise2(seed ^ k, u / size, v / size);
    let land = 0;
    if (w[0]) land += w[0] * 6 * n(0x11, 430);
    if (w[1]) land += w[1] * (6 + 22 * n(0x22, 390) + 26 * smooth(200, 1500, far) * (n(0x23, 1300) + 0.3));
    if (w[2]) land += w[2] * (10 + 24 * n(0x33, 240) + smooth(30, 1100, far) * (170 * Math.max(0, n(0x34, 1500) + 0.32) + 46 * n(0x35, 520)));
    if (w[3]) land += w[3] * (5 * n(0x44, 150) + smooth(260, 420, far) * (78 * smooth(0.1, 0.17, n(0x45, 1000)) + 45 * smooth(0.25, 0.3, n(0x46, 620))));
    let sea = 0;
    if (w[4]) {
      const x = d * t.seaSide;
      if (x > 0) sea = w[4] * smooth(36, 175 + 130 * n(0x55, 420), x);
      else land += w[4] * (8 * n(0x56, 200) + 60 * smooth(40, 900, far) * (n(0x57, 700) + 0.45));
    }
    return base + open * (loose * land * (1 - sea) + sea * (-13 - base));
  }
  /** On which side of the line (growing or shrinking u or v) the right-hand edge is for travel in direction `sign`. */
  sideOf(axis: Axis, sign: 1 | -1): 1 | -1 { return (axis === 0 ? -sign : sign) as 1 | -1; }

  /** Ends of a chunk or block at height 0 everywhere, so it can be drawn as flat ground. */
  flat(u0: number, u1: number, v0: number, v1: number): boolean {
    return [[u0, v0], [u1, v0], [u0, v1], [u1, v1], [(u0 + u1) / 2, (v0 + v1) / 2]].every(([u, v]) => this.wild(u!, v!) === 0);
  }
}
