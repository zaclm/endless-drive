import * as THREE from 'three';
import { clamp, ease } from '../sim/core/maths.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import { desktop } from '../ui/desktop.ts';
import { el } from '../ui/dom.ts';
import { settingRows } from '../ui/menu.ts';
import type { PadState } from '../sim/input/bindings.ts';
import type { SceneView } from './scene.ts';

const GROUP = 'Photo';
/** The camera may go this far from the car: beyond that the world is not built in detail. */
const REACH = 90;

/** Freezes the world and lets you walk around it with a camera. */
export class PhotoMode {
  open = false;
  onToggle: ((open: boolean) => void)[] = [];
  /** Height of the ground at a point, so the camera stays above it. */
  ground: (x: number, z: number) => number = () => 0;
  name = 'endless-drive';
  private root = el('aside.photo', { hidden: true, 'aria-label': 'Photo mode' });
  private grid = el('div.thirds', { hidden: true });
  private note = el('p.status', { role: 'status' });
  private keys = new Set<string>();
  private shutter = false;
  private yaw = 0;
  private pitch = 0;
  private at = new THREE.Vector3();
  private centre = new THREE.Vector3();
  private speed = new THREE.Vector3();
  private euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private view: SceneView;
  private settings: SettingsRegistry;

  constructor(ui: HTMLElement, canvas: HTMLElement, view: SceneView, settings: SettingsRegistry) {
    this.view = view;
    this.settings = settings;
    settings.register(
      { id: 'photo.fov', group: GROUP, label: 'Zoom', type: 'slider', default: 50, min: 12, max: 100, step: 1, unit: '°', hint: 'Small numbers bring things closer.' },
      { id: 'photo.tilt', group: GROUP, label: 'Tilt', type: 'slider', default: 0, min: -45, max: 45, step: 1, unit: '°' },
      { id: 'photo.brightness', group: GROUP, label: 'Brightness', type: 'slider', default: 1, min: 0.4, max: 2.5, step: 0.05, unit: '×' },
      { id: 'photo.colour', group: GROUP, label: 'Colour', type: 'slider', default: 1, min: 0, max: 1.8, step: 0.05, unit: '×', hint: 'Zero is black and white.' },
      { id: 'photo.warmth', group: GROUP, label: 'Warmth', type: 'slider', default: 0, min: -1, max: 1, step: 0.05 },
      { id: 'photo.large', group: GROUP, label: 'Save at double size', type: 'toggle', default: true },
      { id: 'photo.grid', group: GROUP, label: 'Lines to help you compose', type: 'toggle', default: false },
    );
    settings.bind('photo.grid', () => this.showGrid());
    ui.append(this.grid, this.root);
    addEventListener('keydown', (e) => {
      if (!this.open || e.ctrlKey || e.metaKey || (e.target instanceof HTMLInputElement && e.target.type !== 'range')) return;
      if (e.code === 'KeyP' && !e.repeat) { e.stopImmediatePropagation(); return this.toggle(false); }
      if (e.code === 'Enter' && !(e.target instanceof HTMLButtonElement)) void this.save();
      if (e.code === 'KeyH' && !e.repeat) this.root.hidden = !this.root.hidden;
      // The arrow keys belong to a slider that has been clicked.
      if (!(e.target instanceof HTMLInputElement && e.code.startsWith('Arrow'))) this.keys.add(e.code);
    }, true);
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('pointermove', (e) => {
      if (!this.open || !e.buttons) return;
      const k = 0.0045 * (settings.num('photo.fov') / 60);
      this.yaw += e.movementX * k;
      this.pitch = clamp(this.pitch + e.movementY * k, -1.5, 1.5);
    });
    canvas.addEventListener('wheel', (e) => { if (this.open) settings.set('photo.fov', settings.num('photo.fov') + Math.sign(e.deltaY) * 3); }, { passive: true });
  }

  toggle(open = !this.open): void {
    if (open === this.open) return;
    this.open = open;
    this.root.hidden = !open;
    this.showGrid();
    this.keys.clear();
    this.speed.set(0, 0, 0);
    if (open) {
      const { camera } = this.view;
      this.euler.setFromQuaternion(camera.quaternion);
      this.yaw = this.euler.y;
      this.pitch = this.euler.x;
      this.at.copy(camera.position);
      this.note.textContent = '';
      this.render();
    } else this.view.post.grade.set(1, 1, 0);
    this.onToggle.forEach((fn) => fn(open));
  }
  private showGrid(): void { this.grid.hidden = !this.open || !this.settings.bool('photo.grid'); }

  private render(): void {
    const { settings } = this, defs = settings.list().filter((d) => d.group === GROUP || d.id === 'time.hour' || d.id === 'weather.mode');
    this.root.replaceChildren(
      el('header', {}, el('h2', {}, 'Photo mode'), el('button', { onclick: () => this.toggle(false), 'aria-label': 'Leave photo mode' }, '✕')),
      el('p.status', {}, 'Drag to look around. W A S D to move, Q and E down and up, Shift is faster, the mouse wheel zooms. H hides this panel, P goes back to driving.'),
      ...settingRows(settings, defs),
      el('footer', {}, el('button.primary', { onclick: () => void this.save() }, 'Save picture'), el('button', { onclick: () => { settings.resetGroup(GROUP); this.render(); } }, 'Reset')),
      this.note,
    );
  }

  /** Moves the camera. `car` is the middle of the area it may fly around in. */
  update(car: THREE.Vector3, pad: PadState | null, dt: number): void {
    const { camera, post } = this.view, { settings, keys } = this, key = (...c: string[]) => (c.some((k) => keys.has(k)) ? 1 : 0);
    const shoot = (pad?.buttons[0] ?? 0) > 0.5;
    if (shoot && !this.shutter) void this.save();
    this.shutter = shoot;
    const stick = (k: number) => { const v = pad?.axes[k] ?? 0; return Math.abs(v) > 0.15 ? v : 0; }, press = (k: number) => pad?.buttons[k] ?? 0;
    this.yaw -= stick(2) * dt * 1.6;
    this.pitch = clamp(this.pitch - stick(3) * dt * 1.2, -1.5, 1.5);
    const x = key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft') + stick(0), z = key('KeyS', 'ArrowDown') - key('KeyW', 'ArrowUp') + stick(1), y = key('KeyE') - key('KeyQ') + press(7) - press(6);
    camera.quaternion.setFromEuler(this.euler.set(this.pitch, this.yaw, 0));
    const want = new THREE.Vector3(x, 0, z).applyQuaternion(camera.quaternion);
    want.y += y;
    this.speed.lerp(want.multiplyScalar(key('ShiftLeft', 'ShiftRight') ? 26 : 7), ease(9, dt));
    this.at.addScaledVector(this.speed, dt);
    this.centre.subVectors(this.at, car);
    if (this.centre.length() > REACH) this.at.copy(car).add(this.centre.setLength(REACH));
    this.at.y = Math.max(this.at.y, this.ground(this.at.x, this.at.z) + 0.25);
    camera.position.copy(this.at);
    camera.quaternion.setFromEuler(this.euler.set(this.pitch, this.yaw, (settings.num('photo.tilt') * Math.PI) / 180));
    const fov = settings.num('photo.fov');
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    post.grade.set(settings.num('photo.brightness'), settings.num('photo.colour'), settings.num('photo.warmth'));
  }

  /** Draws the picture once more, larger if wanted, and hands it to the browser as a download. */
  async save(): Promise<Blob | null> {
    const { view } = this, scale = this.settings.bool('photo.large') ? 2 : 1;
    view.zoomOutput(scale);
    view.render(1);
    const blob = await new Promise<Blob | null>((done) => { view.canvas.toBlob(done, 'image/png'); view.zoomOutput(1); });
    if (!blob) { this.note.textContent = 'The picture could not be saved. Try without double size.'; return null; }
    const link = el('a', { href: URL.createObjectURL(blob), download: `${this.name}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    this.note.textContent = desktop ? 'Saved to your Pictures, in the folder Endless Drive.' : 'Saved to your downloads.';
    return blob;
  }
}
