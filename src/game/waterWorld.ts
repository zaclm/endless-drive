import * as THREE from 'three';
import type { Pool } from '../sim/world/city.ts';
import { buildPools, POOL_INDEX, POOL_VERTS, PoolBuffer } from '../sim/world/poolMesh.ts';
import type { Vec } from '../sim/world/roads.ts';
import { WATERSIDE } from './casters.ts';
import { poolMaterial } from './cityMaterials.ts';
import { NOT_MIRRORED } from './mirror.ts';

interface Basin { opening: THREE.Mesh; inside: THREE.Mesh }
interface Live extends Vec { basin: Basin; pools: readonly Pool[]; spots: { x: number; z: number; r: number; level: number }[] }

/** Pieces of the map with water in them that can be around at once. More are made if that is ever not enough. */
const ROOM = 48;

/** Basins and ponds sunk into the ground. */
export class WaterWorld {
  created = 0;
  private live = new Map<string, Live>();
  private spare: Basin[] = [];
  private group = new THREE.Group();
  private origin = { x: 0, z: 0 };
  private buffer = new PoolBuffer();
  private material = poolMaterial();
  /**
   * An opening is drawn first and leaves no colour, only a mark on its pixels. The water goes
   * where the mark is; the ground, which comes later, stays away from it. So the ground needs no hole.
   */
  private cut = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp });

  constructor(scene: THREE.Scene) {
    Object.assign(this.material, { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc });
    scene.add(this.group);
    // All pieces from the start, so neither they nor their shader have to be made while driving.
    for (let k = 0; k < ROOM; k++) this.spare.push(this.create());
  }

  load(key: string, at: Vec, pools: readonly Pool[]): void {
    if (!pools.length) return;
    const b = this.buffer, basin = this.spare.pop() ?? this.create(), g = basin.inside.geometry;
    buildPools(pools, at, b);
    for (const [name, from, size] of [['position', b.pos, 3], ['normal', b.normal, 3], ['aPool', b.data, 4]] as const) {
      const a = g.getAttribute(name) as THREE.BufferAttribute;
      a.array.set(from.subarray(0, b.verts * size));
      a.clearUpdateRanges();
      a.addUpdateRange(0, b.verts * size);
      a.needsUpdate = true;
    }
    const index = g.getIndex()!;
    index.array.set(b.index.subarray(0, b.indices));
    index.clearUpdateRanges();
    index.addUpdateRange(0, b.indices);
    index.needsUpdate = true;
    basin.opening.geometry.setDrawRange(0, b.openings);
    g.setDrawRange(b.openings, b.indices - b.openings);
    basin.opening.visible = basin.inside.visible = true;
    const spots = pools.map((p) => {
      const x = p.points.reduce((s, q) => s + q.x, 0) / p.points.length, z = p.points.reduce((s, q) => s + q.z, 0) / p.points.length;
      return { x, z, r: Math.max(...p.points.map((q) => Math.hypot(q.x - x, q.z - z))), level: p.level };
    });
    // As tight as the water itself, so what is behind the camera is left out.
    const [x0, x1, z0, z1] = [Math.min(...spots.map((s) => s.x - s.r)), Math.max(...spots.map((s) => s.x + s.r)), Math.min(...spots.map((s) => s.z - s.r)), Math.max(...spots.map((s) => s.z + s.r))];
    g.boundingSphere!.center.set((x0 + x1) / 2 - at.x, -3, (z0 + z1) / 2 - at.z);
    g.boundingSphere!.radius = Math.hypot(x1 - x0, z1 - z0) / 2 + 5;
    const live = { x: at.x, z: at.z, basin, pools, spots };
    this.live.set(key, live);
    this.place(live);
  }
  unload(key: string): void {
    const c = this.live.get(key);
    if (!c) return;
    c.basin.opening.visible = c.basin.inside.visible = false;
    this.spare.push(c.basin);
    this.live.delete(key);
  }
  shift(x: number, z: number): void {
    this.origin.x = x;
    this.origin.z = z;
    for (const c of this.live.values()) this.place(c);
  }
  private place(c: Live): void {
    for (const m of [c.basin.opening, c.basin.inside]) { m.position.set(c.x - this.origin.x, 0, c.z - this.origin.z); m.updateMatrix(); }
  }

  /** Every pool that might reach a place in the world. */
  *near(x: number, z: number): Generator<Pool> {
    for (const c of this.live.values()) for (let k = 0; k < c.spots.length; k++) { const s = c.spots[k]!; if (Math.hypot(s.x - x, s.z - z) < s.r + 1) yield c.pools[k]!; }
  }
  /** Height of the nearest water that can be seen, and how far it is. A small pond is nothing but a thin line from a distance. */
  seen(eye: THREE.Vector3, view: THREE.Frustum, reach: number): { level: number; far: number } | null {
    let best: { level: number; far: number } | null = null;
    for (const c of this.live.values()) for (const s of c.spots) {
      const x = s.x - this.origin.x, z = s.z - this.origin.z, far = Math.hypot(x - eye.x, z - eye.z) - s.r;
      if (far > Math.min(reach, s.r * 7) || (best && far > best.far)) continue;
      this.ball.center.set(x, 0, z);
      this.ball.radius = s.r;
      if (view.intersectsSphere(this.ball)) best = { level: s.level, far };
    }
    return best;
  }
  private ball = new THREE.Sphere();

  private create(): Basin {
    this.created++;
    const g = new THREE.BufferGeometry(), attr = (n: number) => new THREE.BufferAttribute(new Float32Array(POOL_VERTS * n), n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', attr(3));
    g.setAttribute('normal', attr(3));
    g.setAttribute('aPool', attr(4));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(POOL_INDEX), 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 330);
    // Both pieces share their corners; each draws its own part of the list.
    const hole = new THREE.BufferGeometry();
    hole.setAttribute('position', g.getAttribute('position'));
    hole.setIndex(g.getIndex());
    hole.boundingSphere = g.boundingSphere;
    hole.setDrawRange(0, 3);
    g.setDrawRange(0, 3);
    const opening = new THREE.Mesh(hole, this.cut), inside = new THREE.Mesh(g, this.material);
    opening.renderOrder = 60;
    inside.renderOrder = 61;
    opening.layers.set(NOT_MIRRORED);
    inside.layers.set(NOT_MIRRORED);
    inside.layers.enable(WATERSIDE);
    for (const m of [opening, inside]) {
      m.matrixAutoUpdate = false;
      // Drawn once, wherever it is, so that the graphics card has it. A spare one then hides.
      m.frustumCulled = false;
      m.onAfterRender = () => { m.frustumCulled = true; m.onAfterRender = () => {}; if (![...this.live.values()].some((c) => c.basin.inside === inside)) m.visible = false; };
      this.group.add(m);
    }
    return { opening, inside };
  }
}
