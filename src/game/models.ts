import * as THREE from 'three';
import { airUniforms } from './air.ts';

/** What art/autos.py and art/pack.py write in front of the numbers. */
interface PartInfo { name: string; points: number; indices: number; wide: boolean; place: number; turn: number; /** Place in the book of pictures, and the page. */ uv?: number; page?: number; index: number; middle: [number, number, number]; half: number; groups: [material: string, start: number, count: number][] }
export interface Part { geometry: THREE.BufferGeometry; groups: PartInfo['groups'] }
export interface Model { name: string; parts: Map<string, Part>; info: Record<string, number> }

/** Materials of the cars and of their cabins, in the order used by art/cars.py and art/cabins.py. */
export const CAR_STUFF = ['paint', 'gap', 'trim', 'gloss', 'chrome', 'glass', 'lens', 'head', 'red', 'tail', 'left', 'right', 'rubber', 'rim', 'steel', 'caliper', 'plate', 'mirror', 'liner', 'cloth', 'reverse', 'amber', 'pocket', 'mesh', 'skin', 'sign'] as const;
/** Points without a picture have this page. */
const NO_PAGE = 255;
/** Materials of the cabins, in the order of art/fit.py. */
export const CABIN_STUFF = ['dash', 'soft', 'lining', 'accent', 'gloss', 'black', 'chrome', 'carpet', 'cloth', 'thread', 'mirror', 'metal', 'red', 'belt', 'skin', 'carbon', 'wood', 'paint', 'perf', 'glow', 'print', 'second'] as const;
/** Where things are in the cabin of one car, as art/cockpits.py built it. Metres in car coordinates. */
export interface CabinLayout {
  eye: [number, number, number]; hub: [number, number, number]; /** How far the steering wheel leans, and the panel with the dials. */ lean: number; tilt: number;
  /** Rev counter and speedometer: middle and radius. */
  dials: [x: number, y: number, z: number, r: number][];
  middle: [x: number, y: number, z: number, w: number, h: number];
  radio: [x: number, y: number, z: number, w: number, h: number, tilt: number];
  /** The windscreen: its lower and its upper corner on the left. */
  screen: [low: [number, number, number], top: [number, number, number]];
  /** How the screens are drawn: glass panels, or dials and radio of their time. */
  look: 'new' | 'sport' | 'old';
}
export const layoutOf = (name: string): CabinLayout => model(`${name}.cabin`).info as unknown as CabinLayout;

const models = new Map<string, Model>();
export const model = (name: string): Model => { const m = models.get(name); if (!m) throw new Error(`Model ${name} is not loaded`); return m; };

export const DRIVEN = ['sedan', 'sport', 'taxi', 'offroad'] as const;
export const FLEET = ['sedan', 'hatch', 'saloon', 'limo', 'wagon', 'coupe', 'taxi', 'suv', 'pickup', 'offroad', 'van', 'truck'] as const;
export type FleetName = (typeof FLEET)[number];
/** Which size of car in the rules a model stands for. */
export const SIZE_OF: Record<FleetName, 'sedan' | 'suv' | 'van' | 'truck'> = { sedan: 'sedan', hatch: 'sedan', saloon: 'sedan', limo: 'sedan', wagon: 'sedan', coupe: 'sedan', taxi: 'sedan', suv: 'suv', pickup: 'suv', offroad: 'suv', van: 'van', truck: 'truck' };
/** Far down the road similar cars share one shape, which saves drawing calls. */
export const FAR_LIKE: Partial<Record<FleetName, FleetName>> = { hatch: 'sedan', limo: 'saloon', wagon: 'saloon', coupe: 'saloon', offroad: 'suv' };

export async function loadModels(progress: (share: number) => void): Promise<void> {
  const names = [...new Set<string>([...DRIVEN, ...FLEET, ...DRIVEN.map((n) => `${n}.cabin`)])];
  let done = 0;
  await Promise.all(names.map(async (name) => {
    const answer = await fetch(`./cars/${name}.bin`);
    if (!answer.ok) throw new Error(`Model ${name} is missing`);
    models.set(name, unpack(await answer.arrayBuffer()));
    progress(++done / names.length);
  }));
}

/** Place, direction, openness to the sky, material and page (aBake) and place in the picture (aBook) of every point. */
export function unpack(file: ArrayBuffer): Model {
  const length = new DataView(file).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, length))) as { name: string; parts: PartInfo[]; info: Record<string, number> }, at = 4 + length;
  const parts = new Map<string, Part>();
  for (const p of head.parts) {
    const place = new Int16Array(file, at + p.place, p.points * 4), turn = new Int8Array(file, at + p.turn, p.points * 4);
    const pos = new Float32Array(p.points * 3), normal = new Int8Array(p.points * 4), bake = new Uint8Array(p.points * 4), k = p.half / 32767, page = p.page === undefined ? null : new Uint8Array(file, at + p.page, p.points);
    for (let n = 0; n < p.points; n++) {
      for (let a = 0; a < 3; a++) { pos[n * 3 + a] = place[n * 4 + a]! * k + p.middle[a]!; normal[n * 4 + a] = turn[n * 4 + a]!; }
      bake[n * 4] = (place[n * 4 + 3]! / 32767) * 255;
      bake[n * 4 + 1] = turn[n * 4 + 3]!;
      bake[n * 4 + 2] = page ? page[n]! : NO_PAGE;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
    // Openness 0..255, the number of the material and the page, all as they are.
    g.setAttribute('aBake', new THREE.BufferAttribute(bake, 4));
    g.setAttribute('aBook', new THREE.BufferAttribute(p.uv === undefined ? new Int16Array(p.points * 2) : new Int16Array(file, at + p.uv, p.points * 2), 2, true));
    g.setIndex(new THREE.BufferAttribute(p.wide ? new Uint32Array(file, at + p.index, p.indices) : new Uint16Array(file, at + p.index, p.indices), 1));
    parts.set(p.name, { geometry: g, groups: p.groups });
  }
  return { name: head.name, parts, info: head.info };
}

/** The same points with only some of the materials. */
export function pick(part: Part, want: (material: string) => boolean): THREE.BufferGeometry {
  const from = part.geometry.getIndex()!.array, runs = part.groups.filter(([m]) => want(m)), n = runs.reduce((a, [, , c]) => a + c, 0), index = from instanceof Uint32Array ? new Uint32Array(n) : new Uint16Array(n);
  let at = 0;
  for (const [, start, count] of runs) { index.set(from.subarray(start, start + count) as Uint16Array, at); at += count; }
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(part.geometry.attributes)) g.setAttribute(name, a);
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

/** Body and four wheels in one shape for the traffic. aHub: height and place of the wheel a point belongs to, so the shader can turn it; radius 0 for the body. */
export function wholeCar(name: string, lod: 1 | 2 | 3): THREE.BufferGeometry {
  const m = model(name), body = m.parts.get(`body${lod}`)!.geometry, wheel = m.parts.get(`wheel${lod}`)!.geometry, { base, track, radius } = m.info as { base: number; track: number; radius: number };
  const axles = [base, -base], spots = axles.flatMap((z) => [[track, z], [-track, z]] as [number, number][]);
  const bn = body.getAttribute('position').count, wn = wheel.getAttribute('position').count, bi = body.getIndex()!.array, wi = wheel.getIndex()!.array, total = bn + wn * 4;
  const pos = new Float32Array(total * 3), normal = new Int8Array(total * 4), bake = new Uint8Array(total * 4), book = new Int16Array(total * 2), hub = new Float32Array(total * 3), index = new (total > 65535 ? Uint32Array : Uint16Array)(bi.length + wi.length * 4);
  pos.set(body.getAttribute('position').array); normal.set(body.getAttribute('normal').array); bake.set(body.getAttribute('aBake').array); book.set(body.getAttribute('aBook').array); index.set(bi);
  const p = wheel.getAttribute('position').array, q = wheel.getAttribute('normal').array, b = wheel.getAttribute('aBake').array, u = wheel.getAttribute('aBook').array;
  spots.forEach(([x, z], w) => {
    const o = bn + w * wn, side = x > 0 ? 1 : -1;
    for (let n = 0; n < wn; n++) {
      pos[(o + n) * 3] = p[n * 3]! * side + x; pos[(o + n) * 3 + 1] = p[n * 3 + 1]! + radius; pos[(o + n) * 3 + 2] = p[n * 3 + 2]! + z;
      normal[(o + n) * 4] = q[n * 4]! * side; normal[(o + n) * 4 + 1] = q[n * 4 + 1]!; normal[(o + n) * 4 + 2] = q[n * 4 + 2]!;
      for (let a = 0; a < 3; a++) bake[(o + n) * 4 + a] = b[n * 4 + a]!;
      book[(o + n) * 2] = u[n * 2]!; book[(o + n) * 2 + 1] = u[n * 2 + 1]!;
      hub[(o + n) * 3] = radius; hub[(o + n) * 3 + 1] = z; hub[(o + n) * 3 + 2] = 1;
    }
    for (let n = 0; n < wi.length; n += 3) { const at = bi.length + w * wi.length + n; index[at] = wi[n]! + o; index[at + 1] = wi[n + (side > 0 ? 1 : 2)]! + o; index[at + 2] = wi[n + (side > 0 ? 2 : 1)]! + o; }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true)); g.setAttribute('aBake', new THREE.BufferAttribute(bake, 4)); g.setAttribute('aBook', new THREE.BufferAttribute(book, 2, true)); g.setAttribute('aHub', new THREE.BufferAttribute(hub, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

/** Trees by name and distance, for example tree0l: the leaves of a broad tree seen from close by. Made by art/trees.py. */
export const trees = new Map<string, THREE.BufferGeometry>();
export let treeSheet: THREE.Texture;
/** Which way each leaf on the sheet looks (red, green) and how bright it is among its neighbours (blue). */
export let leafSlopes: THREE.Texture;
export async function loadTrees(): Promise<void> {
  const open = (url: string) => fetch(url).then((r) => r.blob()).then((b) => createImageBitmap(b, { imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
  const [shapes, picture, ways] = await Promise.all([fetch('./trees/trees.bin').then((r) => r.arrayBuffer()), open('./tex/trees.webp'), open('./tex/trees.n.webp')]);
  const length = new DataView(shapes).getUint32(0, true), list = JSON.parse(new TextDecoder().decode(new Uint8Array(shapes, 4, length))) as { name: string; points: number; indices: number; at: number }[];
  for (const p of list) {
    const g = new THREE.BufferGeometry(), n = p.points;
    let at = 4 + length + p.at;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(shapes, at, n * 3), 3)); at += n * 12;
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(shapes, at, n * 4), 4, true)); at += n * 4;
    g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(shapes, at, n * 2), 2, true)); at += n * 4;
    g.setAttribute('aOpen', new THREE.BufferAttribute(new Uint8Array(shapes, at, n), 1, true)); at += Math.ceil(n / 4) * 4;
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(shapes, at, p.indices), 1));
    trees.set(p.name, g);
  }
  treeSheet = new THREE.Texture(picture);
  treeSheet.flipY = false;
  treeSheet.colorSpace = THREE.SRGBColorSpace;
  treeSheet.anisotropy = 4;
  treeSheet.needsUpdate = true;
  leafSlopes = new THREE.Texture(ways);
  leafSlopes.flipY = false;
  leafSlopes.needsUpdate = true;
  airUniforms.uLeafN.value = leafSlopes;
}

const KINDS = { float32: Float32Array, int8: Int8Array, uint8: Uint8Array, uint16: Uint16Array, int16: Int16Array } as const;
/** Several shapes from one file; see bundle() in art/pack.py. */
export async function loadBundle(url: string): Promise<Map<string, THREE.BufferGeometry>> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url} is missing`);
  const file = await answer.arrayBuffer(), length = new DataView(file).getUint32(0, true), at = 4 + length, out = new Map<string, THREE.BufferGeometry>();
  const list = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, length))) as { name: string; points: number; indices: number; index: number; wide: boolean; attrs: { name: string; type: keyof typeof KINDS; size: number; stretch: boolean; at: number }[] }[];
  for (const p of list) {
    const g = new THREE.BufferGeometry();
    for (const a of p.attrs) g.setAttribute(a.name, new THREE.BufferAttribute(new KINDS[a.type](file, at + a.at, p.points * a.size), a.size, a.stretch));
    g.setIndex(new THREE.BufferAttribute(p.wide ? new Uint32Array(file, at + p.index, p.indices) : new Uint16Array(file, at + p.index, p.indices), 1));
    out.set(p.name, g);
  }
  return out;
}
/** Walkers a to d, near (0) and far (1). */
export let people = new Map<string, THREE.BufferGeometry>();
export async function loadPeople(): Promise<void> {
  const sheet = async (name: string, into: 'uFace' | 'uFaceN' | 'uHair', anisotropy: number) => {
    const t = new THREE.Texture(await fetch(`./tex/${name}.webp`).then((r) => r.blob()).then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })));
    Object.assign(t, { flipY: false, anisotropy, needsUpdate: true });
    airUniforms[into].value = t;
  };
  [people] = await Promise.all([loadBundle('./people/people.bin'), sheet('face', 'uFace', 4), sheet('face.n', 'uFaceN', 4), sheet('hair', 'uHair', 8)]);
}

/** Street furniture and small things of the open country. */
export let props = new Map<string, THREE.BufferGeometry>();
export async function loadProps(): Promise<void> { props = await loadBundle('./props/props.bin'); }
