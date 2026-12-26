import * as THREE from 'three';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import { buildRoadMesh, MAX_INDEX, MAX_VERTS, MeshBuffer } from '../sim/world/roadMesh.ts';
import { CHUNK, RoadMap, type ChunkRoads } from '../sim/world/roads.ts';
import { roadMaterial } from './cityMaterials.ts';
import type { CityWorld } from './cityWorld.ts';
import { asFloor, fit, floorOrder, lastFirst } from './floors.ts';

export interface LiveChunk { roads: ChunkRoads; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]> }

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
  /** Roads over hills hide what is behind them, so they need depth: first the tarmac, then the paint just above it. */
  private raised: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  private countryOn = false;
  private group = new THREE.Group();
  /** Told about every chunk that comes and goes, so buildings stay in step with the roads. */
  city: CityWorld | null = null;
  private at = '';
  private radius = 900;

  constructor(scene: THREE.Scene, settings: SettingsRegistry, seed: number) {
    this.map = new RoadMap(seed);
    const tarmac = (lift: number) => roadMaterial({ polygonOffset: lift > 0, polygonOffsetFactor: -lift, polygonOffsetUnits: -lift * 4 });
    this.material = tarmac(0);
    this.raised = [tarmac(1), tarmac(2)];
    scene.add(this.group);
    settings.bind('graphics.drawDistance', (v) => { this.radius = v as number; this.at = ''; });
  }

  /** Switches to another city and builds everything around a point at once. */
  reset(seed: number, x: number, z: number, country = this.countryOn): void {
    this.countryOn = country;
    this.map = new RoadMap(seed, country);
    for (const key of [...this.live.keys()]) this.unload(key);
    this.city?.reset(this.map);
    this.at = '';
    this.update(x, z, Infinity);
  }

  /** Call often with the car's world position. Builds at most `budget` chunks per call, nearest first, and says if it built any. */
  update(x: number, z: number, budget = 1): boolean {
    let built = false;
    const plan = this.map.unwarp(x, z);
    const cx = Math.floor(plan.u / CHUNK), cz = Math.floor(plan.v / CHUNK);
    const at = `${cx},${cz}`;
    if (at !== this.at) {
      this.at = at;
      this.replan(cx, cz);
    }
    while (budget-- > 0) {
      const next = this.queue.pop();
      if (!next) break;
      // While driving this takes two steps: first work out what stands there, then put it up.
      if (budget < 1 && this.city?.prepare(next.cx, next.cz)) { this.queue.push(next); return true; }
      this.load(next.cx, next.cz);
      built = true;
    }
    return built;
  }

  /** Moves the drawing origin. Chunks are placed from full-precision world positions, so nothing drifts. */
  shift(x: number, z: number): void {
    this.origin.x = x;
    this.origin.z = z;
    for (const c of this.live.values()) this.place(c);
    this.city?.shift(x, z);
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
    const c = this.map.country, hilly = c !== null && !c.flat(cx * CHUNK, (cx + 1) * CHUNK, cz * CHUNK, (cz + 1) * CHUNK);
    if (hilly) index.array.set(b.index.subarray(0, b.indices)); else lastFirst(b.index, b.indices, index.array);
    index.clearUpdateRanges();
    index.addUpdateRange(0, b.indices);
    index.needsUpdate = true;
    g.setDrawRange(0, b.indices);
    fit(g, b.pos, b.verts);
    mesh.visible = b.indices > 0;
    g.clearGroups();
    if (hilly) { g.addGroup(0, b.paint, 0); g.addGroup(b.paint, b.indices - b.paint, 1); }
    mesh.material = hilly ? this.raised : this.material;
    mesh.renderOrder = hilly ? 60 : floorOrder(1);
    const chunk = { roads, mesh };
    this.live.set(`${cx},${cz}`, chunk);
    this.place(chunk);
    this.city?.load(`${cx},${cz}`, cx, cz, roads.origin);
  }

  private unload(key: string): void {
    const c = this.live.get(key)!;
    c.mesh.visible = false;
    this.spare.push(c.mesh);
    this.live.delete(key);
    this.city?.unload(key);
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
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 260);
    const mesh: LiveChunk['mesh'] = new THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>(g, this.material);
    mesh.matrixAutoUpdate = false;
    asFloor(mesh as THREE.Mesh, 1);
    this.group.add(mesh);
    return mesh;
  }
  private static up = new THREE.BufferAttribute(new Int8Array(MAX_VERTS * 4).map((_, i) => (i % 4 === 1 ? 127 : 0)), 4, true);
}
