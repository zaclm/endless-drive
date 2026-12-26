import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { SEA } from '../sim/world/country.ts';
import { buildLand, LandBuffer, landShape, LAND_INDEX, LAND_VERTS, type WildBlock } from '../sim/world/land.ts';
import { CHUNK, type RoadMap, type Vec } from '../sim/world/roads.ts';
import { MIRROR_LAYER, WATERSIDE } from './casters.ts';
import { landMaterial } from './cityMaterials.ts';
import { NOT_MIRRORED } from './mirror.ts';

type LandMesh = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
interface Live extends Vec { cx: number; cz: number; blocks: WildBlock[]; mesh: LandMesh | null; /** Part of this piece lies under the sea. */ sea: boolean }

/** How far away hills are drawn, in chunks, and how many points that grid has along one side. */
const FAR = 22, SIDE = FAR * 2 + 1;
/** The ground is solid this close to the car. */
const SOLID = 230;

/** Open land: detailed near the car, one coarse mesh out to the horizon, and solid ground under the wheels. */
export class LandWorld {
  created = 0;
  private map!: RoadMap;
  private origin = { x: 0, z: 0 };
  private live = new Map<string, Live>();
  private spare: LandMesh[] = [];
  private group = new THREE.Group();
  private material: THREE.MeshStandardMaterial;
  private buffer = new LandBuffer();
  private colliders = new Map<string, RAPIER.Collider>();
  private world: RAPIER.World;
  private far: LandMesh;
  private farAt = { cx: NaN, cz: NaN, x: 0, z: 0 };
  private farDue = false;
  /** Height and colour of the coarse points, kept while they are near. */
  private points = new Map<string, Float32Array>();

  constructor(scene: THREE.Scene, world: RAPIER.World) {
    this.world = world;
    this.material = landMaterial();
    this.far = new THREE.Mesh(geometry(SIDE * SIDE, (SIDE - 1) ** 2 * 6), this.material);
    this.far.frustumCulled = false;
    // One invisible triangle at first, so the shader is ready before the first hill comes into view.
    this.far.geometry.setDrawRange(0, 3);
    this.dress(this.far);
    scene.add(this.group);
  }
  private dress(m: LandMesh): void {
    m.matrixAutoUpdate = false;
    m.layers.set(NOT_MIRRORED);
    m.layers.enable(MIRROR_LAYER);
    m.layers.enable(WATERSIDE);
    this.group.add(m);
  }

  reset(map: RoadMap): void {
    this.map = map;
    this.points.clear();
    this.farAt.cx = NaN;
    this.far.geometry.setDrawRange(0, 3);
    (this.far.geometry.getIndex()!.array as Uint16Array).fill(0, 0, 3);
    this.far.geometry.getIndex()!.needsUpdate = true;
    this.clearColliders();
  }

  load(key: string, cx: number, cz: number, at: Vec, blocks: WildBlock[]): void {
    const live: Live = { cx, cz, x: at.x, z: at.z, blocks, mesh: null, sea: false };
    this.live.set(key, live);
    this.farDue = true;
    if (!blocks.length) return;
    const b = this.buffer;
    b.verts = b.indices = 0;
    for (const w of blocks) buildLand(this.map, w, at, b);
    for (let k = 0; k < b.verts * 3 && !live.sea; k += 3) live.sea = b.extra[k]! < -0.2;
    const mesh = (live.mesh = this.spare.pop() ?? this.create());
    fill(mesh.geometry, b, b.verts, b.indices);
    mesh.visible = true;
    this.place(live);
  }
  unload(key: string): void {
    const c = this.live.get(key);
    this.live.delete(key);
    this.farDue = true;
    if (!c?.mesh) return;
    c.mesh.visible = false;
    this.spare.push(c.mesh);
  }
  shift(x: number, z: number): void {
    this.origin.x = x;
    this.origin.z = z;
    for (const c of this.live.values()) this.place(c);
    this.placeFar();
    this.clearColliders();
  }
  private place(c: Live): void {
    c.mesh?.position.set(c.x - this.origin.x, 0, c.z - this.origin.z);
    c.mesh?.updateMatrix();
  }
  private placeFar(): void {
    this.far.position.set(this.farAt.x - this.origin.x, 0, this.farAt.z - this.origin.z);
    this.far.updateMatrix();
  }
  private create(): LandMesh {
    this.created++;
    const mesh = new THREE.Mesh(geometry(LAND_VERTS, LAND_INDEX), this.material);
    mesh.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 40, 0), 330);
    this.dress(mesh);
    return mesh;
  }

  /** Distance to the nearest sea in view, or Infinity. */
  seaAhead(eye: THREE.Vector3, view: THREE.Frustum, reach: number): number {
    let best = Infinity;
    for (const c of this.live.values()) {
      if (!c.sea) continue;
      this.ball.center.set(c.x - this.origin.x, SEA, c.z - this.origin.z);
      const far = Math.hypot(this.ball.center.x - eye.x, this.ball.center.z - eye.z) - this.ball.radius;
      if (far < Math.min(reach, best) && view.intersectsSphere(this.ball)) best = far;
    }
    return best;
  }
  private ball = new THREE.Sphere(new THREE.Vector3(), CHUNK * 0.75);

  // The horizon -------------------------------------------------------------------------

  /** Rebuilds the coarse land if chunks came or went. Says if it did any work. */
  update(x: number, z: number): boolean {
    const { country } = this.map;
    if (!country || !this.farDue) return false;
    this.farDue = false;
    const plan = this.map.unwarp(x, z), cx = Math.floor(plan.u / CHUNK), cz = Math.floor(plan.v / CHUNK);
    const { pos, normal, colour, extra, index } = FAR_BUFFER, at = this.map.warp(cx * CHUNK, cz * CHUNK);
    const grid: Float32Array[] = [];
    for (let b = 0; b < SIDE; b++) for (let a = 0; a < SIDE; a++) grid.push(this.point(cx + a - FAR, cz + b - FAR));
    let hills = false;
    grid.forEach((p, n) => {
      const a = n % SIDE, b = (n - a) / SIDE, l = grid[n - (a ? 1 : 0)]!, r = grid[n + (a < SIDE - 1 ? 1 : 0)]!, d = grid[n - (b ? SIDE : 0)]!, u = grid[n + (b < SIDE - 1 ? SIDE : 0)]!;
      const nx = (l[1]! - r[1]!) / (CHUNK * 2), nz = (d[1]! - u[1]!) / (CHUNK * 2), len = Math.hypot(nx, 1, nz), wet = p[1]! < SEA;
      // A little lower than the detailed land, which it may overlap.
      pos[n * 3] = p[0]! - at.x; pos[n * 3 + 1] = Math.max(p[1]!, SEA) - (wet ? 0.3 : 1.5); pos[n * 3 + 2] = p[2]! - at.z;
      normal[n * 3] = wet ? 0 : nx / len; normal[n * 3 + 1] = wet ? 1 : 1 / len; normal[n * 3 + 2] = wet ? 0 : nz / len;
      for (let q = 0; q < 3; q++) colour[n * 3 + q] = p[3 + q]!;
      extra[n * 3] = p[1]! - SEA; extra[n * 3 + 1] = 0; extra[n * 3 + 2] = 0;
      if (p[6]! > 0) hills = true;
    });
    let count = 0;
    if (hills) for (let b = 0; b < SIDE - 1; b++) for (let a = 0; a < SIDE - 1; a++) {
      const n = b * SIDE + a;
      if (this.live.has(`${cx + a - FAR},${cz + b - FAR}`)) continue;
      // Flat city ground is drawn by others.
      if (!grid[n]![6] && !grid[n + 1]![6] && !grid[n + SIDE]![6] && !grid[n + SIDE + 1]![6]) continue;
      index[count++] = n; index[count++] = n + SIDE; index[count++] = n + 1;
      index[count++] = n + 1; index[count++] = n + SIDE; index[count++] = n + SIDE + 1;
    }
    this.farAt = { cx, cz, x: at.x, z: at.z };
    if (!count) { index.fill(0, 0, 3); count = 3; }
    fill(this.far.geometry, FAR_BUFFER, SIDE * SIDE, count);
    this.placeFar();
    if (this.points.size > SIDE * SIDE * 3) for (const key of this.points.keys()) { const [a, b] = key.split(',').map(Number) as [number, number]; if (Math.abs(a - cx) > FAR + 3 || Math.abs(b - cz) > FAR + 3) this.points.delete(key); }
    return true;
  }
  /** x, height, z, red, green, blue and openness at a corner of the chunk grid. */
  private point(a: number, b: number): Float32Array {
    const key = `${a},${b}`, known = this.points.get(key);
    if (known) return known;
    const { map } = this, c = map.country!, u = a * CHUNK, v = b * CHUNK, p = map.warp(u, v), near = c.nearest(u, v), h = c.heightNear(u, v, near), w = c.mix(near.stretch, near.s), open = c.wild(u, v, near.stretch.town);
    const made = new Float32Array([p.x, h, p.z, 0, 0, 0, open]);
    for (let q = 0; q < 3; q++) for (let m = 0; m < 5; m++) made[3 + q]! += (open * w[m]! + (1 - open) * (m === 0 ? 1 : 0)) * DISTANT[m]![q]!;
    this.points.set(key, made);
    return made;
  }

  // Solid ground --------------------------------------------------------------------------

  /** Gives the land near the car a body, nearest first, `budget` blocks at a time. Says if the car stands on open land that is ready. */
  solidify(x: number, z: number, budget: number): boolean {
    let under = false;
    const wanted = new Set<string>(), todo: { id: string; w: WildBlock; d: number }[] = [];
    const plan = this.map.country ? this.map.unwarp(x, z) : null;
    if (plan) for (const [key, c] of this.live) {
      if (!c.blocks.length || Math.hypot(c.x - x, c.z - z) > SOLID + 160) continue;
      c.blocks.forEach((w, k) => {
        const d = Math.hypot(Math.max(0, w.u0 - plan.u, plan.u - w.u1), Math.max(0, w.v0 - plan.v, plan.v - w.v1)), id = `${key}/${k}`;
        if (d > SOLID) return;
        wanted.add(id);
        if (!this.colliders.has(id)) todo.push({ id, w, d }); else if (d === 0) under = true;
      });
    }
    todo.sort((a, b) => a.d - b.d);
    for (const { id, w } of todo.slice(0, budget)) {
      const s = landShape(this.map, w, this.origin);
      this.colliders.set(id, this.world.createCollider(RAPIER.ColliderDesc.trimesh(s.vertices, s.indices).setFriction(1)));
    }
    for (const [id, col] of this.colliders) if (!wanted.has(id)) { this.world.removeCollider(col, false); this.colliders.delete(id); }
    return under;
  }
  private clearColliders(): void {
    for (const c of this.colliders.values()) this.world.removeCollider(c, false);
    this.colliders.clear();
  }
}
/** Average colours of each kind of land with what grows on it, seen from far away. */
const DISTANT = [[0.12, 0.15, 0.045], [0.035, 0.06, 0.022], [0.085, 0.105, 0.04], [0.4, 0.23, 0.12], [0.1, 0.12, 0.05]] as const;

const FAR_BUFFER = { pos: new Float32Array(SIDE * SIDE * 3), normal: new Float32Array(SIDE * SIDE * 3), colour: new Float32Array(SIDE * SIDE * 3), extra: new Float32Array(SIDE * SIDE * 3), index: new Uint16Array((SIDE - 1) ** 2 * 6) };
const FIELDS = [['position', 'pos'], ['normal', 'normal'], ['color', 'colour'], ['aExtra', 'extra']] as const;

function geometry(verts: number, indices: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const [name] of FIELDS) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(verts * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(indices), 1).setUsage(THREE.DynamicDrawUsage));
  return g;
}
function fill(g: THREE.BufferGeometry, from: Pick<LandBuffer, 'pos' | 'normal' | 'colour' | 'extra' | 'index'>, verts: number, indices: number): void {
  for (const [name, key] of FIELDS) {
    const attr = g.getAttribute(name) as THREE.BufferAttribute;
    attr.array.set(from[key].subarray(0, verts * 3));
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, verts * 3);
    attr.needsUpdate = true;
  }
  const index = g.getIndex()!;
  index.array.set(from.index.subarray(0, indices));
  index.clearUpdateRanges();
  index.addUpdateRange(0, indices);
  index.needsUpdate = true;
  g.setDrawRange(0, indices);
}
