import * as THREE from 'three';
import { airUniforms } from './air.ts';
import { MIRROR_LAYER } from './casters.ts';

/**
 * What the player's car mirrors: the street around it, painted onto the six sides of a small box.
 * One side per picture is enough. Paint, chrome, windows and the driving mirrors all look into it.
 */
export class CarMirror {
  on = true;
  private side = 0;
  private fresh = true;
  private target: THREE.WebGLCubeRenderTarget | null = null;
  private camera = new THREE.PerspectiveCamera(90, 1, 0.3, 1600);
  private size = 256;

  constructor() {
    this.camera.layers.set(MIRROR_LAYER);
    this.camera.coordinateSystem = THREE.WebGLCoordinateSystem;
  }
  set resolution(n: number) { if (n === this.size) return; this.size = n; this.target?.dispose(); this.target = null; }
  /** Paint all six sides at once: the car has jumped to another place. */
  invalidate(): void { this.fresh = true; }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, at: THREE.Vector3): void {
    airUniforms.uCarCubeOn.value = this.on ? 1 : 0;
    if (!this.on) { this.fresh = true; return; }
    if (!this.target) {
      this.target = new THREE.WebGLCubeRenderTarget(this.size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, stencilBuffer: true });
      airUniforms.uCarCube.value = this.target.texture;
      this.fresh = true;
    }
    const { camera, target } = this, fine = airUniforms.uFine.value, mips = target.texture;
    // Rooms behind windows and bumps in walls are too small to see here.
    airUniforms.uFine.value = 0;
    airUniforms.uCarCubeOn.value = 0;
    for (let k = this.fresh ? 6 : 1; k > 0; k--) {
      this.side = (this.side + 1) % 6;
      const [look, up] = SIDES[this.side]!;
      camera.position.copy(at);
      camera.up.copy(up);
      camera.lookAt(at.x + look.x, at.y + look.y, at.z + look.z);
      camera.updateMatrixWorld();
      mips.generateMipmaps = k === 1;
      renderer.setRenderTarget(target, this.side);
      renderer.clear();
      renderer.render(scene, camera);
    }
    this.fresh = false;
    renderer.setRenderTarget(null);
    airUniforms.uFine.value = fine;
    airUniforms.uCarCubeOn.value = 1;
  }
}
const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
/** The way graphics cards lay out the sides of a cube, seen from inside. */
const SIDES: readonly (readonly [look: THREE.Vector3, up: THREE.Vector3])[] = [[v(1, 0, 0), v(0, -1, 0)], [v(-1, 0, 0), v(0, -1, 0)], [v(0, 1, 0), v(0, 0, 1)], [v(0, -1, 0), v(0, 0, -1)], [v(0, 0, 1), v(0, -1, 0)], [v(0, 0, -1), v(0, -1, 0)]];
