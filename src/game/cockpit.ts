import * as THREE from 'three';
import type { CarLook } from '../sim/car/garage.ts';
import { clamp } from '../sim/core/maths.ts';
import { patched } from './air.ts';
import { cabinMaterial } from './carMaterials.ts';
import { model } from './models.ts';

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

/** The middle of the steering wheel and how far it leans back, as in art/pack.py. */
const HUB = [0.36, 0.9, 0.42] as const, LEAN = 0.42;

/** The cabin from the driver's seat: a modelled interior with working dials, or a plain dashboard with a small screen. */
export class Cockpit {
  readonly root = new THREE.Group();
  /** What only makes sense from the driver's seat: lit faces, needles, screens. */
  readonly instruments = new THREE.Group();
  light: DialLight = 'amber';
  readonly material = cabinMaterial();
  private detailed = new THREE.Group();
  private plain = new THREE.Group();
  private built: THREE.Object3D[] = [];
  private rim = new THREE.Group();
  private needles: THREE.Object3D[] = [];
  private black = patched(new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.8 }), 'plain');
  private screens = { face: panel(1024, 512), middle: panel(256, 256), radio: panel(1024, 532), plain: panel(512, 192) };
  private screen = (t: THREE.Texture | null, color = 0xffffff) => new THREE.MeshBasicMaterial({ map: t, color, toneMapped: false });
  private mats = { face: this.screen(this.screens.face.texture), middle: this.screen(this.screens.middle.texture), radio: this.screen(this.screens.radio.texture), plain: this.screen(this.screens.plain.texture), needle: this.screen(blank(), 0xff5a30) };
  private shown = { face: '', middle: '', radio: '', plain: '' };
  private dial = 260;
  private revs = 8;
  private red = 6.5;

  constructor() {
    this.root.add(this.detailed, this.plain);
    this.detailed.add(this.instruments);
    const put = (g: THREE.BufferGeometry, x: number, y: number, z: number) => { const m = new THREE.Mesh(g, this.black); m.position.set(x, y, z); this.plain.add(m); return m; };
    put(new THREE.BoxGeometry(1.5, 0.2, 0.5), 0, 0.87, 0.82);
    put(new THREE.BoxGeometry(1.5, 0.3, 0.1), 0, 0.72, 0.6);
    put(new THREE.BoxGeometry(0.34, 0.03, 0.24), 0.36, 1.005, 0.64);
    this.plain.add(flat(0.29, 0.109, this.mats.plain, 0.36, 0.938, 0.53, 0.25));
    // Dials under the hood: both faces share one picture, the rev counter on its left half and the speedometer on its right.
    for (const [k, x] of [[0, 0.445], [1, 0.275]] as const) {
      const face = new THREE.Mesh(new THREE.CircleGeometry(0.0665, 48), this.mats.face), uv = face.geometry.getAttribute('uv'), needle = new THREE.Group();
      for (let q = 0; q < uv.count; q++) uv.setX(q, uv.getX(q) / 2 + k * 0.5);
      const hand = new THREE.BufferGeometry();
      hand.setAttribute('position', new THREE.Float32BufferAttribute([-0.0019, -0.011, 0, 0.0019, -0.011, 0, 0.0007, 0.056, 0, -0.0007, 0.056, 0], 3));
      hand.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(8), 2));
      hand.setIndex([0, 1, 2, 0, 2, 3]);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0095, 0.005, 24).rotateX(Math.PI / 2), this.black);
      needle.add(new THREE.Mesh(hand, this.mats.needle), cap);
      for (const [o, z] of [[face, 0.001], [needle, 0.005]] as const) { o.position.set(x, 0.938, 0.566); o.rotation.set(-0.28, Math.PI, 0, 'YXZ'); o.translateZ(z); }
      this.instruments.add(face, needle);
      this.needles.push(needle);
    }
    this.instruments.add(flat(0.044, 0.044, this.mats.middle, 0.36, 0.93, 0.5655, 0.28));
    this.radio = flat(0.25, 0.13, this.mats.radio, 0, 0.992, 0.575, 0.16);
    this.instruments.add(this.radio);
    this.detail(true);
  }
  private radio: THREE.Mesh;

  /** Turns to the plain dashboard or back. */
  detail(on: boolean): void { this.detailed.visible = on; this.plain.visible = !on; }

  /** Fits the cabin to a car. `dial` is the last number on its speedometer in km/h, `redline` where the red starts on the rev counter. */
  build(name: string, look: CarLook, dial: number, redline: number): void {
    for (const o of this.built) o.removeFromParent();
    this.dial = dial;
    this.red = Math.round(redline / 500) / 2;
    this.revs = Math.ceil(redline / 1000 + 1);
    this.shown.face = '';
    const c = look.colours, { own } = this.material, parts = model(`${name}.cabin`).parts, [up, ahead] = look.cabin;
    own.dash.setHex(c.trim);
    own.soft.setHex(c.soft);
    own.accent.setHex(c.accent);
    own.wood.value = c.wood ? 1 : 0;
    for (const g of [this.instruments, this.plain]) g.position.set(0, up, ahead);
    const cabin = new THREE.Mesh(parts.get('cabin0')!.geometry, this.material), column = new THREE.Mesh(parts.get('column0')!.geometry, this.material), mount = new THREE.Group();
    this.rim = new THREE.Group();
    this.rim.add(new THREE.Mesh(parts.get('wheel0')!.geometry, this.material));
    mount.add(this.rim, column);
    mount.position.set(HUB[0], HUB[1] + up, HUB[2] + ahead);
    mount.rotation.x = LEAN;
    this.detailed.add(cabin);
    this.root.add(mount);
    this.built = [cabin, mount];
    // Older cars have the radio in the dash, newer ones a screen on top of it.
    const old = c.wood || name === 'offroad', { ctx, texture } = this.screens.radio, tall = old ? 420 : 532;
    if (ctx.canvas.height !== tall) { ctx.canvas.height = tall; texture.dispose(); }
    this.shown.radio = '';
    this.radio.position.set(0, old ? 0.872 : 0.992, old ? 0.517 : 0.575);
    this.radio.rotation.set(old ? -0.12 : -0.16, Math.PI, 0, 'YXZ');
    this.radio.scale.y = old ? 0.8 : 1;
    this.radio.translateZ(old ? 0.0078 : 0.0068);
    this.root.traverse((o) => { o.renderOrder = -20; });
  }

  /** Last number on the speedometer in this unit. */
  top(unit: string): number { return unit === 'mph' ? Math.round((this.dial * 0.625) / 20) * 20 : this.dial; }
  /** Last number on the rev counter, in turns per minute. */
  get topRpm(): number { return this.revs * 1000; }

  /** Seen from outside only the steering wheel matters. */
  turn(steer: number): void { this.rim.rotation.z = steer * 5; }

  /** `dark` is 0 by day and 1 at night. */
  update(s: CockpitState, dark: number): void {
    this.material.own.glow.value = dark * 0.07;
    this.turn(s.steer);
    if (!this.detailed.visible) return this.drawPlain(s);
    [s.rpm, s.speed].forEach((v, k) => { const n = this.needles[k]; if (n) n.rotation.z = -(START + clamp(v, 0, 1.03) * SWEEP); });
    // The numbers read by daylight; at night only the light behind them is left.
    this.drawFaces(s.unit, dark > 0.5);
    this.drawMiddle(s);
    this.drawRadio(s);
    const bright = 0.55 - 0.24 * dark;
    this.mats.face.color.setScalar(bright);
    this.mats.middle.color.setScalar(bright);
    this.mats.needle.color.setRGB(1, 0.1, 0.03).multiplyScalar(bright * 1.6);
    this.mats.radio.color.setScalar((s.radioOn ? 1 : 0.5) * bright);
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
    const key = [s.station, s.line, s.colour, s.radioOn, s.clock].join('|');
    if (key === this.shown.radio) return;
    this.shown.radio = key;
    const { ctx: c, texture } = this.screens.radio, h = c.canvas.height, on = s.radioOn;
    const back = c.createLinearGradient(0, 0, 1024, h);
    back.addColorStop(0, '#0b0f14');
    back.addColorStop(1, '#151b23');
    c.fillStyle = back;
    c.fillRect(0, 0, 1024, h);
    // The station's card with its colour and first letters.
    const size = h - 196, top = 104;
    c.fillStyle = on ? s.colour : '#39424d';
    c.beginPath();
    c.roundRect(48, top, size, size, 28);
    c.fill();
    c.fillStyle = 'rgb(0 0 0 / 0.22)';
    c.beginPath();
    c.roundRect(48, top + size * 0.62, size, size * 0.38, [0, 0, 28, 28]);
    c.fill();
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `700 ${size * 0.36}px ${FONT}`;
    c.fillText(s.station.split(/\s+/).map((w) => w[0] ?? '').join('').slice(0, 2).toUpperCase(), 48 + size / 2, top + size * 0.34);
    // Bars like those of a sound meter; they change with every new line of text.
    let seed = 7;
    for (const ch of s.station + s.line + s.clock) seed = (seed * 31 + ch.charCodeAt(0)) % 9973;
    for (let k = 0; k < 9; k++) { seed = (seed * 137 + 59) % 9973; const b = on ? 10 + (seed / 9973) * size * 0.24 : 4; c.fillRect(48 + size * 0.16 + k * size * 0.08, top + size * 0.93 - b, size * 0.045, b); }
    const x = 48 + size + 44, wide = 1024 - x - 40;
    c.textAlign = 'left';
    c.fillStyle = '#f2f6fa';
    c.font = `600 74px ${FONT}`;
    c.fillText(s.station, x, top + size * 0.28, wide);
    c.fillStyle = '#93a4b3';
    c.font = `44px ${FONT}`;
    c.fillText(s.line, x, top + size * 0.56, wide);
    c.fillStyle = 'rgb(255 255 255 / 0.12)';
    c.fillRect(x, top + size * 0.82, wide, 8);
    c.fillStyle = on ? s.colour : '#39424d';
    c.fillRect(x, top + size * 0.82, wide * 0.36, 8);
    c.fillStyle = '#c9d4de';
    c.font = `600 40px ${FONT}`;
    c.fillText('Radio', 48, 52);
    c.textAlign = 'right';
    c.fillText(s.clock, 984, 52);
    c.fillStyle = '#5d6b78';
    c.textAlign = 'left';
    c.font = `32px ${FONT}`;
    ['Presets', 'My music', 'Search', 'Sound'].forEach((t, k) => c.fillText(t, 60 + k * 240, h - 44));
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

/** A lit screen that faces the driver and leans back a little. */
function flat(w: number, h: number, m: THREE.Material, x: number, y: number, z: number, tilt: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  mesh.position.set(x, y, z);
  mesh.rotation.set(-tilt, Math.PI, 0, 'YXZ');
  mesh.translateZ(0.002);
  return mesh;
}
/** One white dot, so a plain colour uses the same shader as the screens. */
function blank(): THREE.Texture {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}
