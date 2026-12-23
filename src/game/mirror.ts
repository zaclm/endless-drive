import * as THREE from 'three';
import { airUniforms } from './air.ts';

/** Things on this layer are drawn for the player but not in puddles: ground, rain, small clutter. */
export const NOT_MIRRORED = 1;

/** Draws the street upside down at low resolution, for wet roads to look up. */
export class Mirror {
  /** Height of the wet road. */
  level = 0;
  readonly target = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType });
  private camera = new THREE.PerspectiveCamera();
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();
  private bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

  constructor() { airUniforms.uMirror.value = this.target.texture; }
  setSize(w: number, h: number): void { this.target.setSize(Math.max(8, Math.round(w * 0.45)), Math.max(8, Math.round(h * 0.45))); }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, eye: THREE.PerspectiveCamera): void {
    const c = this.camera;
    eye.updateMatrixWorld();
    const at = this.p.setFromMatrixPosition(eye.matrixWorld), look = this.q.set(0, 0, -1).transformDirection(eye.matrixWorld);
    c.up.set(0, 1, 0).transformDirection(eye.matrixWorld);
    c.up.y *= -1;
    const y = 2 * this.level - at.y;
    c.position.set(at.x, y, at.z);
    c.lookAt(at.x + look.x, y - look.y, at.z + look.z);
    c.projectionMatrix.copy(eye.projectionMatrix);
    c.projectionMatrixInverse.copy(eye.projectionMatrixInverse);
    c.updateMatrixWorld();
    airUniforms.uMirrorMatrix.value.copy(this.bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // The mirrored view uses the shadows of the last picture instead of drawing them again.
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, c);
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = shadows;
  }
}
