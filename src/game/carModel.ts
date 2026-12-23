import * as THREE from 'three';
import { rideHeight, standing, type Block, type CarLook, type GarageCar, type Section } from '../sim/car/garage.ts';
import { clamp, ease, lerp } from '../sim/core/maths.ts';
import { airUniforms, patched } from './air.ts';
import { Follower } from './casters.ts';
import { Cockpit } from './cockpit.ts';
import { loft } from './loft.ts';
import { joinMeshes } from './merge.ts';
import { NOT_MIRRORED } from './mirror.ts';
import { shadeGeometry, shadeMaterial } from './propModels.ts';
import { Windscreen } from './rain.ts';
import type { Vehicle } from './vehicle.ts';

const box = ([w, h, d, x, y, z]: Block, side = 1) => new THREE.BoxGeometry(w, h, d).translate(x * side, y, z);
/** The bonnet is all the driver sees of the body. */
const BONNET = 0.98;

/** Builds and moves the player's car. Everything particular to one car comes from the garage list. */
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
  private outside = new THREE.Group();
  private interior = new THREE.Group();
  private built: THREE.Object3D[] = [];
  private wheels: THREE.Group[] = [];
  private followers: { shadow: Follower; group: THREE.Object3D }[] = [];
  private shade: THREE.Mesh;
  private paint = new THREE.MeshPhysicalMaterial({ color: 0x9c1f24, metalness: 0.35, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.06 });
  private glass = new THREE.MeshPhysicalMaterial({ color: 0x0b1016, metalness: 0, roughness: 0.05, clearcoat: 1 });
  private mats = {
    black: new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.75 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x060708, roughness: 1 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xd4d8dc, metalness: 1, roughness: 0.22 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x9fa3a6, metalness: 0.3, roughness: 0.45 }),
    plate: new THREE.MeshStandardMaterial({ color: 0xe9e9e2, roughness: 0.6 }),
    mirror: new THREE.MeshStandardMaterial({ color: 0xa9bac6, metalness: 0.9, roughness: 0.12 }),
    head: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d6, emissiveIntensity: 0 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x7d0d0d, emissive: 0xff0a05, emissiveIntensity: 0.2, roughness: 0.3 }),
    left: new THREE.MeshStandardMaterial({ color: 0xb06a1c, emissive: 0xff7a08, emissiveIntensity: 0, roughness: 0.4 }),
    right: new THREE.MeshStandardMaterial({ color: 0xb06a1c, emissive: 0xff7a08, emissiveIntensity: 0, roughness: 0.4 }),
  };
  private sign = new THREE.MeshBasicMaterial({ map: taxiSign(), toneMapped: false });
  private lookDir = new THREE.Vector3();
  private lean = { pitch: 0, roll: 0, speed: 0, side: 0 };
  private turn = new THREE.Quaternion();

  constructor(scene: THREE.Scene, car: GarageCar) {
    this.shell.add(this.outside, this.interior);
    this.shell.position.y = -0.45; // leans around roughly the axle height
    this.pivot.position.y = 0.45;
    this.pivot.add(this.shell);
    this.root.add(this.pivot);
    this.interior.add(this.cockpit.root);
    this.shell.add(this.windscreen.blades);
    this.cockpit.root.add(this.windscreen.glass);
    this.shade = new THREE.Mesh(shadeGeometry('sedan'), shadeMaterial());
    this.shade.layers.set(NOT_MIRRORED);
    scene.add(this.root, this.shade);
    // The car takes the light of street lamps like everything else outside.
    for (const m of [this.paint, this.glass]) patched(m, 'carPhysical');
    this.root.traverse((o) => { o.renderOrder = -20; });
    for (const m of [...Object.values(this.mats), ...this.cockpit.lit]) patched(m, 'car');
    this.windscreen.blades.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) patched(m as THREE.MeshStandardMaterial, 'car'); });
    this.build(car);
  }

  set colour(hex: number) { this.paint.color.setHex(hex); }

  /** Takes the old car apart and puts this one together. Materials and lights stay, so nothing has to be compiled. */
  build(car: GarageCar): void {
    for (const o of this.built) { o.removeFromParent(); o.traverse((q) => (q as THREE.Mesh).geometry?.dispose()); }
    this.built = [];
    this.wheels = [];
    const { look, spec } = car, { mats, paint, glass } = this;
    this.look = look;
    const add = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D = this.shell) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = true;
      to.add(mesh);
      this.built.push(mesh);
      return mesh;
    };
    add(loft(from(look.body, BONNET + look.cabin[1]), look.bodyRound), paint, this.interior);
    add(loft(look.body, look.bodyRound), paint, this.outside);
    add(loft(look.glass, look.glassRound), glass, this.outside);
    add(loft(look.roof, 4), paint, this.outside);
    for (const b of look.painted ?? []) add(box(b), paint, this.outside);
    for (const b of look.trim ?? []) add(box(b), mats.black);
    for (const b of look.chrome ?? []) add(box(b), mats.chrome);
    add(new THREE.BoxGeometry(0.52, 0.11, 0.02).translate(0, ...look.plate), mats.plate);
    for (const side of [1, -1]) {
      const [x, y, z] = look.mirrorAt;
      add(new THREE.BoxGeometry(0.16, 0.11, 0.1).translate(x * side, y, z), paint);
      add(new THREE.BoxGeometry(0.14, 0.09, 0.006).translate(x * side, y, z - 0.051), mats.mirror);
      add(box(look.head, side), mats.head);
      add(box(look.tail, side), mats.tail);
      const lamp = side > 0 ? mats.left : mats.right;
      add(box(look.blinkFront, side), lamp);
      add(box(look.blinkRear, side), lamp);
    }
    const extras = look.extras ?? [], roof = Math.max(...look.roof.map((s) => s[3]));
    if (extras.includes('taxiSign')) {
      add(new THREE.BoxGeometry(0.44, 0.15, 0.14).translate(0, roof + 0.08, -0.2), this.sign, this.outside);
      add(new THREE.BoxGeometry(0.5, 0.03, 0.18).translate(0, roof + 0.01, -0.2), mats.black, this.outside);
    }
    if (extras.includes('rack')) {
      for (const x of [-0.62, 0.62]) add(new THREE.BoxGeometry(0.05, 0.05, 1.9).translate(x, roof + 0.09, -0.85), mats.black, this.outside);
      for (let k = 0; k < 5; k++) add(new THREE.BoxGeometry(1.24, 0.03, 0.06).translate(0, roof + 0.08, -1.7 + k * 0.42), mats.black, this.outside);
    }

    // The tyres stand just proud of the bodywork.
    const R = spec.wheelRadius, wheelAt = Math.max(spec.halfTrack + 0.042, bodyAt(look.body, spec.halfWheelbase)[0] + 0.022 - look.tyre / 2);
    const tyre = new THREE.CylinderGeometry(R, R, look.tyre, 28).rotateZ(Math.PI / 2), hub = new THREE.CylinderGeometry(R * look.rim, R * look.rim, look.tyre + 0.006, 24).rotateZ(Math.PI / 2);
    const spokes = (to: THREE.Object3D) => {
      if (look.steel) {
        // Pressed steel wheel with a chrome cap.
        add(new THREE.CylinderGeometry(R * look.rim * 0.86, R * look.rim * 0.98, look.tyre + 0.02, 24).rotateZ(Math.PI / 2), mats.steel, to).castShadow = false;
        add(new THREE.CylinderGeometry(R * 0.3, R * 0.34, look.tyre + 0.04, 20).rotateZ(Math.PI / 2), mats.chrome, to).castShadow = false;
      }
      for (let s = 0; s < look.spokes; s++) {
        const m = add(new THREE.BoxGeometry(look.tyre + 0.015, R * look.rim * 1.86, 0.045), mats.chrome, to);
        m.rotation.x = (s / look.spokes) * Math.PI;
        m.castShadow = false;
      }
    };
    if (extras.includes('spareWheel')) {
      const spare = new THREE.Group();
      add(tyre.clone(), mats.black, spare);
      add(hub.clone(), mats.dark, spare);
      spokes(spare);
      spare.rotation.y = Math.PI / 2;
      spare.position.set(-0.18, 1.02, look.body[0]![0] - 0.13);
      this.shell.add(spare);
      this.built.push(spare);
    }
    for (let i = 0; i < 4; i++) {
      const left = i % 2 === 0 ? 1 : -1, z = i < 2 ? spec.halfWheelbase : -spec.halfWheelbase;
      // The opening stays under the top of the wing.
      const [half, wing] = bodyAt(look.body, z), open = Math.min(R + 0.07, wing - 0.05 - R - 0.03);
      add(new THREE.CylinderGeometry(open, open, 0.4, 28).rotateZ(Math.PI / 2).translate(left * (half - 0.193), R + 0.03, z), mats.dark).castShadow = false;
      const wheel = new THREE.Group(), spin = new THREE.Group();
      add(tyre.clone(), mats.black, spin);
      add(hub.clone(), mats.dark, spin).castShadow = false;
      spokes(spin);
      wheel.add(spin);
      wheel.position.set(left * wheelAt, R, z);
      this.wheels.push(wheel);
      this.built.push(wheel);
      this.root.add(wheel);
    }
    for (const g of [tyre, hub]) g.dispose();

    // Wheels keep turning as one piece; the body becomes one piece per material.
    for (const group of [this.shell, this.outside, this.interior, ...this.wheels.map((w) => w.children[0]!)]) this.built.push(...joinMeshes(group));

    this.lampAt.set(0, look.head[4] + 0.05, look.head[5] + 0.05);
    this.castShadows();
    this.shade.geometry.dispose();
    this.shade.geometry = shadeGeometry(look.shade);
    this.windscreen.place(look.cabin[0], look.cabin[1]);
    this.cockpit.build(look, car.dial, spec.redlineRpm);
  }

  /** Gives every solid part of the outside a shadow. It stays the shadow of the whole car when you sit inside. */
  private castShadows(): void {
    for (const f of this.followers) f.shadow.remove();
    this.followers = [];
    const take = (group: THREE.Object3D) => group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.castShadow) this.followers.push({ shadow: new Follower(m), group }); });
    take(this.outside);
    for (const w of this.wheels) take(w);
    for (const o of this.shell.children) if ((o as THREE.Mesh).isMesh) take(o);
  }
  /** After everything has moved: the shadows go where the parts are. */
  settle(shown: boolean): void {
    this.root.updateMatrixWorld(true);
    for (const f of this.followers) f.shadow.follow(shown);
  }
  private lampAt = new THREE.Vector3(0, 0.6, 2.2);

  showAll(): void { this.interior.visible = this.outside.visible = true; }
  setCockpit(inside: boolean): void {
    this.interior.visible = inside;
    this.outside.visible = !inside;
  }

  update(car: Vehicle, pos: THREE.Vector3, quat: THREE.Quaternion, dt: number, braking: number): void {
    this.root.position.copy(pos).sub(this.lookDir.set(0, rideHeight(car.spec), 0).applyQuaternion(quat));
    this.root.quaternion.copy(quat);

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
      node.children[0]!.rotation.x = w.spin;
    });

    const on = this.headlightsOn, { mats } = this;
    mats.head.emissiveIntensity = on ? 3 : 0;
    mats.tail.emissiveIntensity = braking > 0.05 ? 3 : on ? 0.55 : 0.1;
    mats.left.emissiveIntensity = this.blink.left ? 5 : 0;
    mats.right.emissiveIntensity = this.blink.right ? 5 : 0;
    this.sign.color.setScalar(0.75 + 0.6 * this.dark);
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

/** The part of a body in front of a line, cut cleanly. */
function from(sections: readonly Section[], z: number): Section[] {
  const k = sections.findIndex((s) => s[0] > z), a = sections[k - 1]!, b = sections[k]!, t = (z - a[0]) / (b[0] - a[0]);
  return [[z, lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)], ...sections.slice(k)];
}
/** Half width and top of a body at a place along it. */
function bodyAt(sections: readonly Section[], z: number): [number, number] {
  const k = Math.max(1, sections.findIndex((s) => s[0] > z)), a = sections[k - 1]!, b = sections[k]!, t = clamp((z - a[0]) / (b[0] - a[0]), 0, 1);
  return [lerp(a[1], b[1], t), lerp(a[3], b[3], t)];
}
function taxiSign(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#ffc928';
  c.fillRect(0, 0, 256, 96);
  c.fillStyle = '#141414';
  c.font = '800 78px Arial, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('TAXI', 128, 52);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
