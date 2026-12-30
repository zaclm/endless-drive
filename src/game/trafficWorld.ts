import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import { climb } from '../sim/traffic/lanes.ts';
import { CAR_SIZE, Traffic, type CarKind, type TrafficCar, type Viewer } from '../sim/traffic/traffic.ts';
import type { RoadMap } from '../sim/world/roads.ts';
import { InstancePool, STRIDE } from './instancePool.ts';
import { NOT_MIRRORED } from './mirror.ts';
import { fleetMaterial } from './carMaterials.ts';
import { FAR_LIKE, FLEET, model, wholeCar, type FleetName } from './models.ts';
import { beamGeometry, beamMaterial, shadeGeometry, shadeMaterial } from './propModels.ts';

const KINDS = ['sedan', 'suv', 'van', 'truck'] as const;
const HEIGHT: Record<CarKind, number> = { sedan: 1.4, suv: 1.7, van: 2.2, truck: 3.4 };
/** Other cars become solid inside this distance from the player. */
const SOLID = 40, BODIES = 24;
/** Full models up to here, then simple ones. */
const NEAR = 48, MIDDLE = 130, FAR = 650, BEAMS = 260;
const ROOM = 256;

interface Body { body: RAPIER.RigidBody; collider: RAPIER.Collider; car: TrafficCar | null }

/** Puts the traffic of the simulation on the screen and in the way of the player's car. */
export class TrafficWorld {
  sim: Traffic | null = null;
  /** Traffic lights go on changing even when the cars are switched off. */
  time = 0;
  on = true;
  readonly pools = new Map<string, InstancePool>();
  /** Knocks between the player and other cars, for tests. */
  knocks = 0;
  private bodies: Body[] = [];
  private world: RAPIER.World;
  private density = 0.5;
  private row = new Float32Array(STRIDE);
  private source = { data: this.row, x: 0, z: 0 };
  private colour = new THREE.Color();
  private beam: { value: number };
  private quat = { x: 0, y: 0, z: 0, w: 1 };
  private near: { car: TrafficCar; d: number }[] = [];

  constructor(scene: THREE.Scene, settings: SettingsRegistry, world: RAPIER.World) {
    this.world = world;
    const paint = fleetMaterial(), shade = shadeMaterial(), beam = beamMaterial();
    this.beam = beam.uniforms.uLight as { value: number };
    const pool = (id: string, g: THREE.BufferGeometry, m: THREE.Material, shadow: boolean, mirrored: boolean, light?: THREE.BufferGeometry, near = false) => {
      const p = new InstancePool(g, m, ROOM, shadow ? 'solid' : null, light, light !== undefined && near);
      if (!mirrored) p.mesh.layers.set(NOT_MIRRORED);
      this.pools.set(id, p);
      scene.add(p.mesh);
    };
    for (const k of FLEET) {
      pool(`${k}1`, wholeCar(k, 1), paint, true, true, wholeCar(k, 2), true);
      pool(`${k}2`, wholeCar(k, 2), paint, true, true, wholeCar(k, 3));
      this.pools.get(`${k}1`)!.noZone = 4;
      this.pools.get(`${k}2`)!.noZone = 1;
      if (!FAR_LIKE[k]) pool(`${k}3`, wholeCar(k, 3), paint, false, true);
    }
    for (const k of KINDS) pool(`${k}Shade`, shadeGeometry(k), shade, false, false);
    pool('beam', beamGeometry(), beam, false, false);

    settings.register(
      { id: 'traffic.on', group: 'Traffic', label: 'Other cars', type: 'toggle', default: true },
      { id: 'traffic.density', group: 'Traffic', label: 'How many cars', type: 'slider', default: 0.5, min: 0, max: 1, step: 0.05, format: (v) => (v === 0 ? 'none' : v === 1 ? 'rush hour' : `${Math.round(v * 100)} %`), hint: 'Fewer drive at night, more in the morning and early evening.' },
    );
    settings.bind('traffic.density', (v) => { this.density = v as number; });
    settings.bind('traffic.on', (v) => {
      this.on = v as boolean;
      if (!this.on) { this.sim?.clear(); this.unhand(); } else this.fresh = true;
    });
  }
  /** The next step fills the streets at once instead of one car at a time. */
  private fresh = true;

  reset(map: RoadMap): void {
    this.sim = new Traffic(map);
    this.time = 0;
    this.fresh = true;
    this.unhand();
  }

  /** The player is suddenly somewhere else: fill the streets there at once. */
  jump(): void { this.sim?.clear(); this.unhand(); this.fresh = true; }

  /** One step. Run before the physics world, so bumps are felt in the same step. */
  step(dt: number, viewer: Viewer, hour: number, wet: number, origin: { x: number; z: number }): void {
    this.time += dt;
    const { sim } = this;
    if (!sim || !this.on) return;
    Object.assign(sim, { hour, wet, density: this.density });
    // The lights and the drivers read the same clock.
    sim.time = this.time - dt;
    if (this.fresh) { this.fresh = false; sim.populate(viewer); }
    sim.step(dt, viewer);
    this.solidify(viewer, origin);
  }

  /** Gives a body to every car close to the player. */
  private solidify(v: Viewer, origin: { x: number; z: number }): void {
    const { near } = this;
    near.length = 0;
    for (const car of this.sim!.cars) { const d = Math.hypot(car.x - v.x, car.z - v.z); if (d < SOLID) near.push({ car, d }); }
    if (near.length > BODIES) near.sort((a, b) => a.d - b.d).length = BODIES;
    for (const b of this.bodies) if (b.car && !near.some((n) => n.car === b.car)) { b.car = null; b.body.setEnabled(false); }
    for (const { car } of near) {
      let b = this.bodies.find((x) => x.car === car);
      const fresh = !b;
      if (!b) {
        b = this.bodies.find((x) => !x.car) ?? this.make();
        b.car = car;
        b.collider.setHalfExtents({ x: car.width / 2 - 0.03, y: HEIGHT[car.kind] / 2 - 0.12, z: car.length / 2 - 0.03 });
        b.body.setEnabled(true);
      }
      const { y, slope } = climb(car.link, car.turn ? car.link.length : car.d), at = { x: car.x - origin.x, y: y + HEIGHT[car.kind] / 2 + 0.16, z: car.z - origin.z };
      const sin = Math.sin(car.yaw / 2), cos = Math.cos(car.yaw / 2), nose = -Math.atan(slope) / 2;
      this.quat.x = cos * Math.sin(nose);
      this.quat.y = sin * Math.cos(nose);
      this.quat.z = -sin * Math.sin(nose);
      this.quat.w = cos * Math.cos(nose);
      if (fresh) { b.body.setTranslation(at, true); b.body.setRotation(this.quat, true); }
      b.body.setNextKinematicTranslation(at);
      b.body.setNextKinematicRotation(this.quat);
    }
  }
  private make(): Body {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -50, 0));
    const b: Body = { body, collider: this.world.createCollider(RAPIER.ColliderDesc.cuboid(1, 0.7, 2.2).setFriction(0.25).setRestitution(0.1), body), car: null };
    this.bodies.push(b);
    return b;
  }
  private unhand(): void { for (const b of this.bodies) { b.car = null; b.body.setEnabled(false); } }

  /** After the physics step: a car that touched the player stops at once instead of pushing on. */
  touch(player: RAPIER.Collider): void {
    for (const b of this.bodies) {
      if (!b.car) continue;
      let hit = false;
      this.world.contactPair(player, b.collider, (m) => { if (m.numContacts() > 0 && m.contactDist(0) < 0.02) hit = true; });
      if (!hit) continue;
      if (b.car.v > 0.5) this.knocks++;
      b.car.v = Math.min(b.car.v, 0.3);
    }
  }

  /** The drawing origin moved: put the bodies at their new place without sweeping through the world. */
  shift(origin: { x: number; z: number }): void {
    for (const b of this.bodies) if (b.car) b.body.setTranslation({ x: b.car.x - origin.x, y: b.body.translation().y, z: b.car.z - origin.z }, true);
  }

  /** Fills the pools for this picture. `alpha` is how far we are between the last two steps. */
  draw(alpha: number, x: number, z: number, origin: { x: number; z: number }, night: number): void {
    const { row, source, colour } = this;
    this.beam.value = night;
    source.x = x; // small numbers relative to the player keep their precision
    source.z = z;
    for (const p of this.pools.values()) p.begin(x, z);
    if (this.sim && this.on) for (const c of this.sim.cars) {
      const px = c.lastX + (c.x - c.lastX) * alpha, pz = c.lastZ + (c.z - c.lastZ) * alpha;
      const yaw = c.lastYaw + (c.yaw - c.lastYaw) * alpha, d = Math.hypot(px - x, pz - z);
      if (d > FAR) continue;
      const cos = Math.cos(yaw), sin = Math.sin(yaw), blinking = c.blink && (this.time * 1.5 + c.id * 0.37) % 1 < 0.55;
      const up = climb(c.link, c.turn ? c.link.length : c.d - (1 - alpha) * c.v / 60), tilt = up.slope;
      colour.set(c.colour);
      row[0] = px - x; row[1] = up.y; row[2] = pz - z; row[3] = cos; row[4] = -sin; row[5] = sin; row[6] = cos; row[7] = 1;
      row[8] = colour.r; row[9] = colour.g; row[10] = colour.b;
      row[11] = 1; row[12] = blinking ? (c.blink < 0 ? 5 : 6) : 0; row[13] = c.brake ? 1 : 0;
      const name = modelOf(c.kind, c.id);
      if (name === 'taxi') { row[8] = 0.78; row[9] = 0.42; row[10] = 0.02; }
      row[14] = (c.d / (model(name).info.radius ?? 0.33)) % (Math.PI * 2);
      this.pools.get(d < NEAR ? `${name}1` : d < MIDDLE ? `${name}2` : `${FAR_LIKE[name] ?? name}3`)!.add(source, 0, FAR, tilt);
      if (d < 130) this.pools.get(SHADE_OF[c.kind])!.add(source, 0, FAR, tilt);
      if (night > 0.02 && d < BEAMS) {
        // The beam starts at the front bumper.
        const f = CAR_SIZE[c.kind].length / 2;
        row[0] = px - x + sin * f;
        row[1] = up.y + tilt * f;
        row[2] = pz - z + cos * f;
        this.pools.get('beam')!.add(source, 0, FAR, tilt);
      }
    }
    for (const p of this.pools.values()) p.end(origin);
  }
}
/** Which model a car of the simulation gets. The rules only know its size; the looks are chosen by its number, so it keeps them for life. */
export const modelOf = (kind: CarKind, pick: number): FleetName => { const of = LOOKS[kind]; return of ? of[pick % of.length]! : kind; };
/**
 * Cars at the kerb: every neighbourhood of a few blocks has its own mix. A street with four kinds of cars looks
 * as varied as one with twelve and takes half the drawing calls.
 */
export const parkedModel = (kind: CarKind, pick: number, cx: number, cz: number): FleetName => {
  const of = LOOKS[kind];
  if (!of) return kind;
  const area = Math.abs(Math.floor(cx / 4) * 7 + Math.floor(cz / 4) * 3), wide = Math.min(of.length, kind === 'sedan' ? 4 : 2);
  return of[(area + (pick % wide)) % of.length]!;
};
const LOOKS: Partial<Record<CarKind, readonly FleetName[]>> = {
  sedan: ['sedan', 'hatch', 'saloon', 'limo', 'taxi', 'sedan', 'wagon', 'hatch', 'coupe', 'saloon', 'taxi'],
  suv: ['suv', 'pickup', 'suv', 'offroad', 'suv'],
};
const SHADE_OF = { sedan: 'sedanShade', suv: 'suvShade', van: 'vanShade', truck: 'truckShade' } as const;
