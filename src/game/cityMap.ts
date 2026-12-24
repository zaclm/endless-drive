import * as THREE from 'three';
import { airUniforms } from './air.ts';
import { casters, HEIGHT_LAYER } from './casters.ts';

/** Metres covered and pixels across: one pixel is one metre. */
const AREA = 1024, SIZE = 1024;

/**
 * The city seen from straight above: how high it is and what colour its walls have. It changes
 * only when buildings come or go. From this one picture every surface can work out how much sky
 * it sees (dark alleys, shaded street corners) and what stands in the way of a reflection.
 */
export class CityMap {
  dirty = true;
  painted = 0;
  private target = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true });
  private camera = new THREE.OrthographicCamera(-AREA / 2, AREA / 2, AREA / 2, -AREA / 2, 1, 1200);
  private material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, toneMapped: false,
    vertexShader: `varying vec4 vC; void main() { vec4 p = vec4(position, 1.0); vC = vec4(1.0);
      #ifdef USE_INSTANCING
        p = instanceMatrix * p;
      #endif
      #ifdef USE_INSTANCING_COLOR
        vC.rgb = instanceColor;
      #endif
      p = modelMatrix * p; vC.a = p.y; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: 'varying vec4 vC; void main() { gl_FragColor = vC; }',
  });
  private at = new THREE.Vector2(Infinity, Infinity);
  private black = new THREE.Color(0.1, 0.1, 0.1);
  private old = new THREE.Color();

  constructor() {
    this.camera.layers.set(HEIGHT_LAYER);
    this.camera.up.set(0, 0, -1);
    airUniforms.uCity.value = this.target.texture;
  }

  render(renderer: THREE.WebGLRenderer, x: number, z: number): void {
    const step = (AREA / SIZE) * 32, cx = Math.round(x / step) * step, cz = Math.round(z / step) * step;
    if (Math.hypot(cx - this.at.x, cz - this.at.y) > step * 1.5 || !Number.isFinite(this.at.x)) { this.at.set(cx, cz); this.dirty = true; }
    if (!this.dirty) return;
    this.dirty = false;
    this.painted++;
    this.camera.position.set(this.at.x, 1000, this.at.y);
    this.camera.lookAt(this.at.x, 0, this.at.y);
    this.camera.updateMatrixWorld();
    airUniforms.uCityArea.value.set(this.at.x, this.at.y, AREA);
    const clear = renderer.autoClear, alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.old);
    renderer.autoClear = true;
    renderer.setClearColor(this.black, 0);
    casters.overrideMaterial = this.material;
    renderer.setRenderTarget(this.target);
    renderer.render(casters, this.camera);
    casters.overrideMaterial = null;
    renderer.setRenderTarget(null);
    renderer.setClearColor(this.old, alpha);
    renderer.autoClear = clear;
  }
}
