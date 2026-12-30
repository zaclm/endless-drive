import * as THREE from 'three';
import { airUniforms } from './air.ts';

/** Metres covered, and pixels across. */
const AREA = 640, SIZE = 1024;
/** Numbers per light: x, z, reach, height, red, green, blue. */
export const GLOW_STRIDE = 7;
/** The densest city centres need about 14 000: lamps, lit signs and shop windows. */
const MAX = 20000;

/**
 * Hundreds of street lamps are too many for real lights. Instead their pools of light are
 * painted from above into one picture, and every surface looks up the light at its place.
 */
export class LampMap {
  readonly target = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, depthBuffer: false });
  dirty = true;
  count = 0;
  lost = 0;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera();
  private place = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private tint = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private geometry = new THREE.InstancedBufferGeometry();
  private area = new THREE.Vector3(Infinity, Infinity, AREA);

  constructor() {
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.geometry.setAttribute('aPlace', this.place);
    this.geometry.setAttribute('aTint', this.tint);
    const mesh = new THREE.Mesh(this.geometry, new THREE.ShaderMaterial({
      uniforms: { uArea: { value: this.area } }, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true, toneMapped: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aPlace; attribute vec3 aTint; varying vec2 vQ; varying vec4 vP; varying vec3 vC; uniform vec3 uArea;
        void main() { vQ = position.xy; vP = aPlace; vC = aTint; gl_Position = vec4((aPlace.xy + position.xy * aPlace.z - uArea.xy) / uArea.z * 2.0, 0.0, 1.0); }`,
      // Light from a lamp at height h falls off as the ground gets further away and more slanted.
      fragmentShader: `varying vec2 vQ; varying vec4 vP; varying vec3 vC;
        void main() { float d2 = dot(vQ, vQ), k = vP.z / vP.w; float edge = max(1.0 - d2, 0.0); gl_FragColor = vec4(vC * edge * edge / pow(1.0 + d2 * k * k, 1.25), 1.0); }`,
    }));
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    airUniforms.uLamps.value = this.target.texture;
    airUniforms.uLampArea.value = this.area;
  }

  begin(): void { this.count = 0; this.lost = 0; }
  /** Adds lights given relative to (ox, oz) in drawing coordinates. */
  add(data: Float32Array | readonly number[], ox: number, oz: number): void {
    const p = this.place.array, t = this.tint.array;
    for (let i = 0; i < data.length; i += GLOW_STRIDE) {
      if (this.count >= MAX) { this.lost++; continue; }
      const k = this.count++;
      p[k * 4] = data[i]! + ox; p[k * 4 + 1] = data[i + 1]! + oz; p[k * 4 + 2] = data[i + 2]!; p[k * 4 + 3] = data[i + 3]!;
      t[k * 3] = data[i + 4]!; t[k * 3 + 1] = data[i + 5]!; t[k * 3 + 2] = data[i + 6]!;
    }
  }
  end(): void {
    this.geometry.instanceCount = this.count;
    for (const [a, n] of [[this.place, 4], [this.tint, 3]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, this.count * n); a.needsUpdate = true; }
    this.dirty = true;
  }

  /** Centres the picture a little ahead of the camera and repaints it if anything changed. */
  render(renderer: THREE.WebGLRenderer, x: number, z: number, ahead: THREE.Vector3): void {
    // Whole steps of eight pixels, so the picture never swims.
    const step = (AREA / SIZE) * 8, cx = Math.round((x + ahead.x * 190) / step) * step, cz = Math.round((z + ahead.z * 190) / step) * step;
    if (Math.abs(cx - this.area.x) + Math.abs(cz - this.area.y) > step * 3 || !Number.isFinite(this.area.x)) { this.area.set(cx, cz, AREA); this.dirty = true; }
    if (!this.dirty) return;
    this.dirty = false;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    if (this.count) renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(null);
  }
}
