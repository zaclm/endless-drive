import * as THREE from 'three';
import { CAST } from '../sim/cast/cast.ts';
import { Memory } from '../sim/cast/memory.ts';
import { findPlaces, type Places } from '../sim/cast/neighbourhood.ts';
import { PLACES } from '../sim/cast/places.ts';
import type { PlaceName } from '../sim/cast/soul.ts';
import { Town, type Actor } from '../sim/cast/town.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import type { Viewer } from '../sim/traffic/traffic.ts';
import { KERB } from '../sim/world/blocks.ts';
import type { Sign } from '../sim/world/city.ts';
import type { RoadMap } from '../sim/world/roads.ts';
import { patched } from './air.ts';
import { propMaterial } from './cityMaterials.ts';
import { InstancePool, STRIDE } from './instancePool.ts';
import { NOT_MIRRORED } from './mirror.ts';
import { loadBundle, people, props } from './models.ts';
import { gesture, personMaterial, posture } from './personModel.ts';
import { shadeMaterial } from './propModels.ts';

/** Up to here they are drawn with face and fingers, then simpler, then as a few strokes. */
const FACE = 15, NEAR = 48, FAR = 240;

/** Draws the fifty, the benches they sit on and the signs over their doors. Only there while the mode is on. */
export class CastWorld {
  town: Town | null = null;
  places: Places | null = null;
  readonly memory: Memory;
  private map: RoadMap | null = null;
  private bodies: InstancePool[][] = [];
  private shadows: InstancePool | null = null;
  private shade: InstancePool | null = null;
  private seats: InstancePool | null = null;
  private signs: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null = null;
  private base = { x: 0, z: 0 };
  private row = new Float32Array(STRIDE);
  private source = { data: this.row, x: 0, z: 0 };
  private loading: Promise<void> | null = null;
  private coats = CAST.map((s) => new THREE.Color(s.ink.coat));
  private scene: THREE.Scene;
  private settings: SettingsRegistry;

  constructor(scene: THREE.Scene, settings: SettingsRegistry) {
    this.scene = scene;
    this.settings = settings;
    settings.register(
      { id: 'cast.on', group: 'Neighbourhood', label: 'The fifty are in town', type: 'toggle', default: false, hint: 'Fifty people with a life of their own around the start of every city. Off: the plain city.' },
      { id: 'cast.chatter', group: 'Neighbourhood', label: 'They talk to each other', type: 'toggle', default: true },
      { id: 'cast.lines', group: 'Neighbourhood', label: 'Show what you overhear', type: 'toggle', default: true },
      { id: 'cast.names', group: 'Neighbourhood', label: 'Names of people you know', type: 'toggle', default: true },
      { id: 'cast.camera', group: 'Neighbourhood', label: 'Camera goes to who you talk to', type: 'toggle', default: true },
      { id: 'cast.way', group: 'Neighbourhood', label: 'Way to the café', type: 'toggle', default: true, hint: 'In the city the small green sign shows the way to Little Rosa instead of the highway.' },
      { id: 'cast.memory', group: 'Neighbourhood', label: 'What they remember', type: 'data', default: '' },
    );
    this.memory = new Memory(settings.str('cast.memory'));
    this.memory.onChange = () => settings.set('cast.memory', this.memory.save());
    settings.bind('cast.chatter', (v) => { if (this.town) this.town.chatty = v as boolean; });
  }
  get on(): boolean { return this.town !== null; }

  /** Reads the figures the first time. The rest of the game goes on meanwhile. */
  load(): Promise<void> {
    return (this.loading ??= loadBundle('./people/cast.bin').then((all) => {
      const named = personMaterial('person-named', { named: true });
      const pool = (g: THREE.BufferGeometry, m: THREE.Material, room: number, casts?: THREE.BufferGeometry) => { const p = new InstancePool(g, m, room, casts ? 'person' : null, casts); p.mesh.visible = false; this.scene.add(p.mesh); return p; };
      this.bodies = CAST.map((s) => [0, 1, 2].map((k) => pool(all.get(`${s.id}${k}`)!, named, 1)));
      const plain = people.get('i2')!.clone();
      this.shadows = pool(plain, personMaterial(), CAST.length, plain);
      this.shadows.mesh.layers.disableAll();
      this.shade = pool(new THREE.PlaneGeometry(0.75, 0.6).rotateX(-Math.PI / 2).translate(0, 0.02, 0), shadeMaterial(), CAST.length);
      this.shade.mesh.layers.set(NOT_MIRRORED);
      const bench = props.get('bench')!.clone();
      this.seats = pool(bench, propMaterial(), CAST.length);
    }).catch((e) => { this.loading = null; throw e; }));
  }

  /** Another city, or the mode is switched on or off. */
  reset(map: RoadMap | null): void {
    this.town = null;
    this.places = null;
    this.map = map;
    this.hide();
    if (!map) return;
    this.places = findPlaces(map);
    this.town = new Town(this.places, this.memory, map.seed);
    this.town.chatty = this.settings.bool('cast.chatter');
    this.hangSigns();
  }
  private hide(): void {
    for (const p of [...this.bodies.flat(), this.shadows, this.shade, this.seats]) if (p) { p.begin(0, 0); p.end({ x: 0, z: 0 }); p.shown = 0; p.hideEmpty(); }
    if (this.signs) { this.scene.remove(this.signs); this.signs.geometry.dispose(); this.signs = null; }
  }

  step(dt: number, viewer: Viewer, hour: number, rain: number, dark: boolean, gaze: { dx: number; dz: number }): void {
    const { town } = this;
    if (!town) return;
    Object.assign(town, { hour, rain, dark, gaze });
    this.memory.minutes += dt / 60;
    town.step(dt, viewer);
  }

  draw(alpha: number, x: number, z: number, origin: { x: number; z: number }, night: number, leftOut: (x: number, z: number) => boolean): void {
    const { town, source, shadows, shade, seats } = this;
    if (this.signs) { this.signs.position.set(this.base.x - origin.x, 0, this.base.z - origin.z); this.signs.material.emissiveIntensity = 0.06 + 0.75 * night; }
    if (!town || !shadows || !shade || !seats) return;
    source.x = x;
    source.z = z;
    for (const p of [shadows, shade, seats]) p.begin(x, z);
    for (const a of town.actors) {
      const pools = this.bodies[a.k]!;
      for (const p of pools) p.begin(x, z);
      if (a.out && !(a.with !== 'player' && town.distance(a) < 12 && leftOut(a.x - origin.x, a.z - origin.z))) this.one(a, alpha, x, z, pools);
      for (const p of pools) p.end(origin);
    }
    for (const p of [shadows, shade, seats]) p.end(origin);
  }
  private one(a: Actor, alpha: number, x: number, z: number, pools: InstancePool[]): void {
    const { row, source } = this, px = a.lastX + (a.x - a.lastX) * alpha - x, pz = a.lastZ + (a.z - a.lastZ) * alpha - z, d = Math.hypot(px, pz);
    if (d > FAR) return;
    const yaw = a.lastYaw + (a.yaw - a.lastYaw) * alpha, size = a.soul.size ?? 1, cos = Math.cos(yaw), sin = Math.sin(yaw), y = this.map!.heightAt(px + x, pz + z) + KERB;
    const coat = this.coats[a.k]!, t = this.town!.time, beat = t * 8.3 + a.k * 1.7;
    // Whoever speaks moves the lips in syllables, with short breaks between words.
    const talk = a.says ? Math.max(0, Math.sin(beat) * 0.55 + Math.sin(beat * 0.61 + 1) * 0.45) * (Math.sin(beat * 0.23) > -0.75 ? 1 : 0) : 0, nod = a.says ? 0.07 * Math.sin(t * 2.1 + a.k) : 0;
    const smile = a.with ? 0.55 + 0.35 * Math.sin(t * 0.37 + a.k) : 0.12 + 0.1 * (a.k % 4);
    row.set([px, y, pz, cos * size, -sin * size, sin * size, cos * size, size, coat.r, coat.g, coat.b, ((a.walked * 4.33) / size) % (Math.PI * 2), Math.min(1.25, a.v / 1.35), posture(a.sit, talk), gesture(a.head + nod, a.hand, smile)]);
    pools[d < FACE ? 0 : d < NEAR ? 1 : 2]!.add(source, 0, FAR);
    if (d < 60) this.shadows!.add(source, 0, FAR);
    if (d < 70) this.shade!.add(source, 0, FAR);
    // The bench waits there before somebody sits down, and stays as long as they do.
    if (a.doing !== 'sit' || !a.slot) return;
    const at = this.seat(a);
    row.set([at.x - x, y, at.z - z, at.cos, -at.sin, at.sin, at.cos, 1, 1, 1, 1, 0, 0.5, 0, 0]);
    this.seats!.add(source, 0, FAR);
  }
  private seat(a: Actor): { x: number; z: number; cos: number; sin: number } {
    const key = a.slot!, known = this.benches.get(key);
    if (known) return known;
    const strip = this.places![a.place].strip;
    let n = strip.pts[0]!;
    for (const p of strip.pts) if (Math.abs(p.s - key.s) < Math.abs(n.s - key.s)) n = p;
    const k = Math.max(1, strip.pts.findIndex((p) => p.s >= key.s)), p = strip.pts[k - 1]!, q = strip.pts[k]!, t = (key.s - p.s) / (q.s - p.s || 1), yaw = Math.atan2(-n.nx, -n.nz);
    const made = { x: p.x + (q.x - p.x) * t + n.nx * (key.off + 0.03), z: p.z + (q.z - p.z) * t + n.nz * (key.off + 0.03), cos: Math.cos(yaw), sin: Math.sin(yaw) };
    this.benches.set(key, made);
    return made;
  }
  private benches = new WeakMap<object, { x: number; z: number; cos: number; sin: number }>();

  // Signs --------------------------------------------------------------------------------

  private hangSigns(): void {
    const list = (Object.keys(PLACES) as PlaceName[]).filter((n) => (PLACES[n].sign || n === 'wall') && this.places![n].front);
    const pos: number[] = [], uv: number[] = [], normal: number[] = [], index: number[] = [];
    this.base = { x: this.places!.rosa.x, z: this.places!.rosa.z };
    const board = (f: Sign, w: number, h: number, y: number, out: number, tilt: number, [u0, v0, u1, v1]: readonly number[]) => {
      const nx = Math.sin(f.yaw), nz = Math.cos(f.yaw), n = pos.length / 3;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        const right = (a * w * Math.cos(tilt) - b * h * Math.sin(tilt)) / 2, up = (a * w * Math.sin(tilt) + b * h * Math.cos(tilt)) / 2;
        pos.push(f.x - this.base.x + nz * right + nx * out, y + up, f.z - this.base.z - nx * right + nz * out);
        normal.push(nx, 0, nz);
        uv.push(a < 0 ? u0! : u1!, b < 0 ? v0! : v1!);
      }
      index.push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    list.forEach((name) => {
      const f = this.places![name].front!;
      if (name === 'wall') { board(f, 2.3, 2.75, 1.62, 0.04, 0, HERON); return; }
      const k = SIGNED.indexOf(name), row = 1 - ((k + 1) * ROW) / ATLAS;
      // Enzo painted it, and it has never hung straight.
      board(f, f.w * 1.02, (f.w * 1.02) / 5.2, f.y, 0.07, name === 'rosa' ? 0.028 : 0, [0, row, 1024 / ATLAS, row + ROW / ATLAS]);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    this.signs = new THREE.Mesh(g, (this.paint ??= signPaint()));
    this.signs.frustumCulled = false;
    this.scene.add(this.signs);
  }
  private paint: THREE.MeshStandardMaterial | null = null;
}

const ATLAS = 2048, ROW = 196;
const SIGNED = (Object.keys(PLACES) as PlaceName[]).filter((n) => PLACES[n].sign);
/** The part of the picture with the heron on its shutter. */
const HERON = [1056 / ATLAS, 1 - 1184 / ATLAS, 2016 / ATLAS, 1 - 32 / ATLAS] as const;

function signPaint(): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ATLAS;
  const c = canvas.getContext('2d')!;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  SIGNED.forEach((name, k) => {
    const [text, back, ink] = PLACES[name].sign!, y = k * ROW;
    c.fillStyle = back;
    c.fillRect(0, y, 1024, ROW);
    c.strokeStyle = ink;
    c.lineWidth = 5;
    c.strokeRect(16, y + 16, 992, ROW - 32);
    c.fillStyle = ink;
    let size = 112;
    const font = () => { c.font = `${name === 'rosa' || name === 'flowers' ? 'italic ' : ''}700 ${size}px ${name === 'raj' || name === 'garage' ? '"Arial Narrow", Arial, sans-serif' : 'Georgia, serif'}`; };
    font();
    while (c.measureText(text).width > 900 && size > 40) { size -= 4; font(); }
    c.fillText(text, 512, y + ROW / 2 + 6);
  });
  heron(c, 1056, 32, 960, 1152);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return patched(new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.06, roughness: 0.7 }), 'cast-signs');
}

/** One of the nineteen: a grey heron on a white roller shutter, looking down. */
function heron(c: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number): void {
  c.save();
  c.beginPath();
  c.rect(x0, y0, w, h);
  c.clip();
  c.fillStyle = '#d9d6cb';
  c.fillRect(x0, y0, w, h);
  c.translate(x0 + w / 2, y0);
  const shape = (fill: string, path: () => void) => { c.fillStyle = fill; c.beginPath(); path(); c.fill(); }, line = (colour: string, wide: number, path: () => void) => { c.strokeStyle = colour; c.lineWidth = wide; c.lineCap = c.lineJoin = 'round'; c.beginPath(); path(); c.stroke(); };
  // The river that used to be here.
  for (let k = 0; k < 7; k++) line(['#3f7fa3', '#5d9dbd', '#2f6688'][k % 3]!, 9 - k, () => { c.moveTo(-470, 1030 + k * 17); for (let x = -470; x < 480; x += 40) c.quadraticCurveTo(x + 20, 1030 + k * 17 + (((x / 40 + k) & 1) ? 14 : -14), x + 40, 1030 + k * 17); });
  // Legs: the knees bend backwards.
  line('#4a4438', 15, () => { c.moveTo(20, 690); c.lineTo(64, 850); c.lineTo(30, 1050); c.moveTo(-50, 690); c.lineTo(-20, 860); c.lineTo(-62, 1050); });
  line('#4a4438', 9, () => { for (const f of [30, -62]) { c.moveTo(f, 1050); c.lineTo(f - 60, 1064); c.moveTo(f, 1050); c.lineTo(f + 42, 1066); c.moveTo(f, 1050); c.lineTo(f - 26, 1078); } });
  shape('#6f8796', () => { c.moveTo(-120, 480); c.bezierCurveTo(-20, 380, 170, 470, 290, 760); c.bezierCurveTo(190, 740, 60, 760, -30, 720); c.bezierCurveTo(-130, 670, -160, 560, -120, 480); });
  shape('#8fa5b2', () => { c.moveTo(-110, 500); c.bezierCurveTo(0, 440, 120, 520, 210, 700); c.bezierCurveTo(90, 690, -40, 700, -110, 500); });
  for (let k = 0; k < 6; k++) line('#33475a', 10, () => { c.moveTo(20 + k * 30, 560 + k * 14); c.quadraticCurveTo(110 + k * 26, 610 + k * 18, 160 + k * 24, 700 + k * 12); });
  // The neck in its S, and the head looking down at the water.
  line('#c9d2d4', 62, () => { c.moveTo(-90, 520); c.bezierCurveTo(-230, 430, -40, 330, -120, 215); });
  line('#e9ecea', 34, () => { c.moveTo(-104, 500); c.bezierCurveTo(-236, 420, -56, 330, -128, 220); });
  shape('#e9ecea', () => { c.ellipse(-150, 200, 66, 42, -0.5, 0, 7); });
  shape('#1f2a36', () => { c.moveTo(-175, 178); c.quadraticCurveTo(-110, 130, 20, 205); c.quadraticCurveTo(-80, 180, -150, 200); });
  shape('#d8962e', () => { c.moveTo(-190, 188); c.lineTo(-345, 345); c.lineTo(-172, 236); });
  shape('#f0c83c', () => { c.arc(-172, 192, 10, 0, 7); });
  shape('#111', () => { c.arc(-174, 193, 5, 0, 7); });
  // It is a shutter after all: slats, and years of weather.
  for (let y = 0; y < h; y += 32) { c.fillStyle = 'rgba(30,34,38,0.2)'; c.fillRect(-w / 2, y, w, 4); c.fillStyle = 'rgba(255,255,255,0.13)'; c.fillRect(-w / 2, y + 5, w, 4); }
  c.restore();
}
