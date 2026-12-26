/** Shapes for street furniture, trees and other cars. Each model is one mesh, so it can be drawn many times at once. */
import * as THREE from 'three';
import { CLUTTER_KINDS, type PropKind } from '../sim/world/city.ts';
import { props } from './models.ts';
import { loft } from './loft.ts';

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

const GLASS = 0x10161d;

// Everything else -----------------------------------------------------------------------------------

const STEEL = 0x6b7176, DARK = 0x2a2d30;

/** Things modelled by hand (see art/props.py), and a few big ones that are only seen from afar. */
export function furnitureModels(): Partial<Record<PropKind, THREE.BufferGeometry>> {
  const make = (fn: (m: ModelBuilder) => void) => { const m = new ModelBuilder(); fn(m); return m.build(); };
  return {
    ...Object.fromEntries((['lamp', 'lampTall', 'signal', 'stop', 'post', 'bench', 'hydrant', 'bin', 'cactus', 'rock', 'bale', ...CLUTTER_KINDS] as const).flatMap((k) => (props.has(k) ? [[k, props.get(k)!]] : []))),
    // Boards over the parking lane, level with the kerb, with a rail towards the traffic.
    deck: make((m) => {
      for (let z = -0.88; z < 0.95; z += 0.147) m.box(5.8, 0.035, 0.135, 0, 0.125, z, z % 0.3 < 0.1 ? 0x9a7550 : 0x8c6946, { gloss: 0.05 });
      m.box(5.8, 0.1, 1.86, 0, 0.055, 0, 0x3a3029);
      for (const y of [0.42, 0.68, 0.94]) m.box(5.0, 0.07, 0.03, 0, y, 0.9, 0x8c6946, { gloss: 0.05 });
      for (let x = -2.5; x < 2.6; x += 1.0) m.box(0.06, 0.88, 0.06, x, 0.54, 0.93, 0x23262a, { gloss: 0.2 });
    }),
    fence: make((m) => {
      for (let x = -0.93; x < 0.95; x += 0.155) m.box(0.085, 0.82, 0.022, x, 0.47, 0, 0xffffff, { tint: 1 }).add(new THREE.ConeGeometry(0.06, 0.07, 4).rotateY(Math.PI / 4).scale(1, 1, 0.26).translate(x, 0.915, 0), 0xffffff, { tint: 1 });
      for (const y of [0.25, 0.68]) m.box(1.96, 0.07, 0.035, 0, y, -0.026, 0xffffff, { tint: 1 });
      m.box(0.09, 0.92, 0.09, -0.975, 0.46, -0.05, 0xffffff, { tint: 1 });
    }),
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

/** Street lamps a hundred metres away: a pole, an arm and a light. */
export function lampFar(kind: 'lamp' | 'lampTall'): THREE.BufferGeometry {
  const m = new ModelBuilder();
  if (kind === 'lamp') m.post(0.075, 0.05, 7.5, 0, 0, 0, STEEL, undefined, 4).box(0.07, 0.07, 2.2, 0, 7.42, 1.05, STEEL).box(0.24, 0.1, 0.68, 0, 7.45, 2.2, DARK).box(0.19, 0.03, 0.5, 0, 7.4, 2.2, 0xffc98a, { glow: 1.4 });
  else m.post(0.13, 0.07, 11.5, 0, 0, 0, STEEL, undefined, 4).box(0.09, 0.09, 3.6, 0, 11.42, 1.75, STEEL).box(0.32, 0.12, 0.86, 0, 11.44, 3.6, DARK).box(0.26, 0.03, 0.66, 0, 11.38, 3.6, 0xffc98a, { glow: 1.4 });
  return m.build();
}

/** Stand-ins with a few triangles, for shadows and for reflections in the player's car. */
export function simpleFurniture(): Partial<Record<PropKind, THREE.BufferGeometry>> {
  const make = (fn: (m: ModelBuilder) => void) => { const m = new ModelBuilder(); fn(m); return m.build(); };
  return {
    signal: make((m) => m.post(0.12, 0.09, 6.35, 0, 0, 0, STEEL, undefined, 6).box(0.42, 0.62, 0.26, 0, 1.35, -0.24, DARK).box(0.36, 0.38, 0.18, -0.32, 2.75, 0, DARK)),
    stop: make((m) => m.post(0.03, 0.03, 2.62, 0, 0, -0.03, STEEL, undefined, 4).add(new THREE.CircleGeometry(0.42, 8).rotateZ(Math.PI / 8).translate(0, 2.35, 0.01), 0xa8161c)),
    post: make((m) => m.post(0.036, 0.036, 3.15, 0, 0, 0, STEEL, undefined, 4)),
    bench: make((m) => { m.box(1.75, 0.04, 0.44, 0, 0.455, 0.005, 0x8a5f3c).box(1.75, 0.4, 0.03, 0, 0.72, -0.27, 0x8a5f3c); for (const x of [-0.72, 0.72]) m.box(0.05, 0.44, 0.42, x, 0.22, -0.04, DARK); }),
    hydrant: make((m) => m.post(0.14, 0.09, 0.72, 0, 0, 0, 0xa8231b, undefined, 6).box(0.4, 0.1, 0.1, 0, 0.36, 0, 0xb9bdc0)),
    bin: make((m) => m.post(0.23, 0.28, 0.9, 0, 0, 0, 0x27463a, undefined, 7).post(0.29, 0.13, 0.14, 0, 0.9, 0, 0x27463a, undefined, 7)),
    cactus: make((m) => m.post(0.23, 0.2, 3.35, 0, 0, 0, 0x6f8a52, undefined, 6).post(0.14, 0.13, 1.3, 0.72, 1.25, 0, 0x6f8a52, undefined, 5).post(0.14, 0.13, 1, -0.72, 1.7, 0, 0x6f8a52, undefined, 5)),
  };
}
/** Traffic light housing with three lamps. Glow 2, 3 and 4 mark red, amber and green. */
export function simpleSignalHead(): THREE.BufferGeometry {
  const m = new ModelBuilder().box(0.52, 1.24, 0.24, 0, 0, 0, 0x17191b);
  for (const [y, colour, glow] of [[0.33, 0xff2a1c, 2], [0, 0xffb01c, 3], [-0.33, 0x2bff8a, 4]] as const) m.add(new THREE.CircleGeometry(0.125, 8).translate(0, y, 0.125), colour, { glow });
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
