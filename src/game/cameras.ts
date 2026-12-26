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
  /** The face of somebody you talk to, in drawing coordinates. The camera goes over to them, and back afterwards. */
  focus: { x: number; y: number; z: number } | null = null;
  private close = 0;
  private face = new THREE.Vector3();
  private there = new THREE.Vector3();
  private facing = new THREE.Quaternion();
  private aim = new THREE.Matrix4();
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

    this.close = this.focus ? lerp(this.close, 1, ease(3.2, dt)) : lerp(this.close, 0, ease(4, dt));
    if (this.focus) this.face.set(this.focus.x, this.focus.y, this.focus.z);
    if (!this.focus && this.close < 0.003) this.close = 0;
    const talk = this.mode === 'cockpit' ? 0 : this.close * this.close * (3 - 2 * this.close);
    const fov = lerp(this.settings.num('camera.fov') + (this.settings.bool('camera.speedFov') ? fast * 14 : 0), 40, talk);
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    this.drive(cam, pos, quat, carYaw, fast, dt);
    this.talking = talk > 0.25;
    if (talk === 0) return;
    // Beside the car, a little to one side of them, with room below for what they say.
    const { face, there } = this, side = Math.atan2(pos.x - face.x, pos.z - face.z) + 0.32 + this.lookYaw * 0.6, far = clamp(Math.hypot(pos.x - face.x, pos.z - face.z) - 1.1, 1.9, 2.7);
    there.set(face.x + Math.sin(side) * far, face.y + 0.12 + this.lookPitch * 0.4, face.z + Math.cos(side) * far);
    this.facing.setFromRotationMatrix(this.aim.lookAt(there, this.tmp.set(face.x, face.y - 0.24, face.z), cam.up.set(0, 1, 0)));
    cam.position.lerp(there, talk);
    cam.quaternion.slerp(this.facing, talk);
    this.from.copy(cam.position);
  }
  private talking = false;
  private from = new THREE.Vector3();
  /** Whether somebody at this spot stands between the camera and the person you talk to. They are left out of the picture as long as they do. */
  inTheWay = (x: number, z: number): boolean => {
    if (!this.talking) return false;
    const { from, face } = this, dx = face.x - from.x, dz = face.z - from.z, len = Math.hypot(dx, dz) || 1, on = ((x - from.x) * dx + (z - from.z) * dz) / len, off = Math.abs((x - from.x) * dz - (z - from.z) * dx) / len;
    return on > -0.6 && on < len - 0.45 && off < 0.42 + 0.3 * clamp(on, 0, 2);
  };

  /** Where the camera is while you drive. */
  private drive(cam: THREE.PerspectiveCamera, pos: THREE.Vector3, quat: THREE.Quaternion, carYaw: number, fast: number, dt: number): void {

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
    cam.quaternion.copy(quat).multiply(this.turn.setFromEuler(this.euler.set(this.lookPitch - 0.035, Math.PI + this.lookYaw + this.glance(pos, carYaw), 0, 'YXZ')));
  }
  /** From the driver's seat you only turn your head to them. */
  private glance(pos: THREE.Vector3, carYaw: number): number {
    return this.mode !== 'cockpit' || !this.close ? 0 : clamp(wrapAngle(Math.atan2(this.face.x - pos.x, this.face.z - pos.z) - carYaw), -1.9, 1.9) * this.close;
  }
  private turn = new THREE.Quaternion();
  private euler = new THREE.Euler();
}
