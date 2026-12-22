import * as THREE from 'three';
import type { Vehicle } from './vehicle.ts';
import { clamp, ease, lerp } from '../sim/core/maths.ts';

/** z along the car, half width, bottom, top, and how much the top narrows. */
type Section = [z: number, w: number, bottom: number, top: number, taper?: number];

/** Skins a closed shape over rounded cross-sections. */
function loft(sections: Section[], round = 5, ring = 28): THREE.BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  const pow = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / round);
  for (const [z, w, b, t, taper = 1] of sections) {
    for (let i = 0; i < ring; i++) {
      const a = (i / ring) * Math.PI * 2;
      const v = pow(Math.sin(a));
      pos.push(pow(Math.cos(a)) * w * lerp(1, taper, (v + 1) / 2), (b + t) / 2 + (v * (t - b)) / 2, z);
    }
  }
  const n = sections.length;
  for (let s = 0; s < n - 1; s++) {
    for (let i = 0; i < ring; i++) {
      const j = (i + 1) % ring;
      const a = s * ring + i, b = s * ring + j, c = a + ring, d = b + ring;
      index.push(a, b, c, b, d, c);
    }
  }
  for (const s of [0, n - 1]) {
    const centre = pos.length / 3;
    pos.push(0, (sections[s]![2] + sections[s]![3]) / 2, sections[s]![0]);
    for (let i = 0; i < ring; i++) {
      const j = (i + 1) % ring;
      if (s === 0) index.push(centre, s * ring + j, s * ring + i); else index.push(centre, s * ring + i, s * ring + j);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z);

export class CarModel {
  readonly root = new THREE.Group();
  readonly dash: DashScreen;
  headlightsOn = true;
  private shell = new THREE.Group();
  private outside = new THREE.Group();
  private interior = new THREE.Group();
  private wheels: THREE.Group[] = [];
  private rim = new THREE.Group();
  private beams: THREE.SpotLight[] = [];
  private headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d6, emissiveIntensity: 0 });
  private tailMat = new THREE.MeshStandardMaterial({ color: 0x7d0d0d, emissive: 0xff1a12, emissiveIntensity: 0.2, roughness: 0.3 });
  private lean = { pitch: 0, roll: 0, speed: 0, side: 0 };
  /** Physics body centre height when standing still. */
  private static readonly RIDE = 0.713;

  constructor(scene: THREE.Scene) {
    const paint = new THREE.MeshPhysicalMaterial({ color: 0x9c1f24, metalness: 0.35, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.06 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x0b1016, metalness: 0, roughness: 0.05, clearcoat: 1 });
    const black = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.75 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xd4d8dc, metalness: 1, roughness: 0.22 });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D = this.shell) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = true;
      to.add(mesh);
      return mesh;
    };

    // From the driver's seat only the bonnet is drawn, otherwise the closed body covers the dashboard.
    add(loft([
      [0.98, 0.905, 0.18, 0.93], [1.15, 0.91, 0.18, 0.92], [1.8, 0.89, 0.2, 0.83], [2.18, 0.82, 0.24, 0.72], [2.3, 0.68, 0.3, 0.62],
    ], 5.5), paint, this.interior);
    add(loft([
      [-2.33, 0.68, 0.36, 0.8], [-2.27, 0.82, 0.28, 0.92], [-1.95, 0.89, 0.21, 0.97], [-1.1, 0.915, 0.18, 0.98],
      [0.7, 0.915, 0.18, 0.95], [1.15, 0.91, 0.18, 0.92], [1.8, 0.89, 0.2, 0.83], [2.18, 0.82, 0.24, 0.72], [2.3, 0.68, 0.3, 0.62],
    ], 5.5), paint, this.outside);
    add(loft([
      [-1.72, 0.66, 0.9, 0.96, 0.95], [-1.0, 0.76, 0.86, 1.36, 0.82], [-0.55, 0.78, 0.86, 1.42, 0.8],
      [0.05, 0.78, 0.86, 1.41, 0.8], [0.4, 0.77, 0.86, 1.32, 0.82], [1.12, 0.7, 0.86, 0.92, 0.95],
    ], 7), glass, this.outside);
    add(loft([[-1.05, 0.56, 1.32, 1.36], [-0.9, 0.62, 1.34, 1.42], [-0.3, 0.63, 1.38, 1.45], [0.18, 0.61, 1.35, 1.42], [0.32, 0.55, 1.33, 1.37]], 4), paint, this.outside);
    for (const x of [-0.9, 0.9]) add(box(0.16, 0.11, 0.1, x * 1.06, 0.99, 0.62), paint);
    add(box(0.66, 0.1, 0.06, 0, 0.45, 2.285), black);
    add(box(1.5, 0.1, 0.1, 0, 0.3, 2.2), black);
    add(box(1.4, 0.12, 0.1, 0, 0.36, -2.28), black);
    add(box(0.52, 0.11, 0.02, 0, 0.62, -2.345), new THREE.MeshStandardMaterial({ color: 0xe9e9e2, roughness: 0.6 }));
    for (const x of [-0.6, 0.6]) {
      add(box(0.34, 0.1, 0.12, x * 0.92, 0.565, 2.235), this.headMat);
      add(box(0.4, 0.12, 0.08, x, 0.79, -2.29), this.tailMat);
    }

    const tyre = new THREE.CylinderGeometry(0.33, 0.33, 0.23, 28).rotateZ(Math.PI / 2);
    const hub = new THREE.CylinderGeometry(0.215, 0.215, 0.236, 20).rotateZ(Math.PI / 2);
    const spoke = new THREE.BoxGeometry(0.245, 0.4, 0.045);
    const arch = new THREE.CylinderGeometry(0.4, 0.4, 0.4, 28).rotateZ(Math.PI / 2);
    const dark = new THREE.MeshStandardMaterial({ color: 0x060708, roughness: 1 });
    for (let i = 0; i < 4; i++) {
      const left = i % 2 === 0 ? 1 : -1;
      const z = i < 2 ? 1.38 : -1.38;
      add(arch.clone().translate(left * 0.722, 0.37, z), dark).castShadow = false;
      const wheel = new THREE.Group();
      const spin = new THREE.Group();
      add(tyre, black, spin);
      add(hub, dark, spin).castShadow = false;
      for (let s = 0; s < 5; s++) {
        const m = add(spoke, chrome, spin);
        m.rotation.x = (s / 5) * Math.PI;
        m.castShadow = false;
      }
      wheel.add(spin);
      wheel.position.set(left * 0.822, 0.33, z);
      this.wheels.push(wheel);
      this.root.add(wheel);
    }

    this.dash = new DashScreen();
    this.buildInterior(black);
    this.shell.add(this.outside, this.interior);
    this.shell.position.y = -0.45; // leans around roughly the axle height
    const pivot = new THREE.Group();
    pivot.position.y = 0.45;
    pivot.add(this.shell);
    this.root.add(pivot);
    this.pivot = pivot;

    for (const x of [-0.6, 0.6]) {
      const beam = new THREE.SpotLight(0xfff0d8, 0, 90, 0.5, 0.65, 1.6);
      beam.position.set(x, 0.66, 2.3);
      beam.target.position.set(x * 1.6, -0.4, 20);
      this.root.add(beam, beam.target);
      this.beams.push(beam);
    }
    scene.add(this.root);
  }
  private pivot: THREE.Group;

  private buildInterior(black: THREE.Material): void {
    const trim = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.9 });
    const soft = new THREE.MeshStandardMaterial({ color: 0x3a322c, roughness: 0.95 });
    const put = (g: THREE.BufferGeometry, m: THREE.Material) => { const mesh = new THREE.Mesh(g, m); this.interior.add(mesh); return mesh; };
    put(box(1.5, 0.2, 0.5, 0, 0.87, 0.82), trim);
    put(box(1.5, 0.3, 0.1, 0, 0.72, 0.6), trim);
    put(box(0.3, 0.2, 0.8, 0, 0.62, 0.2), trim);
    for (const x of [-1, 1]) {
      put(box(0.09, 0.2, 2, x * 0.79, 0.88, -0.3), soft);
      const pillar = put(new THREE.BoxGeometry(0.055, 1.1, 0.06), trim);
      pillar.position.set(x * 0.67, 1.17, 0.7);
      pillar.rotation.x = -0.98;
      pillar.rotation.z = x * 0.14;
    }
    put(box(1.3, 0.05, 1.45, 0, 1.44, -0.4), soft);
    put(box(1.24, 0.05, 0.07, 0, 1.42, 0.33), trim);
    put(box(0.2, 0.055, 0.03, 0, 1.33, 0.4), black);
    put(box(0.34, 0.03, 0.24, 0.36, 1.005, 0.64), trim);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.29, 0.109), new THREE.MeshBasicMaterial({ map: this.dash.texture, toneMapped: false }));
    screen.position.set(0.36, 0.938, 0.53);
    screen.rotation.set(0.25, Math.PI, 0, 'YXZ');
    this.interior.add(screen);

    const wheel = this.rim;
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.017, 10, 36), black));
    wheel.add(new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.035, 0.02), black));
    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.17, 0.02), black);
    lower.position.y = -0.085;
    wheel.add(lower);
    const mount = new THREE.Group();
    mount.position.set(0.36, 0.86, 0.42);
    mount.rotation.set(0.42, 0, 0);
    mount.add(wheel);
    this.interior.add(mount);
  }

  setCockpit(inside: boolean): void {
    this.interior.visible = inside;
    this.outside.visible = !inside;
  }

  update(car: Vehicle, pos: THREE.Vector3, quat: THREE.Quaternion, dt: number, braking: number): void {
    this.root.position.copy(pos);
    this.root.position.y -= CarModel.RIDE;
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

    car.wheels.forEach((w, i) => {
      const node = this.wheels[i]!;
      node.position.y = 0.33 - clamp(w.drop - 0.262, -0.12, 0.12);
      node.rotation.y = w.steer;
      node.children[0]!.rotation.x = w.spin;
    });
    this.rim.rotation.z = car.drive.steerAngle * 5;

    const on = this.headlightsOn;
    this.headMat.emissiveIntensity = on ? 3 : 0;
    for (const b of this.beams) b.intensity = on ? 110 : 0;
    this.tailMat.emissiveIntensity = braking > 0.05 ? 3.5 : on ? 0.9 : 0.15;
  }
}

/** The little screen in the dashboard, drawn on a canvas. The radio uses the second line in phase 3. */
export class DashScreen {
  readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private shown = '';

  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 192;
    this.ctx = canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.draw('0', 'km/h', '1', '');
  }

  draw(speed: string, unit: string, gear: string, line: string): void {
    const key = `${speed}|${unit}|${gear}|${line}`;
    if (key === this.shown) return;
    this.shown = key;
    const c = this.ctx;
    c.fillStyle = '#07090c';
    c.fillRect(0, 0, 512, 192);
    c.fillStyle = '#ffd9a0';
    c.font = '600 100px "Segoe UI", system-ui, sans-serif';
    c.textAlign = 'right';
    c.fillText(speed, 250, 108);
    c.font = '32px "Segoe UI", system-ui, sans-serif';
    c.textAlign = 'left';
    c.fillStyle = '#b98f58';
    c.fillText(unit, 270, 106);
    c.fillText(gear, 440, 106);
    c.fillStyle = '#ffd9a0';
    c.font = '30px "Segoe UI", system-ui, sans-serif';
    c.fillText(line, 28, 166, 456);
    this.texture.needsUpdate = true;
  }
}
