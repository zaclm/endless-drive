import * as THREE from 'three';
import { clamp, ease, lerp, wrapAngle } from '../sim/core/maths.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';

export type CameraMode = 'chase' | 'hood' | 'cockpit';
const MODES: CameraMode[] = ['chase', 'hood', 'cockpit'];

/**
 * Keeps only angles relative to the car, never world positions, so nothing
 * jumps when the world origin shifts in phase 2.
 */
export class CameraRig {
  mode: CameraMode = 'chase';
  /** Where the hood camera and the driver's eyes are, from the middle of the car. */
  readonly hood = new THREE.Vector3(0, 0.5, 0.75);
  readonly eye = new THREE.Vector3(0.36, 0.45, -0.02);
  private yaw: number | null = null;
  private lookYaw = 0;
  private lookPitch = 0;
  private drag = { on: false, idle: 0 };
  private speed = 0;
  private settings: SettingsRegistry;
  private fwd = new THREE.Vector3();
  private tmp = new THREE.Vector3();

  constructor(canvas: HTMLElement, settings: SettingsRegistry) {
    this.settings = settings;
    const group = 'Camera';
    settings.register(
      { id: 'camera.mode', group, label: 'Camera', type: 'choice', default: 'chase', options: [
        { value: 'chase', label: 'Behind the car' }, { value: 'hood', label: 'Hood' }, { value: 'cockpit', label: 'Cockpit' }] },
      { id: 'camera.fov', group, label: 'Field of view', type: 'slider', default: 62, min: 45, max: 95, step: 1, unit: '°' },
      { id: 'camera.distance', group, label: 'Chase distance', type: 'slider', default: 6.2, min: 4, max: 12, step: 0.1, unit: ' m' },
      { id: 'camera.speedFov', group, label: 'Wider view at speed', type: 'toggle', default: true },
    );
    settings.register({ id: 'cockpit.seat', group: 'Cockpit', label: 'Seat height', type: 'slider', default: 0, min: -8, max: 8, step: 1, unit: ' cm' });
    settings.bind('camera.mode', (v) => { this.mode = v as CameraMode; });
    canvas.addEventListener('pointerdown', (e) => { this.drag.on = true; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointerup', () => { this.drag.on = false; });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.drag.on) return;
      this.lookYaw = wrapAngle(this.lookYaw - e.movementX * 0.005);
      this.lookPitch = clamp(this.lookPitch - e.movementY * 0.004, -0.5, 0.9);
      this.drag.idle = 0;
    });
  }

  next(): void { this.settings.set('camera.mode', MODES[(MODES.indexOf(this.mode) + 1) % MODES.length]!); }
  /** Drop the lag, for example after the car is put somewhere else. */
  snap(): void { this.yaw = null; }

  update(cam: THREE.PerspectiveCamera, pos: THREE.Vector3, quat: THREE.Quaternion, speed: number, stick: { x: number; y: number }, dt: number): void {
    const f = this.fwd.set(0, 0, 1).applyQuaternion(quat);
    const carYaw = Math.atan2(f.x, f.z);
    this.speed = lerp(this.speed, speed, ease(3, dt));
    const fast = clamp(Math.abs(this.speed) / 60, 0, 1);

    // Free look: hold the mouse or the right stick. It drifts back once you let go and drive.
    if (stick.x || stick.y) {
      this.lookYaw = lerp(this.lookYaw, -stick.x * 2.6, ease(7, dt));
      this.lookPitch = lerp(this.lookPitch, -stick.y * 0.5, ease(7, dt));
    } else if (!this.drag.on) {
      this.drag.idle += dt;
      if (this.drag.idle > 1 || this.lookYaw === 0) {
        const k = ease(3.5, dt);
        this.lookYaw = lerp(this.lookYaw, 0, k);
        this.lookPitch = lerp(this.lookPitch, 0, k);
      }
    }

    const fov = this.settings.num('camera.fov') + (this.settings.bool('camera.speedFov') ? fast * 14 : 0);
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }

    if (this.mode === 'chase') {
      if (this.yaw === null) this.yaw = carYaw;
      this.yaw += wrapAngle(carYaw - this.yaw) * ease(3.2 + fast * 3.5, dt);
      const a = this.yaw + this.lookYaw;
      const dist = this.settings.num('camera.distance') * (1 + fast * 0.12);
      const pitch = clamp(0.27 - this.lookPitch * 0.8, 0.04, 1.3);
      cam.position.set(pos.x - Math.sin(a) * dist * Math.cos(pitch), pos.y + 0.35 + dist * Math.sin(pitch), pos.z - Math.cos(a) * dist * Math.cos(pitch));
      cam.up.set(0, 1, 0);
      cam.lookAt(pos.x + Math.sin(a) * 2.2, pos.y + 0.55, pos.z + Math.cos(a) * 2.2);
      return;
    }
    this.yaw = null;
    const eye = this.mode === 'hood' ? this.tmp.copy(this.hood) : this.tmp.copy(this.eye).setY(this.eye.y + this.settings.num('cockpit.seat') / 100);
    cam.position.copy(eye.applyQuaternion(quat).add(pos));
    cam.quaternion.copy(quat).multiply(this.turn.setFromEuler(this.euler.set(this.lookPitch - 0.035, Math.PI + this.lookYaw, 0, 'YXZ')));
  }
  private turn = new THREE.Quaternion();
  private euler = new THREE.Euler();
}
