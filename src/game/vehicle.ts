import RAPIER from '@dimforge/rapier3d-compat';
import { approach, clamp } from '../sim/core/maths.ts';
import { airDrag, newDriveState, stepDrive, stepSteer, type DriveInput, type DriveState } from '../sim/car/drive.ts';
import type { CarSpec } from '../sim/car/spec.ts';

export const STEP = 1 / 60;
/** Height of the body centre above the wheels' mounting points. */
const MOUNT = -0.12;

export interface WheelView { steer: number; spin: number; drop: number; slip: number; contact: boolean }

/** Forward is +Z, left is +X, up is +Y. Has no drawing code, so it also runs in the unit tests. */
export class Vehicle {
  readonly body: RAPIER.RigidBody;
  collider!: RAPIER.Collider;
  drive: DriveState;
  readonly wheels: WheelView[] = [0, 1, 2, 3].map(() => ({ steer: 0, spin: 0, drop: 0.3, slip: 0, contact: false }));
  spec: CarSpec;
  /** Metres per second along the car, positive forwards. */
  speed = 0;
  sideSpeed = 0;
  load = 0;
  /** 0..1 how much the tyres are sliding, for sound and vibration. */
  skid = 0;
  /** Largest sudden speed change this step in m/s, for bump effects. */
  bump = 0;
  /** Road grip multiplier. Rain lowers it. */
  grip = 1;
  private ctrl!: RAPIER.DynamicRayCastVehicleController;
  private world: RAPIER.World;
  private lastVel = { x: 0, y: 0, z: 0 };

  constructor(world: RAPIER.World, spec: CarSpec, at = { x: 0, y: 0.75, z: 0 }, yaw = 0) {
    this.world = world;
    this.spec = spec;
    this.drive = newDriveState(spec);
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(at.x, at.y, at.z)
      .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
      .setCanSleep(false)
      .setCcdEnabled(true));
    this.assemble();
  }

  /** Turns this car into another one while it drives: same place, same speed. */
  become(spec: CarSpec, rise: number): void {
    this.world.removeVehicleController(this.ctrl);
    this.world.removeCollider(this.collider, false);
    this.spec = spec;
    this.drive = { ...newDriveState(spec), steerAngle: this.drive.steerAngle };
    const p = this.body.translation();
    this.body.setTranslation({ x: p.x, y: p.y + rise, z: p.z }, true);
    this.assemble();
  }

  private assemble(): void {
    const { spec, world } = this, s = spec.shell;
    this.collider = world.createCollider(RAPIER.ColliderDesc.roundCuboid(s.halfWidth, s.halfHeight, s.halfLength, 0.1)
      .setTranslation(0, s.lift, 0).setDensity(0).setFriction(0.25).setRestitution(0.15), this.body);
    this.ctrl = world.createVehicleController(this.body);
    this.ctrl.indexUpAxis = 1;
    this.ctrl.setIndexForwardAxis = 2;
    for (const z of [spec.halfWheelbase, -spec.halfWheelbase]) {
      for (const x of [spec.halfTrack, -spec.halfTrack]) {
        this.ctrl.addWheel({ x, y: MOUNT, z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, spec.rest, spec.wheelRadius);
      }
    }
    this.applyTuning();
  }

  /** Call after changing `spec.tuning`. */
  applyTuning(): void {
    const { mass, tuning: t } = this.spec;
    const box = (a: number, b: number) => (mass / 12) * (a * a + b * b);
    this.body.setAdditionalMassProperties(mass, { x: 0, y: t.centreOfMass, z: 0.05 },
      { x: box(1.3, 4.4), y: box(1.8, 4.4), z: box(1.8, 1.3) * 1.3 }, { x: 0, y: 0, z: 0, w: 1 }, true);
    for (let i = 0; i < 4; i++) {
      this.ctrl.setWheelSuspensionStiffness(i, t.suspensionStiffness);
      this.ctrl.setWheelSuspensionCompression(i, t.suspensionDamping * 0.85);
      this.ctrl.setWheelSuspensionRelaxation(i, t.suspensionDamping);
      this.ctrl.setWheelMaxSuspensionTravel(i, 0.22);
      this.ctrl.setWheelMaxSuspensionForce(i, mass * 40);
      this.ctrl.setWheelSideFrictionStiffness(i, 1);
    }
  }

  /** Unit vector the car points along, on the ground. */
  forward(): { x: number; z: number } {
    const q = this.body.rotation();
    const x = 2 * (q.x * q.z + q.w * q.y);
    const z = 1 - 2 * (q.x * q.x + q.y * q.y);
    const len = Math.hypot(x, z) || 1;
    return { x: x / len, z: z / len };
  }
  get yaw(): number { const f = this.forward(); return Math.atan2(f.x, f.z); }
  /** 1 when level, 0 on its side, -1 on the roof. */
  get upright(): number { const q = this.body.rotation(); return 1 - 2 * (q.x * q.x + q.z * q.z); }

  /** Run before the physics world steps. */
  update(input: DriveInput, dt = STEP): void {
    const t = this.spec.tuning;
    const vel = this.body.linvel();
    const f = this.forward();
    this.bump = Math.hypot(vel.x - this.lastVel.x, vel.y - this.lastVel.y, vel.z - this.lastVel.z);
    this.speed = vel.x * f.x + vel.z * f.z;
    this.sideSpeed = vel.x * f.z - vel.z * f.x;

    const out = stepDrive(this.drive, input, this.spec, this.speed, dt);
    this.load = out.load;
    const angle = stepSteer(this.drive, input, this.spec, this.speed, dt, this.grip);

    // Rapier takes either drive or brake per wheel, so both pedals together become one net force.
    const net = Math.abs(out.engineForce) - out.brakeForce;
    const drivePerWheel = net > 0 ? (net * Math.sign(out.engineForce)) / 2 : 0;
    // Rapier only limits braking by grip while the car slides sideways, so a wet road weakens the brakes here.
    const brakeTotal = net < 0 ? -net * Math.min(1, this.grip) : 0;
    const hand = input.handbrake;
    for (let i = 0; i < 4; i++) {
      const front = i < 2;
      this.ctrl.setWheelSteering(i, front ? -angle : 0);
      const locked = !front && hand > 0.1;
      this.ctrl.setWheelEngineForce(i, locked ? 0 : drivePerWheel * (front ? this.spec.frontDrive : 1 - this.spec.frontDrive));
      const share = front ? 0.31 : 0.19;
      this.ctrl.setWheelBrake(i, (brakeTotal * share + (front ? 0 : hand * 4200)) * dt);
      const base = front ? t.gripFront : t.gripRear * (1 - hand * (1 - t.handbrakeGrip));
      this.ctrl.setWheelFrictionSlip(i, base * this.grip);
    }

    // Air: drag against travel, downforce, and gentle damping of spins so slides stay catchable.
    const speed = Math.hypot(vel.x, vel.z);
    this.body.resetForces(false);
    this.body.resetTorques(false);
    if (speed > 0.5) {
      const drag = airDrag(this.spec, speed);
      this.body.addForce({ x: (-vel.x / speed) * drag, y: -t.downforce * speed * speed, z: (-vel.z / speed) * drag }, true);
    }
    const w = this.body.angvel();
    const wanted = -(this.speed * Math.tan(angle)) / (2 * this.spec.halfWheelbase);
    const contacts = this.wheels.filter((x) => x.contact).length;
    if (contacts > 1) {
      const excess = Math.abs(w.y) > Math.abs(wanted) ? w.y - clamp(w.y, -Math.abs(wanted), Math.abs(wanted)) : 0;
      this.body.addTorque({ x: 0, y: -excess * t.yawDamping * this.spec.mass * (1 - hand * 0.4), z: 0 }, true);
    }
    this.ctrl.updateVehicle(dt, undefined, undefined, (c) => c.parent()?.handle !== this.body.handle);
    this.readWheels(hand, dt);
    this.lastVel = { ...this.body.linvel() };
  }

  private readWheels(hand: number, dt: number): void {
    let slide = 0;
    this.wheels.forEach((wheel, i) => {
      wheel.contact = this.ctrl.wheelIsInContact(i);
      wheel.steer = this.ctrl.wheelSteering(i) ?? 0;
      wheel.drop = this.ctrl.wheelSuspensionLength(i) ?? this.spec.rest;
      const locked = i >= 2 && hand > 0.5;
      if (!locked) wheel.spin = (wheel.spin + (this.speed / this.spec.wheelRadius) * dt) % (Math.PI * 2);
      const load = (this.ctrl.wheelSuspensionForce(i) ?? 0) * dt;
      const used = Math.hypot(this.ctrl.wheelForwardImpulse(i) ?? 0, this.ctrl.wheelSideImpulse(i) ?? 0);
      const limit = load * (this.ctrl.wheelFrictionSlip(i) ?? 1);
      wheel.slip = wheel.contact && limit > 0 ? clamp((used / limit - 0.94) / 0.25, 0, 1) : 0;
      if (locked && wheel.contact) wheel.slip = Math.max(wheel.slip, clamp(Math.abs(this.speed) / 6, 0, 1));
      slide = Math.max(slide, wheel.slip);
    });
    const moving = clamp((Math.abs(this.speed) + Math.abs(this.sideSpeed) - 2) / 5, 0, 1);
    this.skid = approach(this.skid, slide * moving, dt * 6);
  }

  /** Puts the car back on its wheels, stopped, facing the same way or `yaw`. */
  place(x: number, z: number, yaw = this.yaw, y = 0.75): void {
    this.body.setTranslation({ x, y, z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    Object.assign(this.drive, newDriveState(this.spec));
    this.lastVel = { x: 0, y: 0, z: 0 };
  }

  /** Moves the car without touching its motion, for shifting the world origin. */
  shift(dx: number, dz: number): void {
    const p = this.body.translation();
    this.body.setTranslation({ x: p.x + dx, y: p.y, z: p.z + dz }, true);
  }

  dispose(): void {
    this.world.removeVehicleController(this.ctrl);
    this.world.removeRigidBody(this.body);
  }
}

/** A physics world with an endless-feeling flat floor. */
export async function createPhysics(): Promise<{ world: RAPIER.World; floor: RAPIER.RigidBody; ground: RAPIER.Collider }> {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = STEP;
  const floor = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -5, 0));
  const ground = world.createCollider(RAPIER.ColliderDesc.cuboid(20000, 5, 20000).setFriction(1), floor);
  return { world, floor, ground };
}
