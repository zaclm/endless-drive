import * as THREE from 'three';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import { mulberry32 } from '../sim/core/rng.ts';
import { buildRoadMesh, MAX_INDEX, MAX_VERTS, MeshBuffer } from '../sim/world/roadMesh.ts';
import { CHUNK, RoadMap, type ChunkRoads } from '../sim/world/roads.ts';
import { asFloor } from './scene.ts';

export interface LiveChunk { roads: ChunkRoads; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material> }

/** Keeps the chunks near the car loaded. Meshes that fall behind are refilled and used again ahead. */
export class RoadWorld {
  map: RoadMap;
  readonly live = new Map<string, LiveChunk>();
  /** World position of the drawing origin. World = origin + scene position. */
  readonly origin = { x: 0, z: 0 };
  created = 0;
  private spare: LiveChunk['mesh'][] = [];
  private queue: { cx: number; cz: number; d: number }[] = [];
  private buffer = new MeshBuffer();
  private material: THREE.MeshStandardMaterial;
  private group = new THREE.Group();
  private at = '';
  private radius = 900;

  constructor(scene: THREE.Scene, settings: SettingsRegistry, seed: number, anisotropy: number) {
    this.map = new RoadMap(seed);
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, map: tarmacTexture(anisotropy), roughness: 0.93 });
    scene.add(this.group);
    settings.bind('graphics.drawDistance', (v) => { this.radius = v as number; this.at = ''; });
  }

  /** Switches to another city and builds everything around a point at once. */
  reset(seed: number, x: number, z: number): void {
    this.map = new RoadMap(seed);
    for (const key of [...this.live.keys()]) this.unload(key);
    this.at = '';
    this.update(x, z, Infinity);
  }

  /** Call often with the car's world position. Builds at most `budget` chunks per call, nearest first. */
  update(x: number, z: number, budget = 1): void {
    const plan = this.map.unwarp(x, z);
    const cx = Math.floor(plan.u / CHUNK), cz = Math.floor(plan.v / CHUNK);
    const at = `${cx},${cz}`;
    if (at !== this.at) {
      this.at = at;
      this.replan(cx, cz);
    }
    while (budget-- > 0) {
      const next = this.queue.pop();
      if (!next) return;
      this.load(next.cx, next.cz);
    }
  }

  /** Moves the drawing origin. Chunks are placed from full-precision world positions, so nothing drifts. */
  shift(x: number, z: number): void {
    this.origin.x = x;
    this.origin.z = z;
    for (const c of this.live.values()) this.place(c);
  }

  get waiting(): number { return this.queue.length; }

  private replan(cx: number, cz: number): void {
    // The warp stretches chunks a little, so load slightly more than the visible radius.
    const load = this.radius * 1.12 + CHUNK * 0.7, keep = load + CHUNK * 1.2;
    for (const [key, c] of this.live) {
      if (Math.hypot(c.roads.cx - cx, c.roads.cz - cz) * CHUNK > keep) this.unload(key);
    }
    this.queue.length = 0;
    const n = Math.ceil(load / CHUNK);
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
      const d = Math.hypot(a, b) * CHUNK;
      if (d <= load && !this.live.has(`${cx + a},${cz + b}`)) this.queue.push({ cx: cx + a, cz: cz + b, d });
    }
    this.queue.sort((p, q) => q.d - p.d);
  }

  private load(cx: number, cz: number): void {
    const roads = this.map.chunk(cx, cz);
    const b = this.buffer;
    buildRoadMesh(this.map, roads, b);
    const mesh = this.spare.pop() ?? this.create();
    const g = mesh.geometry;
    const put = (name: string, from: Float32Array | Uint8Array, size: number) => {
      const attr = g.getAttribute(name) as THREE.BufferAttribute;
      const used = b.verts * size;
      attr.array.set(from.subarray(0, used));
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, used);
      attr.needsUpdate = true;
    };
    put('position', b.pos, 3);
    put('uv', b.uv, 2);
    put('color', b.colour, 4);
    const index = g.getIndex()!;
    index.array.set(b.index.subarray(0, b.indices));
    index.clearUpdateRanges();
    index.addUpdateRange(0, b.indices);
    index.needsUpdate = true;
    g.setDrawRange(0, b.indices);
    mesh.visible = b.indices > 0;
    const chunk = { roads, mesh };
    this.live.set(`${cx},${cz}`, chunk);
    this.place(chunk);
  }

  private unload(key: string): void {
    const c = this.live.get(key)!;
    c.mesh.visible = false;
    this.spare.push(c.mesh);
    this.live.delete(key);
  }

  private place(c: LiveChunk): void {
    c.mesh.position.set(c.roads.origin.x - this.origin.x, 0, c.roads.origin.z - this.origin.z);
    c.mesh.updateMatrix();
  }

  private create(): LiveChunk['mesh'] {
    this.created++;
    const g = new THREE.BufferGeometry();
    const attr = (array: Float32Array | Uint8Array, size: number, normalized = false) =>
      new THREE.BufferAttribute(array, size, normalized).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', attr(new Float32Array(MAX_VERTS * 3), 3));
    g.setAttribute('uv', attr(new Float32Array(MAX_VERTS * 2), 2));
    g.setAttribute('color', attr(new Uint8Array(MAX_VERTS * 4), 4, true));
    // Every road faces straight up, so all chunks share one set of normals.
    g.setAttribute('normal', RoadWorld.up);
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(MAX_INDEX), 1).setUsage(THREE.DynamicDrawUsage));
    // Roomy fixed bounds: a chunk is 200 m plus a little bending.
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 230);
    const mesh = new THREE.Mesh(g, this.material);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    asFloor(mesh, 1);
    this.group.add(mesh);
    return mesh;
  }
  private static up = new THREE.BufferAttribute(new Int8Array(MAX_VERTS * 4).map((_, i) => (i % 4 === 1 ? 127 : 0)), 4, true);
}

/** Fine grain so speed can be felt on the road surface. Seeded, so it always looks the same. */
export function grainTexture(size: number, low: number, spread: number, blotches: number, anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  const rand = mulberry32(size + low);
  const image = c.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = low + rand() * spread;
    image.data.set([v, v, v, 255], i * 4);
  }
  c.putImageData(image, 0, 0);
  for (let i = 0; i < blotches; i++) {
    const r = size * (0.03 + rand() * 0.09), x = rand() * size, y = rand() * size;
    // Drawn nine times so blotches wrap round the edges and the tile has no seam.
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      g.addColorStop(0, i % 2 ? 'rgb(0 0 0 / 0.1)' : 'rgb(255 255 255 / 0.1)');
      g.addColorStop(1, 'rgb(128 128 128 / 0)');
      c.fillStyle = g;
      c.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const tarmacTexture = (anisotropy: number) => grainTexture(256, 196, 58, 14, anisotropy);
