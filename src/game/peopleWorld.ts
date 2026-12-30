import * as THREE from 'three';
import { clamp } from '../sim/core/maths.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import { People } from '../sim/people/people.ts';
import type { Traffic, Viewer } from '../sim/traffic/traffic.ts';
import { KERB } from '../sim/world/blocks.ts';
import type { RoadMap } from '../sim/world/roads.ts';
import { setPersonStride } from './casters.ts';
import { InstancePool, STRIDE } from './instancePool.ts';
import { NOT_MIRRORED } from './mirror.ts';
import { people } from './models.ts';
import { ATTRIBUTES, COATS, personMaterial, STEP } from './personModel.ts';
import { shadeMaterial } from './propModels.ts';

const CASTS = 60, FACE = 11, NEAR = 42, FAR = 260;
/** The kinds of art/people.py, men and women in turn. */
const FIGURES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'] as const;
/** Far away six of them stand for all. */
const farOf = (k: number) => `${FIGURES[k % 6]}2`;

/** Draws the people of the simulation. They are never solid: they step aside instead. */
export class PeopleWorld {
  sim: People | null = null;
  on = true;
  readonly pools = new Map<string, InstancePool>();
  private density = 0.5;
  private fresh = true;
  private row = new Float32Array(STRIDE);
  private source = { data: this.row, x: 0, z: 0 };
  private coats = COATS.map((c) => new THREE.Color(c));

  constructor(scene: THREE.Scene, settings: SettingsRegistry) {
    const material = personMaterial();
    setPersonStride(ATTRIBUTES, STEP);
    const pool = (id: string, g: THREE.BufferGeometry, m: THREE.Material, room: number, casts?: THREE.BufferGeometry) => {
      const p = new InstancePool(g, m, room, casts ? 'person' : null, casts);
      this.pools.set(id, p);
      scene.add(p.mesh);
      return p;
    };
    // With face and fingers up close, simpler across the street, and a few strokes beyond.
    for (const k of FIGURES) { pool(`${k}0`, people.get(`${k}0`)!, material, 60); pool(`${k}1`, people.get(`${k}1`)!, material, 200); }
    for (let k = 0; k < 6; k++) pool(farOf(k), people.get(farOf(k))!, material, 440).mesh.layers.set(NOT_MIRRORED);
    // One simple figure throws everybody's shadow and stands for them in the paint of the car. It is never drawn itself.
    pool('cast', people.get('i2')!, material, 440, people.get('i2')!).mesh.layers.disableAll();
    pool('shade', new THREE.PlaneGeometry(0.75, 0.6).rotateX(-Math.PI / 2).translate(0, 0.02, 0), shadeMaterial(), 440).mesh.layers.set(NOT_MIRRORED);

    settings.register(
      { id: 'people.on', group: 'People', label: 'People on the streets', type: 'toggle', default: true },
      { id: 'people.density', group: 'People', label: 'How many people', type: 'slider', default: 0.5, min: 0, max: 1, step: 0.05, format: (v) => (v === 0 ? 'none' : v === 1 ? 'crowded' : `${Math.round(v * 100)} %`), hint: 'Most are downtown around midday. Few are out at night or in the rain.' },
    );
    settings.bind('people.density', (v) => { this.density = v as number; });
    settings.bind('people.on', (v) => { this.on = v as boolean; this.fresh = true; if (!this.on) this.sim?.clear(); });
  }

  reset(map: RoadMap): void {
    this.sim = new People(map);
    this.fresh = true;
  }

  /** The player is suddenly somewhere else. */
  jump(): void { this.sim?.clear(); this.fresh = true; }

  /** One step, right after the traffic. `cars` is null while there is none. */
  step(dt: number, viewer: Viewer, hour: number, rain: number, time: number, cars: Traffic | null): void {
    const { sim } = this;
    if (!sim) return;
    if (cars) cars.walkers = this.on ? sim.crossing : null;
    if (!this.on) return;
    Object.assign(sim, { hour, rain, density: this.density });
    sim.time = time - dt;
    sim.cars = cars ? (i, j, arm, half) => cars.using(i, j, arm, half) : null;
    if (this.fresh) { this.fresh = false; sim.populate(viewer); }
    sim.step(dt, viewer);
  }

  draw(alpha: number, x: number, z: number, origin: { x: number; z: number }, leftOut: (x: number, z: number) => boolean): void {
    const { row, source } = this;
    source.x = x;
    source.z = z;
    for (const p of this.pools.values()) p.begin(x, z);
    if (this.sim && this.on) for (const w of this.sim.walkers) {
      const px = w.lastX + (w.x - w.lastX) * alpha - x, pz = w.lastZ + (w.z - w.lastZ) * alpha - z, d = Math.hypot(px, pz);
      if (d > FAR || (d < 12 && leftOut(px + x - origin.x, pz + z - origin.z))) continue;
      const yaw = w.lastYaw + (w.yaw - w.lastYaw) * alpha, size = 0.93 + 0.14 * ((w.look * 13.7) % 1), wide = size * (0.92 + 0.2 * ((w.look * 5.3) % 1)), cos = Math.cos(yaw), sin = Math.sin(yaw);
      const kind = Math.floor(((w.look * 3.1) % 1) * FIGURES.length), coat = this.coats[Math.floor(((w.look * 29.3) % 1) * this.coats.length)]!;
      const zebra = w.zebra, on = zebra ? w.d - zebra.kerb - 0.45 : 0;
      row[0] = px;
      row[1] = zebra ? KERB * (1 - clamp(Math.min(on, zebra.width - on) / 0.25 + 0.5, 0, 1)) : KERB;
      row[2] = pz;
      row[3] = cos * wide; row[4] = -sin * wide; row[5] = sin * wide; row[6] = cos * wide; row[7] = size;
      row[8] = coat.r; row[9] = coat.g; row[10] = coat.b;
      // One full circle of the legs covers about 1.45 m.
      row[11] = ((w.walked * 4.33) / size) % (Math.PI * 2); row[12] = Math.min(1.25, w.v / 1.35); row[13] = (w.look * 17.9) % 1; row[14] = (w.look * 41.7) % 1;
      this.pools.get(d < FACE ? `${FIGURES[kind]}0` : d < NEAR ? `${FIGURES[kind]}1` : farOf(kind))!.add(source, 0, FAR);
      if (d < 70) this.pools.get('shade')!.add(source, 0, FAR);
      if (d < CASTS) this.pools.get('cast')!.add(source, 0, FAR);
    }
    for (const p of this.pools.values()) p.end(origin);
  }
}
