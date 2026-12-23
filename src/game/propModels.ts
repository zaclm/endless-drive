/** Shapes for street furniture, trees and other cars. Each model is one mesh, so it can be drawn many times at once. */
import * as THREE from 'three';
import { mulberry32 } from '../sim/core/rng.ts';
import type { PropKind } from '../sim/world/city.ts';
import { loft, type Section } from './loft.ts';

interface Dress { tint?: number; glow?: number; gloss?: number }

/** Collects simple shapes into one geometry with a colour, tint, glow and gloss per vertex. */
export class ModelBuilder {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private col: number[] = []; private mask: number[] = []; private index: number[] = [];
  private c = new THREE.Color();

  add(g: THREE.BufferGeometry, colour: number, { tint = 0, glow = 0, gloss = 0 }: Dress = {}): this {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv'), first = this.pos.length / 3;
    this.c.set(colour);
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.mask.push(tint, glow, gloss);
    }
    const idx = g.getIndex();
    for (let i = 0; i < (idx ? idx.count : p.count); i++) this.index.push(first + (idx ? idx.getX(i) : i));
    return this;
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, colour: number, dress?: Dress): this { return this.add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), colour, dress); }
  /** A round post standing at (x, z) from y upwards. */
  post(r0: number, r1: number, h: number, x: number, y: number, z: number, colour: number, dress?: Dress, sides = 7): this { return this.add(new THREE.CylinderGeometry(r1, r0, h, sides).translate(x, y + h / 2, z), colour, dress); }
  /** Recolours every vertex added so far, for shading leaves by height. */
  shade(fn: (x: number, y: number, z: number) => number, from = 0): this {
    for (let i = from; i < this.pos.length / 3; i++) {
      const k = fn(this.pos[i * 3]!, this.pos[i * 3 + 1]!, this.pos[i * 3 + 2]!);
      for (let a = 0; a < 3; a++) this.col[i * 3 + a]! *= k;
    }
    return this;
  }
  get size(): number { return this.pos.length / 3; }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const put = (name: string, a: number[], n: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
    put('position', this.pos, 3); put('normal', this.nor, 3); put('uv', this.uv, 2); put('aColour', this.col, 3); put('aMask', this.mask, 3);
    g.setIndex(this.index);
    return g;
  }
}

// Building shapes, all one metre in size, standing on y = 0 ---------------------------------

export function buildingShapes(): Record<'box' | 'gable' | 'wedge' | 'cylinder', THREE.BufferGeometry> {
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  // Nobody sees the underside, so leave it out.
  box.setIndex([...(box.getIndex()!.array as Uint16Array)].filter((_, i) => i < 18 || i >= 24));
  const prism = (side: [number, number][]): THREE.BufferGeometry => {
    const pos: number[] = [], n = side.length;
    const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let k = 0; k < n; k++) {
      const [z0, y0] = side[k]!, [z1, y1] = side[(k + 1) % n]!;
      quad([-0.5, y0, z0], [-0.5, y1, z1], [0.5, y1, z1], [0.5, y0, z0]);
    }
    for (const x of [-0.5, 0.5]) for (let k = 1; k < n - 1; k++) {
      const [a, b, c] = [side[0]!, side[k]!, side[k + 1]!].map(([z, y]) => [x, y, z]) as [number[], number[], number[]];
      if (x < 0) pos.push(...a, ...c, ...b); else pos.push(...a, ...b, ...c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  };
  return {
    box,
    gable: prism([[0.5, 0], [-0.5, 0], [0, 1]]),
    wedge: prism([[0.5, 0], [-0.5, 0], [-0.5, 1], [0.5, 0.16]]),
    cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 28, 1).translate(0, 0.5, 0),
  };
}

// Cars ----------------------------------------------------------------------------------------

interface CarShape { body: Section[]; cabin: Section[]; roof: Section[]; wheel: number; axles: [number, number]; half: number; nose: number; tail: number; lampY: number }
const CARS: Record<'sedan' | 'suv' | 'van', CarShape> = {
  sedan: {
    body: [[-2.3, 0.7, 0.36, 0.86], [-2.2, 0.84, 0.28, 0.95], [-1.2, 0.9, 0.2, 0.98], [0.7, 0.9, 0.2, 0.95], [1.7, 0.88, 0.22, 0.84], [2.15, 0.8, 0.26, 0.72], [2.28, 0.66, 0.32, 0.6]],
    cabin: [[-1.75, 0.66, 0.88, 0.95, 0.95], [-1.0, 0.76, 0.86, 1.36, 0.82], [0.1, 0.78, 0.86, 1.4, 0.8], [1.1, 0.7, 0.86, 0.92, 0.95]],
    roof: [[-1.05, 0.56, 1.31, 1.36], [-0.85, 0.62, 1.34, 1.42], [0.1, 0.62, 1.36, 1.43], [0.28, 0.55, 1.32, 1.37]], wheel: 0.33, axles: [1.36, -1.36], half: 0.8, nose: 2.25, tail: -2.28, lampY: 0.6,
  },
  suv: {
    body: [[-2.25, 0.78, 0.42, 1.0], [-2.15, 0.9, 0.34, 1.1], [-0.8, 0.95, 0.28, 1.12], [0.8, 0.95, 0.28, 1.08], [1.75, 0.92, 0.3, 1.0], [2.1, 0.84, 0.34, 0.86], [2.22, 0.7, 0.4, 0.74]],
    cabin: [[-2.12, 0.72, 1.0, 1.12, 0.95], [-1.85, 0.8, 1.0, 1.66, 0.84], [0.1, 0.82, 1.0, 1.7, 0.84], [1.05, 0.76, 1.0, 1.08, 0.95]],
    roof: [[-1.95, 0.62, 1.6, 1.66], [-1.6, 0.68, 1.64, 1.73], [0.05, 0.68, 1.66, 1.74], [0.25, 0.6, 1.62, 1.67]], wheel: 0.37, axles: [1.36, -1.34], half: 0.84, nose: 2.18, tail: -2.24, lampY: 0.78,
  },
  van: {
    body: [[-2.6, 0.86, 0.4, 2.05], [-2.5, 0.95, 0.34, 2.15], [0.7, 0.97, 0.3, 2.15], [1.25, 0.95, 0.3, 1.6, 0.92], [1.9, 0.92, 0.32, 1.08], [2.4, 0.82, 0.38, 0.92], [2.5, 0.7, 0.42, 0.78]],
    cabin: [[0.55, 0.9, 1.18, 2.0, 0.9], [0.8, 0.965, 1.16, 2.02, 0.9], [1.3, 0.93, 1.14, 1.63, 0.93], [1.82, 0.88, 1.06, 1.14, 0.96]],
    roof: [[-2.4, 0.7, 2.1, 2.17], [0.55, 0.7, 2.1, 2.17]], wheel: 0.36, axles: [1.6, -1.6], half: 0.86, nose: 2.46, tail: -2.58, lampY: 0.72,
  },
};
const GLASS = 0x10161d, RUBBER = 0x16181a;

export function carGeometry(kind: 'sedan' | 'suv' | 'van' | 'truck', near: boolean, dot = false): THREE.BufferGeometry {
  if (dot && kind !== 'truck') return carDot(CARS[kind]);
  const m = new ModelBuilder(), ring = near ? 18 : 8, seg = near ? 14 : 6;
  if (kind === 'truck') {
    m.box(2.35, 2.5, 5.3, 0, 2.15, -1.2, 0xffffff, { tint: 1 }).box(2.2, 0.3, 7.4, 0, 0.75, -0.1, 0x25282b);
    m.add(loft([[1.75, 1.05, 0.5, 2.5], [2.9, 1.08, 0.5, 2.5, 0.96], [3.45, 1.06, 0.5, 1.6], [3.75, 1, 0.5, 1.3]], 6, ring), 0x3a5f86, { gloss: 0.6 });
    m.add(loft([[2.8, 1.0, 1.55, 2.38, 0.95], [3.36, 1.0, 1.5, 1.66]], 6, ring), GLASS, { gloss: 1 });
    wheels(m, [2.7, -2.3, -3.2], 0.95, 0.48, seg);
    lamps(m, 0.8, 0.85, 3.74, -3.86, near);
    return m.build();
  }
  const c = CARS[kind];
  m.add(loft(c.body, 5.5, ring), 0xffffff, { tint: 1, gloss: 0.75 });
  m.add(loft(c.cabin, 7, ring), GLASS, { gloss: 1 });
  m.add(loft(c.roof, 4, ring), 0xffffff, { tint: 1, gloss: 0.75 });
  wheels(m, c.axles, c.half, c.wheel, seg);
  lamps(m, 0.56, c.lampY, c.nose, c.tail, near);
  if (near) {
    m.box(0.7, 0.1, 0.05, 0, c.lampY - 0.14, c.nose + 0.02, 0x0c0d0f).box(0.5, 0.11, 0.03, 0, c.lampY + 0.02, c.tail - 0.02, 0xd8d8d0);
    for (const x of [-1, 1]) m.box(0.16, 0.11, 0.1, x * (c.half + 0.18), c.lampY + (kind === 'sedan' ? 0.42 : 0.5), kind === 'van' ? 1.35 : 0.72, 0xffffff, { tint: 1, gloss: 0.5 });
  }
  return m.build();
}
/** A few pixels tall: the outline, the colours and the lights are all that is left. */
function carDot(c: CarShape): THREE.BufferGeometry {
  const m = new ModelBuilder(), inner = (s: Section[]) => s.slice(1, 3);
  m.add(loft(c.body.filter((_, i) => i % 2 === 0), 5.5, 6), 0xffffff, { tint: 1, gloss: 0.75 });
  m.add(loft(c.cabin, 7, 6), GLASS, { gloss: 1 });
  m.add(loft(c.roof.length > 2 ? inner(c.roof) : c.roof, 4, 6), 0xffffff, { tint: 1, gloss: 0.75 });
  for (const z of c.axles) m.box(c.half * 2 + 0.2, c.wheel * 1.8, c.wheel * 1.8, 0, c.wheel, z, RUBBER);
  for (const s of [-1, 1]) {
    m.box(0.4, 0.12, 0.1, s * 0.56, c.lampY, c.nose - 0.02, 0xfff3da, { glow: 1, gloss: 0.8 });
    m.box(0.36, 0.13, 0.08, s * 0.6, c.lampY + 0.2, c.tail + 0.02, 0x9c1212, { glow: 0.6, gloss: 0.5 });
  }
  return m.build();
}
function wheels(m: ModelBuilder, axles: readonly number[], half: number, r: number, seg: number): void {
  for (const z of axles) for (const x of [-half, half]) {
    m.add(new THREE.CylinderGeometry(r + 0.06, r + 0.06, 0.3, seg).rotateZ(Math.PI / 2).translate(x * 0.9, r + 0.03, z), 0x050607);
    m.add(new THREE.CylinderGeometry(r, r, 0.22, seg).rotateZ(Math.PI / 2).translate(x, r, z), RUBBER);
    m.add(new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.235, seg).rotateZ(Math.PI / 2).translate(x, r, z), 0x9ba0a5, { gloss: 0.6 });
  }
}
function lamps(m: ModelBuilder, x: number, y: number, nose: number, tail: number, near: boolean): void {
  for (const s of [-1, 1]) {
    m.box(near ? 0.34 : 0.4, 0.12, 0.1, s * x, y, nose - 0.02, 0xfff3da, { glow: 1, gloss: 0.8 });
    m.box(0.36, 0.13, 0.08, s * (x + 0.04), y + 0.2, tail + 0.02, 0x9c1212, { glow: 0.6, gloss: 0.5 });
    // Indicators: +x is the left side of a car that faces +z.
    m.box(0.13, 0.1, 0.12, s * (x + 0.2), y - 0.02, nose - 0.08, 0xffa01e, { glow: s > 0 ? 5 : 6 }).box(0.14, 0.09, 0.08, s * (x + 0.02), y + 0.07, tail + 0.02, 0xffa01e, { glow: s > 0 ? 5 : 6 });
  }
}

// Trees ------------------------------------------------------------------------------------------

/** Leaf cards spread over a crown, lit as if the crown were one soft ball. */
function crown(m: ModelBuilder, n: number, size: number, c: [number, number, number], r: [number, number, number], seed: number): void {
  const rand = mulberry32(seed), pos: number[] = [], nor: number[] = [], uv: number[] = [], index: number[] = [];
  const at = new THREE.Vector3(), out = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), e = new THREE.Euler();
  for (let k = 0; k < n; k++) {
    // Even spread over a ball, a little inside the surface, thinner underneath.
    const y = 1 - 1.75 * ((k + 0.5) / n), ring = Math.sqrt(1 - y * y), t = k * 2.39996 + rand(), depth = 0.66 + 0.34 * rand();
    out.set(Math.cos(t) * ring, y, Math.sin(t) * ring);
    at.set(c[0] + out.x * r[0] * depth, c[1] + out.y * r[1] * depth, c[2] + out.z * r[2] * depth);
    e.set(rand() * 6.3, rand() * 6.3, rand() * 6.3);
    const s = size * (0.75 + rand() * 0.55);
    a.set(s / 2, 0, 0).applyEuler(e);
    b.set(0, s / 2, 0).applyEuler(e);
    const first = pos.length / 3;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      pos.push(at.x + a.x * i + b.x * j, at.y + a.y * i + b.y * j, at.z + a.z * i + b.z * j);
      nor.push(out.x, out.y + 0.35, out.z);
      uv.push((i + 1) / 2, (j + 1) / 2);
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.normalizeNormals();
  const from = m.size;
  m.add(g, 0xffffff, { tint: 1 });
  m.shade((x, y, z) => {
    const h = (y - c[1]) / r[1], d = Math.hypot((x - c[0]) / r[0], h, (z - c[2]) / r[2]);
    return Math.min(1.3, Math.max(0.35, 0.72 + h * 0.36) * (0.55 + 0.5 * d));
  }, from);
}
/** The same crown as solid lumps, for distance. */
function lumps(m: ModelBuilder, list: [number, number, number, number, number][], detail: number, dim = 1): void {
  const from = m.size;
  for (const [x, y, z, r, tall] of list) {
    const g = new THREE.IcosahedronGeometry(1, detail), p = g.getAttribute('position'), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = 1 + 0.16 * Math.sin(v.x * 5 + x * 3) * Math.cos(v.z * 4.3 + y) + 0.1 * Math.sin(v.y * 7 + z);
      p.setXYZ(i, v.x * r * k + x, v.y * tall * k + y, v.z * r * k + z);
      g.getAttribute('normal').setXYZ(i, v.x, v.y, v.z);
    }
    m.add(g, 0xffffff, { tint: 1 });
  }
  const ys = list.map((l) => l[1] - l[4]), top = list.map((l) => l[1] + l[4]), lo = Math.min(...ys), hi = Math.max(...top);
  m.shade((_x, y) => dim * (0.42 + 0.6 * ((y - lo) / (hi - lo))), from);
}

/** Trunk and leaves are separate models because leaves use a see-through texture. */
interface Tree { wood: THREE.BufferGeometry; leaves: THREE.BufferGeometry; far: THREE.BufferGeometry; dot: THREE.BufferGeometry }
const BARK = 0x5a4a3a;

export function treeModels(): Record<'tree' | 'poplar' | 'conifer' | 'palm' | 'bush', Tree> {
  const wood = (fn: (m: ModelBuilder) => void) => { const m = new ModelBuilder(); fn(m); return m.build(); };
  const branch = (m: ModelBuilder, x: number, z: number, y: number, len: number, lean: number, turn: number) => {
    m.add(new THREE.CylinderGeometry(0.035, 0.08, len, 5).translate(0, len / 2, 0).rotateZ(lean).rotateY(turn).translate(x, y, z), BARK);
  };
  const conifer = (layers: number, sides: number) => wood((m) => {
    m.post(0.16, 0.1, 1.6, 0, 0, 0, BARK);
    const near = layers > 5;
    for (let k = 0; k < layers; k++) {
      const f = k / layers, r = 1.75 * (1 - f) + 0.25, y = 0.9 + f * 6.2, h = near ? 2 : 9 / layers + 0.6;
      const g = new THREE.ConeGeometry(r, h, sides, 1, true).translate(0, y + h / 2, 0), p = g.getAttribute('position');
      if (near) for (let i = 0; i < p.count; i++) if (p.getY(i) < y + 0.1) { const j = 1 + ((i * 7 + k * 3) % 3 - 1) * 0.14; p.setXYZ(i, p.getX(i) * j, p.getY(i) + (j - 1) * 1.1, p.getZ(i) * j); }
      const from = m.size;
      m.add(g, 0x6f9a78, { tint: 0.55 });
      m.shade((_x, yy) => 0.38 + 0.5 * ((yy - y) / h) + f * 0.12, from);
    }
  });
  const palm = (sides: number, fronds: number, steps: number) => wood((m) => {
    // A slightly leaning trunk made of short rings, then a ball of drooping fronds.
    const rings = sides > 5 ? 9 : 2, lean = (t: number) => 0.55 * t * t;
    for (let k = 0; k < rings; k++) {
      const h = 6.5 / rings, x0 = lean(k / rings), x1 = lean((k + 1) / rings);
      m.add(new THREE.CylinderGeometry(0.13 + 0.05 * (1 - (k + 1) / rings), 0.15 + 0.06 * (1 - k / rings), h * 1.04, sides, 1, true).rotateZ(-Math.atan2(x1 - x0, h)).translate((x0 + x1) / 2, (k + 0.5) * h, 0), k % 2 ? 0x867459 : 0x786850);
    }
    const pos: number[] = [], nor: number[] = [], index: number[] = [];
    for (let k = 0; k < fronds; k++) {
      const a = k * 2.39996, up = 1 - (k / fronds) * 1.35, first = pos.length / 3, long = 2.5 + 0.5 * Math.sin(k * 5.1);
      for (let s = 0; s <= steps; s++) {
        const t = s / steps, out = long * t * (0.75 + 0.25 * (1 - Math.abs(up))), y = 6.5 + up * 1.9 * t - 2.3 * t * t, w = 0.36 * Math.sin(Math.min(1, t * 0.93 + 0.12) * Math.PI) + 0.02;
        for (const e of [-1, 0, 1]) {
          pos.push(0.55 + Math.cos(a) * out - Math.sin(a) * w * e, y - (e ? w * 0.8 : 0), Math.sin(a) * out + Math.cos(a) * w * e);
          nor.push(-Math.sin(a) * e * 0.5 + Math.cos(a) * 0.3, 0.9, Math.cos(a) * e * 0.5 + Math.sin(a) * 0.3);
        }
        if (s) { const q = first + s * 3; index.push(q - 3, q - 2, q, q - 2, q + 1, q, q - 2, q - 1, q + 1, q - 1, q + 2, q + 1); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(index);
    g.normalizeNormals();
    const from = m.size;
    m.add(g, 0xffffff, { tint: 1 });
    m.shade((_x, y) => Math.min(1.1, Math.max(0.5, 0.75 + (y - 6.2) * 0.25)), from);
  });
  const empty = new ModelBuilder().box(0, 0, 0, 0, 0, 0, 0).build();
  const leafy = (cards: number, size: number, c: [number, number, number], r: [number, number, number], trunk: number, seed: number, far: [number, number, number, number, number][]): Tree => {
    const leaves = new ModelBuilder();
    crown(leaves, cards, size, c, r, seed);
    return {
      wood: wood((m) => {
        if (trunk) { m.post(0.17, 0.09, trunk, 0, 0, 0, BARK); for (let k = 0; k < 4; k++) branch(m, 0, 0, trunk * (0.55 + k * 0.1), r[0] * 0.85, 0.75, k * 1.7); }
        // Something dark inside, so you never see straight through.
        lumps(m, [[c[0], c[1] - r[1] * 0.05, c[2], r[0] * 0.58, r[1] * 0.6]], 1, 0.4);
      }),
      leaves: leaves.build(),
      far: wood((m) => { if (trunk) m.post(0.17, 0.1, trunk, 0, 0, 0, BARK, undefined, 4); lumps(m, far, 1, 0.92); }),
      dot: wood((m) => { if (trunk) m.post(0.2, 0.12, trunk, 0, 0, 0, BARK, undefined, 3); lumps(m, [far[0]!].map(([x, y, z, r, t]) => [x, y - 0.2, z, r * (far.length > 1 ? 1.2 : 1), t * 1.05]), 0, 0.92); }),
    };
  };
  return {
    tree: leafy(110, 1.75, [0, 4.9, 0], [2.6, 2.35, 2.6], 4.4, 5, [[0, 5.2, 0, 2.25, 2.05], [1.2, 4.4, 0.7, 1.55, 1.3], [-1.1, 4.5, -0.8, 1.6, 1.35]]),
    poplar: leafy(90, 1.3, [0, 5.3, 0], [1.15, 4.4, 1.15], 2.6, 8, [[0, 5.3, 0, 1.12, 4.3]]),
    bush: leafy(26, 0.95, [0, 0.55, 0], [0.7, 0.55, 0.7], 0, 9, [[0, 0.5, 0, 0.75, 0.6]]),
    conifer: { wood: conifer(7, 13), leaves: empty, far: conifer(4, 7), dot: conifer(2, 5) },
    palm: { wood: palm(8, 26, 6), leaves: empty, far: palm(4, 13, 2), dot: palm(3, 7, 1) },
  };
}

// Everything else -----------------------------------------------------------------------------------

const STEEL = 0x6b7176, DARK = 0x2a2d30;

export function furnitureModels(): Partial<Record<PropKind, THREE.BufferGeometry>> {
  const make = (fn: (m: ModelBuilder) => void) => { const m = new ModelBuilder(); fn(m); return m.build(); };
  return {
    lamp: make((m) => m.post(0.12, 0.11, 0.7, 0, 0, 0, DARK).post(0.075, 0.05, 7, 0, 0.5, 0, STEEL).box(0.07, 0.07, 2.2, 0, 7.5, 1.05, STEEL).box(0.24, 0.1, 0.62, 0, 7.5, 2.2, DARK).box(0.19, 0.03, 0.5, 0, 7.44, 2.2, 0xffc98a, { glow: 1.4 })),
    lampTall: make((m) => m.post(0.16, 0.08, 11.5, 0, 0, 0, STEEL).box(0.09, 0.09, 3.6, 0, 11.5, 1.75, STEEL).box(0.32, 0.12, 0.8, 0, 11.5, 3.6, DARK).box(0.26, 0.03, 0.66, 0, 11.43, 3.6, 0xffc98a, { glow: 1.4 })),
    signal: make((m) => m.post(0.14, 0.1, 6.5, 0, 0, 0, STEEL).box(0.4, 0.6, 0.3, 0, 1.3, 0.1, 0x3a3f44)),
    stop: make((m) => m.post(0.035, 0.035, 2.2, 0, 0, -0.03, STEEL).add(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 8).rotateY(Math.PI / 8).rotateX(Math.PI / 2).translate(0, 2.35, 0), 0xeeeeea).add(new THREE.CylinderGeometry(0.385, 0.385, 0.04, 8).rotateY(Math.PI / 8).rotateX(Math.PI / 2).translate(0, 2.35, 0.004), 0xa8161c)),
    post: make((m) => m.post(0.04, 0.04, 3.15, 0, 0, 0, STEEL)),
    bench: make((m) => { for (let k = 0; k < 3; k++) m.box(1.7, 0.04, 0.12, 0, 0.45, -0.15 + k * 0.15, 0x8a5f3c).box(1.7, 0.1, 0.035, 0, 0.6 + k * 0.13, -0.27, 0x8a5f3c); for (const x of [-0.7, 0.7]) m.box(0.05, 0.45, 0.42, x, 0.22, 0, DARK).box(0.05, 0.5, 0.05, x, 0.7, -0.24, DARK); }),
    hydrant: make((m) => m.post(0.13, 0.12, 0.55, 0, 0, 0, 0xb3261e).add(new THREE.SphereGeometry(0.13, 8, 6).translate(0, 0.57, 0), 0xb3261e).box(0.42, 0.1, 0.1, 0, 0.38, 0, 0xd9b23a)),
    // Tinted shapes: the colour of each one comes with it.
    cactus: make((m) => {
      const c = 0xffffff, d = { tint: 1 };
      m.post(0.24, 0.22, 3.2, 0, 0, 0, c, d, 8).add(new THREE.SphereGeometry(0.22, 8, 5).translate(0, 3.2, 0), c, d);
      for (const [s, y, h] of [[1, 1.3, 1.1], [-1, 1.75, 0.8]] as const) m.add(new THREE.CylinderGeometry(0.13, 0.13, 0.7, 7).rotateZ(Math.PI / 2).translate(s * 0.45, y, 0), c, d).post(0.14, 0.12, h, s * 0.78, y - 0.05, 0, c, d, 7).add(new THREE.SphereGeometry(0.13, 7, 4).translate(s * 0.78, y - 0.05 + h, 0), c, d);
      m.shade((_, y) => 0.7 + 0.12 * y);
    }),
    rock: make((m) => {
      const g = new THREE.IcosahedronGeometry(1, 1), p = g.getAttribute('position');
      for (let k = 0; k < p.count; k++) { const [x, y, z] = [p.getX(k), p.getY(k), p.getZ(k)], q = 0.82 + 0.3 * Math.sin(x * 3.1 + z * 2.3) * Math.cos(y * 2.7 + x); p.setXYZ(k, x * q * 1.15, y * q * 0.72 + 0.32, z * q); }
      g.computeVertexNormals();
      m.add(g, 0xffffff, { tint: 1 }).shade((_, y) => 0.7 + 0.35 * y);
    }),
    bale: make((m) => m.add(new THREE.CylinderGeometry(0.72, 0.72, 1.25, 14).rotateZ(Math.PI / 2).translate(0, 0.72, 0), 0xb99a52).shade((x) => (Math.abs(x) > 0.62 ? 0.78 : 1))),
    bin: make((m) => m.post(0.24, 0.27, 0.85, 0, 0, 0, 0x2f4a3c, undefined, 9).post(0.29, 0.29, 0.07, 0, 0.85, 0, DARK, undefined, 9)),
    mast: make((m) => m.post(0.3, 0.06, 20, 0, 0, 0, 0xb8bcc0).box(0.35, 0.35, 0.35, 0, 20, 0, 0xff2a1a, { glow: 1.45 }).box(1.6, 0.1, 0.1, 0, 12, 0, 0xb8bcc0).box(0.1, 0.1, 1.6, 0, 14, 0, 0xb8bcc0)),
    tank: make((m) => { m.post(3, 3, 6, 0, 3.5, 0, 0xffffff, { tint: 1 }, 14).add(new THREE.ConeGeometry(3.3, 2, 14).translate(0, 10.5, 0), 0x4b4a48); for (const a of [0.8, 2.4, 3.9, 5.5]) m.box(0.3, 3.6, 0.3, Math.cos(a) * 2.3, 1.8, Math.sin(a) * 2.3, DARK); }),
    boat: make((m) => {
      m.add(loft([[-3.4, 1.05, 0.02, 0.95], [-1, 1.25, -0.05, 0.95], [1.6, 1.0, 0, 1.05], [3.4, 0.12, 0.5, 1.2]], 3.5, 14), 0xffffff, { tint: 1, gloss: 0.5 });
      m.box(1.6, 0.06, 4, 0, 0.98, -1, 0xa87f52).add(loft([[-1.6, 0.75, 0.95, 1.9, 0.9], [0.4, 0.75, 0.95, 1.9, 0.9], [1.1, 0.65, 0.95, 1.25]], 6, 12), 0xf0f1ef, { gloss: 0.3 }).box(1.56, 0.34, 1.7, 0, 1.55, -0.6, GLASS, { gloss: 1 }).post(0.04, 0.03, 4.5, 0, 1.8, -0.4, 0xdddddd);
    }),
    crane: make((m) => {
      for (const x of [-2.4, 2.4]) for (const z of [-2.4, 2.4]) m.box(0.4, 9, 0.4, x, 4.5, z, 0xffffff, { tint: 1 });
      m.box(5.4, 0.6, 5.4, 0, 9, 0, 0xffffff, { tint: 1 }).box(2.4, 2.6, 3, 0, 10.6, -1, 0xffffff, { tint: 1 }).box(2.2, 1, 0.1, 0, 10.9, 0.55, GLASS, { gloss: 1 });
      m.add(new THREE.BoxGeometry(0.7, 0.7, 24).rotateX(-0.6).translate(0, 17, 9), 0xffffff, { tint: 1 }).box(0.08, 14, 0.08, 0, 16.5, 18.6, DARK);
    }),
  };
}

/** The arm that carries traffic lights over the road, one metre long. */
export const signalArm = (): THREE.BufferGeometry => new ModelBuilder().box(1, 0.13, 0.13, -0.5, 6.15, 0, STEEL).build();

/** Housing with three lenses. Glow 2, 3 and 4 mark red, amber and green; the renderer lights one of them. */
export function signalHead(): THREE.BufferGeometry {
  const m = new ModelBuilder().box(0.36, 1.08, 0.24, 0, 0, 0, 0x1b1d1f).box(0.52, 1.24, 0.03, 0, 0, -0.1, 0x101112);
  [[0.33, 0xff2a1c, 2], [0, 0xffb01c, 3], [-0.33, 0x2bff8a, 4]].forEach(([y, colour, id]) => {
    m.add(new THREE.CircleGeometry(0.125, 14).translate(0, y!, 0.125), colour!, { glow: id! });
    m.add(new THREE.CylinderGeometry(0.15, 0.15, 0.2, 10, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(0, y!, 0.21), 0x1b1d1f);
  });
  return m.build();
}

/** Only the glowing part of a street lamp, a little enlarged, for lamps too far away to see their poles. */
export function lampDot(kind: 'lamp' | 'lampTall'): THREE.BufferGeometry {
  const m = new ModelBuilder();
  if (kind === 'lamp') m.box(0.34, 0.12, 0.6, 0, 7.42, 2.2, 0xffc98a, { glow: 1.4 }); else m.box(0.45, 0.14, 0.8, 0, 11.4, 3.6, 0xffc98a, { glow: 1.4 });
  return m.build();
}

const FOOT = { sedan: [1.12, 2.55], suv: [1.18, 2.5], van: [1.2, 2.85], truck: [1.45, 4.2] } as const;
export const shadeGeometry = (kind: keyof typeof FOOT): THREE.BufferGeometry =>
  new THREE.PlaneGeometry(FOOT[kind][0] * 2, FOOT[kind][1] * 2).rotateX(-Math.PI / 2).translate(0, 0.03, 0);
/** A dark patch with soft edges. */
export const shadeMaterial = (): THREE.ShaderMaterial => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, toneMapped: false,
  vertexShader: `varying vec2 vQ; varying float vD; void main() { vQ = uv * 2.0 - 1.0; vec4 p = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
    #endif
    p = modelViewMatrix * p; vD = length(p.xyz); gl_Position = projectionMatrix * p; }`,
  fragmentShader: 'varying vec2 vQ; varying float vD; void main() { vec2 e = smoothstep(1.0, 0.55, abs(vQ)); gl_FragColor = vec4(0.0, 0.0, 0.0, 0.62 * e.x * e.y * smoothstep(130.0, 90.0, vD)); }',
});

/** Headlight beams of other cars, painted on the road in front of them. */
export const beamGeometry = (): THREE.BufferGeometry => new THREE.PlaneGeometry(9, 22).rotateX(-Math.PI / 2).translate(0, 0.045, 11);
export const beamMaterial = (): THREE.ShaderMaterial => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, uniforms: { uLight: { value: 0 } },
  vertexShader: `varying vec2 vQ; varying float vD; void main() { vQ = vec2(position.x, position.z); vec4 p = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
    #endif
    p = modelViewMatrix * p; vD = length(p.xyz); gl_Position = projectionMatrix * p; }`,
  fragmentShader: `uniform float uLight; varying vec2 vQ; varying float vD; void main() {
    float t = vQ.y / 22.0, wide = 0.9 + vQ.y * 0.16, side = (abs(vQ.x) - 0.3) / wide;
    float a = exp(-max(side, 0.0) * max(side, 0.0) * 2.2) * smoothstep(0.0, 0.12, t) * pow(max(1.0 - t, 0.0), 1.6) * smoothstep(4.5, 3.4, abs(vQ.x));
    gl_FragColor = vec4(vec3(1.0, 0.92, 0.76) * a * 0.2 * uLight * smoothstep(260.0, 160.0, vD), 1.0); }`,
});
