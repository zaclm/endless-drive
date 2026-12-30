import * as THREE from 'three';
import { rideHeight, standing, type CarLook, type GarageCar } from '../sim/car/garage.ts';
import { clamp, ease, lerp } from '../sim/core/maths.ts';
import { airUniforms, patched } from './air.ts';
import { glassMaterial, ownLamps, ownMaterial, ownTurn, tyreSize } from './carMaterials.ts';
import { Follower } from './casters.ts';
import { Cockpit } from './cockpit.ts';
import { NOT_MIRRORED } from './mirror.ts';
import { CAR_STUFF, DRIVEN, layoutOf, model, pick } from './models.ts';
import { shadeGeometry, shadeMaterial } from './propModels.ts';
import { Windscreen } from './rain.ts';
import type { Vehicle } from './vehicle.ts';

/** The shapes of one car, sorted by how they are drawn. Made once and kept, so changing cars costs nothing. */
interface Shapes { body: THREE.BufferGeometry; /** The body as seen from the seat: without lamps, whose backs show under the bonnet. */ seat: THREE.BufferGeometry; glass: THREE.BufferGeometry; wheel: THREE.BufferGeometry; /** Below the windows and behind the windscreen, against gaps. */ lining: THREE.BufferGeometry; /** Simpler shapes for the shadow. */ dark: THREE.BufferGeometry; darkWheel: THREE.BufferGeometry; track: number; base: number; radius: number }
const clear = (m: string): boolean => m === 'glass' || m === 'lens';
const LAMP_PARTS = new Set(['head', 'red', 'tail', 'left', 'right', 'reverse', 'amber']);

/** Moves the player's car. Its shape comes from art/autos.py, everything else from the garage list. */
export class CarModel {
  readonly root = new THREE.Group();
  readonly cockpit = new Cockpit();
  readonly windscreen = new Windscreen();
  headlightsOn = true;
  /** 0 by day, 1 at night: headlights show on the road only in the dark. */
  dark = 0;
  /** Which indicators are lit right now. */
  blink = { left: false, right: false };
  /** Where the headlights are and point, for rain in the beam. */
  readonly beamAt = new THREE.Vector3();
  readonly beamDir = new THREE.Vector3();
  look!: CarLook;
  private pivot = new THREE.Group();
  private shell = new THREE.Group();
  /** The car as others see it, and what is seen of it from the driver's seat. */
  private outside = new THREE.Group();
  private interior = new THREE.Group();
  private shapes = new Map<string, Shapes>();
  private paint = ownMaterial();
  private glass = glassMaterial();
  /** How bright each group of lamps is. */
  private mats = { head: { emissiveIntensity: 0 }, tail: { emissiveIntensity: 0 }, left: { emissiveIntensity: 0 }, right: { emissiveIntensity: 0 } };
  private body: THREE.Mesh;
  private panes: THREE.Mesh;
  private bonnet: THREE.Mesh;
  /** The dark inner side of the body. Closes the gaps between cabin and bonnet as seen from the seat. */
  private lining: THREE.Mesh;
  private wheels: THREE.Group[] = [];
  private spins: THREE.Mesh[] = [];
  private followers: Follower[] = [];
  private shade: THREE.Mesh;
  private lookDir = new THREE.Vector3();
  private lean = { pitch: 0, roll: 0, speed: 0, side: 0 };
  private turn = new THREE.Quaternion();
  private lampAt = new THREE.Vector3(0, 0.6, 2.2);

  constructor(scene: THREE.Scene, car: GarageCar) {
    const empty = new THREE.BufferGeometry();
    this.body = new THREE.Mesh(empty, this.paint);
    this.panes = new THREE.Mesh(empty, this.glass);
    this.bonnet = new THREE.Mesh(empty, this.paint);
    this.outside.add(this.body, this.panes);
    this.lining = new THREE.Mesh(empty, new THREE.MeshBasicMaterial({ color: 0x020202, side: THREE.BackSide, fog: false }));
    this.interior.add(this.bonnet, this.lining);
    this.shell.add(this.outside, this.interior, this.cockpit.root, this.windscreen.blades);
    this.shell.position.y = -0.45; // leans around roughly the axle height
    this.pivot.position.y = 0.45;
    this.pivot.add(this.shell);
    this.root.add(this.pivot);
    this.interior.add(this.windscreen.glass);
    for (let i = 0; i < 4; i++) {
      const wheel = new THREE.Group(), spin = new THREE.Mesh(empty, this.paint);
      // The right side is the same wheel turned round; the pattern of the rim then runs the same way as on a real car.
      if (i % 2) spin.scale.x = -1;
      wheel.add(spin);
      this.wheels.push(wheel);
      this.spins.push(spin);
      this.root.add(wheel);
    }
    this.followers = [this.body, ...this.spins].map((m) => new Follower(m));
    this.shade = new THREE.Mesh(shadeGeometry('sedan'), shadeMaterial());
    this.shade.layers.set(NOT_MIRRORED);
    scene.add(this.root, this.shade);
    this.windscreen.blades.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) patched(m as THREE.MeshStandardMaterial, 'plain'); });
    for (const name of DRIVEN) this.shape(name);
    this.build(car);
    // Close to the eye and in front of everything: painted first, it saves painting what is behind it.
    this.root.traverse((o) => { if (o !== this.panes && o !== this.windscreen.glass) o.renderOrder = -20; });
  }

  set colour(hex: number) { this.paint.color.setHex(hex); this.cockpit.material.own.paint.setHex(hex); }

  private shape(name: string): Shapes {
    let s = this.shapes.get(name);
    if (!s) {
      const { parts, info } = model(name), body = parts.get('body0')!;
      const [low, top] = layoutOf(name).screen, shut = (g: THREE.BufferGeometry) => noWipers(g, low, top);
      this.shapes.set(name, (s = { lining: below(parts.get('body1')!.geometry, low[1] - 0.06, low[2] - 0.12), body: shut(pick(body, (m) => !clear(m))), seat: shut(pick(body, (m) => !clear(m) && !LAMP_PARTS.has(m))), glass: pick(body, clear), wheel: parts.get('wheel0')!.geometry, dark: pick(parts.get('body1')!, (m) => !clear(m)), darkWheel: parts.get('wheel1')!.geometry, track: info.track!, base: info.base!, radius: info.radius! }));
    }
    return s;
  }

  /** Puts this car together. Materials stay, so nothing has to be compiled. */
  build(car: GarageCar): void {
    const { look, spec } = car, s = this.shape(car.id);
    this.look = look;
    this.body.geometry = s.body;
    this.bonnet.geometry = s.seat;
    this.lining.geometry = s.lining;
    this.panes.geometry = s.glass;
    this.spins.forEach((m) => { m.geometry = s.wheel; });
    this.followers.forEach((f, k) => { f.mesh.geometry = k ? s.darkWheel : s.dark; });
    this.wheels.forEach((w, i) => w.position.set((i % 2 ? -1 : 1) * s.track, spec.wheelRadius, i < 2 ? spec.halfWheelbase : -spec.halfWheelbase));
    tyreSize.value.copy(tyre(s.wheel));
    this.lampAt.set(0, look.lamps[0], look.lamps[1] + 0.1);
    this.shade.geometry.dispose();
    this.shade.geometry = shadeGeometry(look.shade);
    this.windscreen.place(...layoutOf(car.id).screen);
    this.cockpit.build(car.id, look, car.dial, spec.redlineRpm);
  }

  showAll(): void { this.interior.visible = this.outside.visible = this.cockpit.fine.visible = this.cockpit.instruments.visible = true; }
  setCockpit(inside: boolean): void {
    this.interior.visible = this.cockpit.fine.visible = this.cockpit.instruments.visible = inside;
    this.outside.visible = !inside;
  }
  /** After everything has moved: the shadows go where the parts are. */
  settle(shown: boolean): void {
    this.root.updateMatrixWorld(true);
    for (const f of this.followers) f.follow(shown);
  }

  update(car: Vehicle, pos: THREE.Vector3, quat: THREE.Quaternion, dt: number, braking: number): void {
    this.root.position.copy(pos).sub(this.lookDir.set(0, rideHeight(car.spec), 0).applyQuaternion(quat));
    this.root.quaternion.copy(quat);
    ownTurn.value.makeRotationFromQuaternion(quat);

    // Weight transfer you can see: the body leans out of corners, squats and dives.
    const l = this.lean;
    const accel = dt > 0 ? clamp((car.speed - l.speed) / dt, -11, 11) : 0;
    const yawRate = car.body.angvel().y;
    const lateral = clamp(yawRate * car.speed, -11, 11);
    const amount = car.spec.tuning.bodyRoll;
    l.speed = car.speed;
    l.pitch = lerp(l.pitch, -accel * 0.0042 * amount, ease(5, dt));
    l.roll = lerp(l.roll, lateral * 0.0055 * amount, ease(6, dt));
    this.pivot.rotation.set(l.pitch, 0, -l.roll);

    const hang = standing(car.spec), R = car.spec.wheelRadius;
    car.wheels.forEach((w, i) => {
      const node = this.wheels[i]!;
      node.position.y = R - clamp(w.drop - hang, -0.14, 0.14);
      node.rotation.y = w.steer;
      this.spins[i]!.rotation.x = w.spin;
    });
    this.cockpit.turn(car.drive.steerAngle);

    const on = this.headlightsOn, { mats } = this;
    mats.head.emissiveIntensity = on ? 1.6 + 7 * this.dark : 0;
    mats.tail.emissiveIntensity = braking > 0.05 ? 7 : on ? 0.8 + 0.9 * this.dark : 0;
    mats.left.emissiveIntensity = this.blink.left ? 5 : 0;
    mats.right.emissiveIntensity = this.blink.right ? 5 : 0;
    ownLamps.value.set(mats.head.emissiveIntensity, mats.tail.emissiveIntensity, mats.left.emissiveIntensity, mats.right.emissiveIntensity);
    const u = airUniforms, at = this.beamAt.copy(this.lampAt).applyQuaternion(quat).add(this.root.position);
    u.uHeadAt.value.set(at.x, at.y, at.z, on ? 60 + 440 * this.dark : 0);
    u.uHeadDir.value.set(0, 0, 1).applyQuaternion(quat);
    u.uHeadSide.value.set(-1, 0, 0).applyQuaternion(quat);
    this.beamDir.set(0, -0.04, 1).normalize().applyQuaternion(quat);
    // The soft shadow under the car lies on the road, whatever its slope.
    this.shade.position.copy(this.root.position);
    this.shade.quaternion.copy(this.turn.copy(quat));
    this.shade.visible = car.upright > 0.8 && car.wheels.every((w) => w.contact);
  }
}

/** The part of a shape under a height and behind a place. */
function below(g: THREE.BufferGeometry, high: number, ahead: number): THREE.BufferGeometry {
  const p = g.getAttribute('position'), all = g.getIndex()!, keep: number[] = [], out = new THREE.BufferGeometry();
  for (let k = 0; k < all.count; k += 3) {
    const c = [all.getX(k), all.getX(k + 1), all.getX(k + 2)];
    if (c.every((i) => p.getY(i) < high && p.getZ(i) < ahead)) keep.push(...c);
  }
  out.setAttribute('position', p);
  out.setIndex(keep);
  return out;
}

/** The wipers that came with the model stand still; the windscreen has its own that move. They lie just above the glass, near its lower edge. */
function noWipers(g: THREE.BufferGeometry, low: [number, number, number], top: [number, number, number]): THREE.BufferGeometry {
  const p = g.getAttribute('position'), kind = g.getAttribute('aBake'), all = g.getIndex()!, keep: number[] = [], length = Math.hypot(top[1] - low[1], top[2] - low[2]), up = (low[2] - top[2]) / length, out = (top[1] - low[1]) / length, skin = CAR_STUFF.indexOf('skin');
  for (let k = 0; k < all.count; k += 3) {
    const c = [all.getX(k), all.getX(k + 1), all.getX(k + 2)];
    const wiper = kind.getY(c[0]!) === skin && c.every((i) => { const y = p.getY(i) - low[1], d = y * up + (p.getZ(i) - low[2]) * out; return d > 0.006 && d < 0.11 && y > -0.07 && y < 0.17 && Math.abs(p.getX(i)) < low[0] - 0.03; });
    if (!wiper) keep.push(...c);
  }
  g.setIndex(keep);
  return g;
}

/** Where the rubber of a wheel begins and ends, measured from its middle. */
function tyre(wheel: THREE.BufferGeometry): THREE.Vector2 {
  const p = wheel.getAttribute('position'), stuff = wheel.getAttribute('aBake'), rubber = CAR_STUFF.indexOf('rubber'), out = new THREE.Vector2(9, 0);
  for (let k = 0; k < p.count; k++) if (Math.round(stuff.getY(k)) === rubber) { const r = Math.hypot(p.getY(k), p.getZ(k)); out.set(Math.min(out.x, r), Math.max(out.y, r)); }
  return out;
}
