import * as THREE from 'three';
import type { CarLook } from '../sim/car/garage.ts';
import { clamp } from '../sim/core/maths.ts';
import { loft } from './loft.ts';
import { joinMeshes } from './merge.ts';

export interface CockpitState {
  /** 0..1 of the dial. */
  speed: number; rpm: number;
  speedText: string; unit: string; gear: string; clock: string; cruise: string;
  /** What the radio display says. */
  station: string; line: string; colour: string; radioOn: boolean;
  left: boolean; right: boolean; lights: boolean;
  steer: number; throttle: number; brake: number;
}
/** Colours of the instrument light. */
export const DIAL_LIGHTS = { amber: '#ffb454', white: '#e8f0ff', red: '#ff5a4a', green: '#7dff9a', blue: '#6fb8ff' } as const;
export type DialLight = keyof typeof DIAL_LIGHTS;

const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const FONT = '"Segoe UI", system-ui, sans-serif';
/** Dials start at the bottom left and end at the bottom right, like a clock from 7:30 to 4:30. */
const SWEEP = 1.5 * Math.PI, START = -0.75 * Math.PI;

function panel(w: number, h: number): { ctx: CanvasRenderingContext2D; texture: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { ctx: canvas.getContext('2d')!, texture };
}

/** The cabin from the driver's seat. Has a detailed version with working dials and a plain one with a small screen. */
export class Cockpit {
  readonly root = new THREE.Group();
  light: DialLight = 'amber';
  private detailed = new THREE.Group();
  private plain = new THREE.Group();
  private built: THREE.Object3D[] = [];
  private rim = new THREE.Group();
  private needles: THREE.Object3D[] = [];
  private pedals: THREE.Object3D[] = [];
  private standard = (color: number, roughness: number, glow = 0) => new THREE.MeshStandardMaterial({ color, roughness, emissive: glow });
  private trim = this.standard(0x23262b, 0.9, 0x0d0a08);
  private soft = this.standard(0x3a322c, 0.95, 0x0c0805);
  private accent = this.standard(0xb8bcc2, 0.4, 0x080706);
  private black = this.standard(0x0c0d0f, 0.6, 0x040303);
  private mirror = new THREE.MeshStandardMaterial({ color: 0xa9bac6, metalness: 0.9, roughness: 0.12 });
  private screens = { face: panel(1024, 512), middle: panel(256, 256), radio: panel(512, 176), plain: panel(512, 192) };
  private screen = (t: THREE.Texture | null, color = 0xffffff) => new THREE.MeshBasicMaterial({ map: t, color, toneMapped: false });
  private mats = { face: this.screen(this.screens.face.texture), middle: this.screen(this.screens.middle.texture), radio: this.screen(this.screens.radio.texture), plain: this.screen(this.screens.plain.texture), needle: this.screen(blank(), 0xff5a30) };
  private shown = { face: '', middle: '', radio: '', plain: '' };
  private dial = 260;
  private revs = 8;
  private red = 6.5;

  constructor() { this.root.add(this.detailed, this.plain); this.detail(true); }

  /** Materials that take light, so the car can give them street lamps. */
  get lit(): THREE.MeshStandardMaterial[] { return [this.trim, this.soft, this.accent, this.black, this.mirror]; }

  detail(on: boolean): void { this.detailed.visible = on; this.plain.visible = !on; }

  /** Fits the cabin to a car. `dial` is the last number on its speedometer in km/h, `redline` where the red starts on the rev counter. */
  build(look: CarLook, dial: number, redline: number): void {
    for (const o of this.built) { o.removeFromParent(); o.traverse((q) => (q as THREE.Mesh).geometry?.dispose()); }
    this.built = [];
    this.needles = [];
    this.pedals = [];
    this.dial = dial;
    this.red = Math.round(redline / 500) / 2;
    this.revs = Math.ceil(redline / 1000 + 1);
    this.shown.face = '';
    const c = look.colours;
    this.trim.color.setHex(c.trim);
    this.soft.color.setHex(c.soft);
    this.accent.color.setHex(c.wood ? 0x5a3218 : c.accent);
    this.root.position.set(0, look.cabin[0], look.cabin[1]);
    const put = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D = this.root): THREE.Mesh => {
      const mesh = new THREE.Mesh(g, m);
      to.add(mesh);
      if (to === this.root || to === this.detailed || to === this.plain) this.built.push(mesh);
      return mesh;
    };
    const { trim, soft, accent, black, detailed, plain } = this;

    // Shared: roof, pillars, doors, mirror.
    for (const x of [-1, 1]) {
      put(box(0.09, 0.2, 2, x * 0.79, 0.88, -0.3), soft);
      const pillar = put(new THREE.BoxGeometry(0.055, 1.1, 0.06), trim);
      pillar.position.set(x * 0.67, 1.17, 0.7);
      pillar.rotation.set(-0.98, 0, x * 0.14);
    }
    put(box(1.3, 0.05, 1.45, 0, 1.44, -0.4), soft);
    put(box(1.24, 0.05, 0.07, 0, 1.42, 0.33), trim);
    put(new THREE.CapsuleGeometry(0.03, 0.16, 4, 10).rotateZ(Math.PI / 2).translate(0, 1.33, 0.4), black);
    put(box(0.18, 0.04, 0.004, 0, 1.33, 0.368), this.mirror);

    // Plain: a flat dashboard with one small screen.
    put(box(1.5, 0.2, 0.5, 0, 0.87, 0.82), trim, plain);
    put(box(1.5, 0.3, 0.1, 0, 0.72, 0.6), trim, plain);
    put(box(0.3, 0.2, 0.8, 0, 0.62, 0.2), trim, plain);
    put(box(0.34, 0.03, 0.24, 0.36, 1.005, 0.64), trim, plain);
    const flat = (w: number, h: number, m: THREE.Material, x: number, y: number, z: number, tilt: number, to: THREE.Object3D) => {
      const mesh = put(new THREE.PlaneGeometry(w, h), m, to);
      mesh.position.set(x, y, z);
      mesh.rotation.set(-tilt, Math.PI, 0, 'YXZ');
      return mesh;
    };
    flat(0.29, 0.109, this.mats.plain, 0.36, 0.938, 0.53, 0.25, plain);

    // Detailed: a rounded dashboard, dials under a hood, a console with the radio, vents, seats, doors and pedals.
    const across = (g: THREE.BufferGeometry) => g.rotateY(Math.PI / 2);
    put(across(loft([[-0.78, 0.2, 0.74, 0.93], [-0.74, 0.25, 0.7, 0.965], [0.74, 0.25, 0.7, 0.965], [0.78, 0.2, 0.74, 0.93]], 3.4)).translate(0, 0, 0.83), trim, detailed);
    put(across(loft([[-0.76, 0.07, 0.62, 0.8], [0.76, 0.07, 0.62, 0.8]], 4)).translate(0, 0, 0.61), soft, detailed);
    // A strip of metal or wood along the dash, either side of the console.
    put(box(0.5, 0.045, 0.02, -0.45, 0.835, 0.578), accent, detailed);
    // Hood over the instruments, open towards the driver.
    put(new THREE.CylinderGeometry(0.175, 0.185, 0.2, 24, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).scale(1, 0.62, 1).translate(0.36, 0.925, 0.6), trim, detailed);
    put(box(0.37, 0.15, 0.02, 0, 0, 0).rotateX(0.28).translate(0.36, 0.93, 0.588), black, detailed);
    for (const [k, x] of [[0, 0.445], [1, 0.275]] as const) {
      const ring = put(new THREE.TorusGeometry(0.069, 0.004, 8, 32), accent, detailed);
      const face = put(new THREE.CircleGeometry(0.068, 32), this.mats.face, detailed), uv = face.geometry.getAttribute('uv');
      // Both faces share one picture: rev counter on the left half, speedometer on the right half.
      for (let q = 0; q < uv.count; q++) uv.setX(q, uv.getX(q) / 2 + k * 0.5);
      const needle = new THREE.Group();
      needle.add(new THREE.Mesh(new THREE.BoxGeometry(0.0032, 0.062, 0.001).translate(0, 0.022, 0), this.mats.needle), new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.004, 14).rotateX(Math.PI / 2), black));
      for (const [o, z] of [[ring, 0], [face, 0.001], [needle, 0.004]] as const) {
        o.position.set(x, 0.938, 0.566);
        o.rotation.set(-0.28, Math.PI, 0, 'YXZ');
        if (z) o.translateZ(z);
      }
      detailed.add(needle);
      this.built.push(needle);
      this.needles.push(needle);
    }
    flat(0.05, 0.05, this.mats.middle, 0.36, 0.927, 0.555, 0.28, detailed);

    // Console: vents, radio with knobs and keys, gear lever, handbrake.
    put(box(0.32, 0.36, 0.1, 0, 0.755, 0.6), trim, detailed);
    put(box(0.3, 0.2, 0.02, 0, 0.83, 0.548), black, detailed);
    flat(0.2, 0.069, this.mats.radio, 0, 0.882, 0.5355, 0.06, detailed);
    for (const x of [-0.125, 0.125]) put(new THREE.CylinderGeometry(0.017, 0.019, 0.02, 18).rotateX(Math.PI / 2).translate(x, 0.882, 0.53), accent, detailed);
    for (let k = 0; k < 6; k++) put(box(0.028, 0.014, 0.012, -0.0875 + k * 0.035, 0.829, 0.534), accent, detailed);
    for (const [x, y, z] of [[-0.68, 0.905, 0.572], [-0.07, 0.782, 0.54], [0.07, 0.782, 0.54], [0.68, 0.905, 0.572]] as const) {
      put(box(0.12, 0.052, 0.02, x, y, z), black, detailed);
      for (let k = 0; k < 3; k++) put(box(0.112, 0.004, 0.012, x, y - 0.015 + k * 0.015, z - 0.011), accent, detailed);
    }
    put(box(1.56, 0.03, 2, 0, 0.4, 0), soft, detailed);
    put(box(1.56, 0.45, 0.03, 0, 0.6, 0.92), black, detailed);
    put(box(0.26, 0.2, 1.1, 0, 0.56, 0.05), trim, detailed);
    put(new THREE.CylinderGeometry(0.045, 0.06, 0.05, 16).translate(0, 0.68, 0.24), soft, detailed);
    put(new THREE.CylinderGeometry(0.007, 0.009, 0.13, 8).translate(0, 0.76, 0.24), accent, detailed);
    put(new THREE.SphereGeometry(0.026, 14, 10).translate(0, 0.83, 0.24), black, detailed);
    put(box(0.03, 0.03, 0.22, 0.075, 0.7, -0.05), black, detailed);

    for (const x of [-1, 1]) {
      // Door panels with an arm rest, a handle and a speaker; a visor above.
      put(box(0.05, 0.42, 1.25, x * 0.755, 0.66, -0.05), trim, detailed);
      put(box(0.07, 0.05, 0.5, x * 0.725, 0.72, -0.02), soft, detailed);
      put(box(0.02, 0.02, 0.12, x * 0.722, 0.8, 0.22), accent, detailed);
      put(new THREE.CylinderGeometry(0.07, 0.07, 0.012, 20).rotateZ(Math.PI / 2).translate(x * 0.727, 0.56, 0.35), black, detailed);
      put(box(0.42, 0.012, 0.15, x * 0.34, 1.4, 0.24), soft, detailed);
      // Seats.
      put(loft([[-0.32, 0.22, 0.4, 0.58], [-0.2, 0.25, 0.38, 0.6], [0.16, 0.25, 0.4, 0.62], [0.22, 0.2, 0.44, 0.6]], 4).translate(x * 0.38, 0, -0.1), soft, detailed);
      const back = put(loft([[0, 0.23, -0.09, 0.07], [0.5, 0.22, -0.08, 0.06], [0.58, 0.16, -0.06, 0.05]], 4).rotateX(-Math.PI / 2), soft, detailed);
      back.position.set(x * 0.38, 0.55, -0.42);
      back.rotation.x = -0.22;
    }
    for (const [k, x] of [[0, 0.28], [1, 0.42]] as const) {
      const pedal = put(box(0.06, 0.1, 0.015, 0, -0.05, 0), black, detailed);
      pedal.position.set(x, 0.5, 0.62);
      this.pedals[k] = pedal;
    }

    // The steering wheel is in both.
    this.rim = new THREE.Group();
    const part = (g: THREE.BufferGeometry, m: THREE.Material) => this.rim.add(new THREE.Mesh(g, m));
    part(new THREE.TorusGeometry(0.175, 0.0155, 12, 40), black);
    for (const a of c.wood ? [0, Math.PI, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45] : [0, Math.PI, -Math.PI / 2]) part(box(0.13, 0.03, 0.014, 0.1, 0, 0).rotateZ(a), c.wood ? black : accent);
    part(new THREE.CylinderGeometry(0.052, 0.058, 0.035, 24).rotateX(Math.PI / 2), black);
    part(new THREE.TorusGeometry(0.03, 0.003, 6, 24).translate(0, 0, -0.018), accent);
    const mount = new THREE.Group();
    mount.position.set(0.36, 0.9, 0.42);
    mount.rotation.x = 0.42;
    const stalks = new THREE.Mesh(box(0.34, 0.012, 0.014, 0, 0.03, 0.05), black);
    mount.add(this.rim, stalks, new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.24, 12).rotateX(Math.PI / 2).translate(0, 0, 0.13), trim));
    this.root.add(mount);
    this.built.push(mount);
    this.built.push(...joinMeshes(this.root), ...joinMeshes(plain), ...joinMeshes(detailed, new Set(this.pedals)));
    joinMeshes(this.rim);
    joinMeshes(mount);
  }

  /** Last number on the speedometer in this unit. */
  top(unit: string): number { return unit === 'mph' ? Math.round((this.dial * 0.625) / 20) * 20 : this.dial; }
  /** Last number on the rev counter, in turns per minute. */
  get topRpm(): number { return this.revs * 1000; }

  /** `dark` is 0 by day and 1 at night. */
  update(s: CockpitState, dark: number): void {
    for (const m of this.lit) m.emissiveIntensity = dark;
    this.rim.rotation.z = s.steer * 5;
    if (!this.detailed.visible) return this.drawPlain(s);
    [s.rpm, s.speed].forEach((v, k) => { const n = this.needles[k]; if (n) n.rotation.z = -(START + clamp(v, 0, 1.03) * SWEEP); });
    this.pedals.forEach((p, k) => { p.rotation.x = 0.5 - (k ? s.brake : s.throttle) * 0.35; });
    // White faces read by daylight; at night only the light behind the numbers is left.
    this.drawFaces(s.unit, dark > 0.5);
    this.drawMiddle(s);
    this.drawRadio(s);
    this.mats.radio.color.setScalar(s.radioOn ? 0.75 + 0.25 * dark : 0.35);
  }

  private drawFaces(unit: string, dark: boolean): void {
    const key = `${unit}|${dark}|${this.light}|${this.dial}|${this.revs}`;
    if (key === this.shown.face) return;
    this.shown.face = key;
    const { ctx: c, texture } = this.screens.face, glow = DIAL_LIGHTS[this.light], top = this.top(unit);
    c.fillStyle = '#07080a';
    c.fillRect(0, 0, 1024, 512);
    const face = (cx: number, last: number, big: number, small: number, label: string, red: number, text: (v: number) => string) => {
      c.save();
      c.translate(cx, 256);
      c.lineCap = 'round';
      for (let v = 0; v <= last + 1e-6; v += small) {
        const a = START + (v / last) * SWEEP, major = Math.abs(v / big - Math.round(v / big)) < 1e-6, r1 = major ? 188 : 206;
        c.strokeStyle = v >= red ? '#ff3b28' : dark ? glow : '#e9edf2';
        c.lineWidth = major ? 9 : 4;
        c.beginPath();
        c.moveTo(Math.sin(a) * r1, -Math.cos(a) * r1);
        c.lineTo(Math.sin(a) * 230, -Math.cos(a) * 230);
        c.stroke();
        if (!major) continue;
        c.fillStyle = dark ? glow : '#e9edf2';
        c.font = `600 46px ${FONT}`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(text(v), Math.sin(a) * 146, -Math.cos(a) * 146);
      }
      c.font = `28px ${FONT}`;
      c.fillStyle = '#9aa3ad';
      c.fillText(label, 0, 92);
      c.restore();
    };
    face(256, this.revs, 1, 0.25, '× 1000 rpm', this.red, (v) => String(Math.round(v)));
    face(768, top, top > 280 ? 40 : 20, top > 280 ? 10 : 5, unit, Infinity, (v) => (top > 200 && top <= 280 && v % 40 ? '' : String(Math.round(v))));
    texture.needsUpdate = true;
  }

  /** The small display between the dials: gear, clock, indicators, cruise. */
  private drawMiddle(s: CockpitState): void {
    const key = [s.gear, s.clock, s.cruise, s.left, s.right, s.lights, this.light].join('|');
    if (key === this.shown.middle) return;
    this.shown.middle = key;
    const { ctx: c, texture } = this.screens.middle, glow = DIAL_LIGHTS[this.light];
    c.fillStyle = '#050607';
    c.fillRect(0, 0, 256, 256);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = glow;
    c.font = `700 92px ${FONT}`;
    c.fillText(s.gear, 128, 122);
    c.font = `40px ${FONT}`;
    c.fillText(s.clock, 128, 220);
    c.font = `600 34px ${FONT}`;
    if (s.cruise) { c.fillStyle = '#7dff9a'; c.fillText(s.cruise, 128, 176); }
    for (const [on, x, way] of [[s.left, 40, -1], [s.right, 216, 1]] as const) {
      c.fillStyle = on ? '#4dff6a' : '#1a201c';
      c.beginPath();
      c.moveTo(x + way * 26, 36);
      c.lineTo(x - way * 10, 10);
      c.lineTo(x - way * 10, 62);
      c.fill();
    }
    if (s.lights) { c.fillStyle = '#5cc8ff'; c.beginPath(); c.arc(128, 36, 13, 0, 7); c.fill(); }
    texture.needsUpdate = true;
  }

  private drawRadio(s: CockpitState): void {
    const key = [s.station, s.line, s.colour, s.radioOn].join('|');
    if (key === this.shown.radio) return;
    this.shown.radio = key;
    const { ctx: c, texture } = this.screens.radio;
    c.fillStyle = '#0a1014';
    c.fillRect(0, 0, 512, 176);
    c.fillStyle = s.radioOn ? s.colour : '#5c6570';
    c.fillRect(0, 0, 14, 176);
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillStyle = '#d9f3ff';
    c.font = `600 58px ${FONT}`;
    c.fillText(s.station, 38, 62, 452);
    c.fillStyle = '#8fb4c4';
    c.font = `38px ${FONT}`;
    c.fillText(s.line, 38, 130, 452);
    texture.needsUpdate = true;
  }

  private drawPlain(s: CockpitState): void {
    const line = s.line && s.radioOn ? `${s.station} · ${s.line}` : s.station, glow = DIAL_LIGHTS[this.light], key = [s.speedText, s.unit, s.gear, line, glow].join('|');
    if (key === this.shown.plain) return;
    this.shown.plain = key;
    const { ctx: c, texture } = this.screens.plain;
    c.textBaseline = 'alphabetic';
    c.fillStyle = '#07090c';
    c.fillRect(0, 0, 512, 192);
    c.fillStyle = glow;
    c.font = `600 100px ${FONT}`;
    c.textAlign = 'right';
    c.fillText(s.speedText, 250, 108);
    c.font = `32px ${FONT}`;
    c.textAlign = 'left';
    c.fillText(s.unit, 270, 106);
    c.fillText(s.gear, 440, 106);
    c.font = `30px ${FONT}`;
    c.fillText(line, 28, 166, 456);
    texture.needsUpdate = true;
  }
}

/** One white dot, so a plain colour uses the same shader as the screens. */
function blank(): THREE.Texture {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}
