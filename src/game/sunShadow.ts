import * as THREE from 'three';
import { airUniforms } from './air.ts';
import { casters, CASTER_LAYER } from './casters.ts';
import { pools } from './instancePool.ts';

/** Three squares, each a few times larger than the one before: sharp close by, coarse far away. Half size and how far ahead of the camera, in metres. */
const ZONES = [{ half: 15, ahead: 11 }, { half: 58, ahead: 47 }, { half: 270, ahead: 205 }] as const;
/** The largest zone changes slowly, so it is drawn only this often. */
const FAR_EVERY = 7;

/** Shadows of the sun or the moon in three zones, side by side in one picture. */
export class SunShadow {
  on = true;
  /** The sharpest zone can be left out to save time; the next one then starts at the camera. */
  sharp = true;
  /** True if the large far zone was drawn for this picture. */
  busy = false;
  /** How many times each zone was drawn, for the tests. */
  readonly drawn = [0, 0, 0];
  private size = 2048;
  private target: THREE.WebGLRenderTarget | null = null;
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1500);
  private side = new THREE.Vector3();
  private rise = new THREE.Vector3();
  private at = new THREE.Vector3();
  private look = new THREE.Vector3();
  private sun = new THREE.Vector3();
  private tick = 0;
  private stale = true;
  private bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

  constructor() {
    this.camera.layers.set(CASTER_LAYER);
    this.camera.matrixAutoUpdate = false;
  }

  set resolution(n: number) { if (n === this.size && this.target) return; this.size = n; this.target?.depthTexture?.dispose(); this.target?.dispose(); this.target = null; this.stale = true; }
  get resolution(): number { return this.size; }
  /** Draw every zone again: the world has jumped. */
  invalidate(): void { this.stale = true; }

  private make(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
    const n = this.size, depth = new THREE.DepthTexture(n * 3, n, THREE.UnsignedIntType);
    depth.format = THREE.DepthFormat;
    depth.compareFunction = THREE.LessEqualCompare;
    depth.minFilter = depth.magFilter = THREE.LinearFilter;
    const t = new THREE.WebGLRenderTarget(n * 3, n, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: depth, generateMipmaps: false });
    t.scissorTest = true;
    airUniforms.uSunMap.value = depth;
    airUniforms.uSunTexel.value.set((ZONES[0].half * 2) / n, (ZONES[1].half * 2) / n, (ZONES[2].half * 2) / n, n);
    // Every surface looks into this picture, even while shadows are off. Before the graphics card has set it up
    // that is an error, and the card then draws none of them: the whole world would be gone.
    renderer.initRenderTarget(t);
    this.stale = true;
    return t;
  }

  /** `sunward` points at the light, `power` is how bright it is. */
  render(renderer: THREE.WebGLRenderer, eye: THREE.Camera, sunward: THREE.Vector3, power: number): void {
    const on = this.on && power > 0.02, u = airUniforms;
    this.target ??= this.make(renderer);
    u.uSunOn.value = on ? 1 : 0;
    this.busy = false;
    if (!on) { this.stale = true; return; }
    const { side, rise, at, look, camera, size, target } = this, moved = this.sun.distanceToSquared(sunward) > 1e-7;
    this.sun.copy(sunward);
    this.tick++;
    eye.getWorldDirection(look).setY(0).normalize();
    side.set(0, 1, 0).cross(sunward).normalize();
    rise.copy(sunward).cross(side);
    const clear = renderer.autoClear, before = renderer.getRenderTarget();
    renderer.autoClear = true;
    ZONES.forEach(({ half, ahead }, k) => {
      if (k === 0 && !this.sharp) { u.uSunMatrix.value[0]!.makeTranslation(9, 9, 9); return; }
      if (k === 2 && !this.stale && !moved && this.tick % FAR_EVERY) return;
      at.setFromMatrixPosition(eye.matrixWorld).addScaledVector(look, ahead);
      at.y = u.uBase.value;
      // The zone moves in whole shadow pixels, seen from the sun, so its edges never crawl.
      const px = (half * 2) / size, a = Math.round(at.dot(side) / px) * px, b = Math.round(at.dot(rise) / px) * px, c = at.dot(sunward);
      at.set(0, 0, 0).addScaledVector(side, a).addScaledVector(rise, b).addScaledVector(sunward, c + 900);
      camera.left = camera.bottom = -half;
      camera.right = camera.top = half;
      camera.updateProjectionMatrix();
      camera.matrix.makeBasis(side, rise, sunward).setPosition(at);
      camera.updateMatrixWorld(true);
      u.uSunMatrix.value[k]!.copy(this.bias).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
      target!.viewport.set(k * size, 0, size, size);
      target!.scissor.set(k * size, 0, size, size);
      // On the ground a zone is longer the lower the sun stands. What is further away than that cannot reach it.
      const low = Math.max(sunward.y, 0.06), cot = Math.sqrt(1 - low * low) / low, eyeAt = eye.matrixWorld.elements;
      for (const p of pools) p.cast(eyeAt[12]!, eyeAt[14]!, p.noZone & (1 << k) ? -Infinity : ahead + (half * 1.45) / low, cot);
      renderer.setRenderTarget(target);
      renderer.render(casters, camera);
      this.drawn[k]!++;
      if (k === 2) this.busy = true;
    });
    this.stale = false;
    for (const p of pools) p.castAll();
    renderer.autoClear = clear;
    renderer.setRenderTarget(before);
  }
}
