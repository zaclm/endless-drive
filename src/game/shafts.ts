import * as THREE from 'three';
import { airUniforms, HEADLIGHT, LAMP_AT } from './air.ts';
import { SUN_PARS } from './shading.ts';

/** How far into the picture the air is looked at, in metres. */
const REACH = 150;

/**
 * Light in the air. For every fourth pixel the view is followed through haze, mist or fog, and at each
 * step it is asked how much sun, street light and headlight arrives there. Where a tower throws its
 * shadow through the haze the air stays dark, and so beams appear between the houses.
 */
export class Shafts {
  /** 0 off, 1 on, 2 with more steps. */
  quality = 1;
  /** How strongly the air scatters light, per metre near the ground, and how high the haze reaches. */
  density = 0;
  height = 30;
  readonly sun = new THREE.Color();
  readonly sky = new THREE.Color();
  readonly targets = [0, 1].map(() => new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: false }));
  private march: THREE.ShaderMaterial;
  private blur: THREE.ShaderMaterial;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private lens = new THREE.Vector4();
  private nearFar = new THREE.Vector2();
  private eye = new THREE.Vector3();

  constructor(depth: THREE.Texture) {
    const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', flat = { depthTest: false, depthWrite: false, toneMapped: false };
    const far = `uniform sampler2D tDepth; uniform vec4 uLens; uniform vec2 uNearFar;
      float farAt(vec2 uv) { float z = textureLod(tDepth, uv, 0.0).r * 2.0 - 1.0; return 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x)); }`;
    const room = { tDepth: { value: depth }, uLens: { value: this.lens }, uNearFar: { value: this.nearFar } }, u = airUniforms;
    this.march = new THREE.ShaderMaterial({
      ...flat, vertexShader,
      uniforms: {
        ...room, uSunMap: u.uSunMap, uSunMatrix: u.uSunMatrix, uSunTexel: u.uSunTexel, uSunOn: u.uSunOn, uSoft: u.uSoft, uLamps: u.uLamps, uLampArea: u.uLampArea, uTown: u.uTown, uNight: u.uNight, uNoise: u.uNoise, uOrigin: u.uOrigin, uTime: u.uTime,
        uHeadAt: u.uHeadAt, uHeadDir: u.uHeadDir, uHeadSide: u.uHeadSide, uSunward: u.uSunward, uBase: u.uBase,
        uView: { value: new THREE.Matrix4() }, uEye: { value: this.eye }, uAir: { value: new THREE.Vector2() }, uSunLight: { value: this.sun }, uSkyLight: { value: this.sky }, uSteps: { value: 12 }, uTurn: { value: 0 },
      },
      fragmentShader: /* glsl */ `varying vec2 vUv; ${far}
        uniform mat4 uView; uniform vec3 uEye; uniform vec2 uAir; uniform vec3 uSunLight; uniform vec3 uSkyLight; uniform vec3 uSunward; uniform int uSteps; uniform float uTurn; uniform float uBase;
        uniform float uNight; uniform sampler2D uNoise; uniform vec2 uOrigin; uniform float uTime; uniform vec4 uHeadAt; uniform vec3 uHeadDir; uniform vec3 uHeadSide;
        ${SUN_PARS} ${LAMP_AT} ${HEADLIGHT}
        float sunThere(vec3 at) {
          if (uSunOn < 0.5) return 1.0;
          for (int k = 0; k < 3; k++) { vec3 q = (uSunMatrix[k] * vec4(at, 1.0)).xyz; vec2 e = abs(q.xy - 0.5); if (max(e.x, e.y) < 0.49) return sunLook(q.xy * uSunTexel.w, q.z, float(k)); }
          return 1.0;
        }
        void main() {
          float d = farAt(vUv + 0.25 / vec2(textureSize(tDepth, 0))); vec3 way = mat3(uView) * vec3((vUv * 2.0 - 1.0) * uLens.xy, -1.0); float stretch = length(way); way /= stretch;
          float len = min(d * stretch, ${REACH.toFixed(1)}), turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uTurn * 5.588238, vec2(0.06711056, 0.00583715))));
          // Haze sends most of the light onwards, so it glows around the sun.
          float c = dot(way, uSunward), onward = 0.1 / pow(1.27 - c, 1.5) + 0.05; vec3 sum = vec3(0.0); float left = 1.0, before = 0.0;
          for (int k = 0; k < uSteps; k++) {
            // Short steps close by, longer ones further off.
            float t = (float(k) + 1.0) / float(uSteps), until = len * t * sqrt(t), wide = until - before, at1 = before + wide * turn; before = until;
            vec3 p = uEye + way * at1; float high = max(p.y - uBase, 0.0);
            float drift = texture2D(uNoise, (p.xz + uOrigin) / 128.0 + vec2(uTime * 0.004, high * 0.02)).r, thick = uAir.x * exp(-high / uAir.y) * (0.45 + 1.1 * drift), part = 1.0 - exp(-thick * wide);
            vec3 light = uSunLight * sunThere(p) * onward + uSkyLight;
            if (uNight > 0.0) light += lampAt(p) * uNight * 0.42 * (1.0 - smoothstep(4.0, 11.0, high));
            if (uHeadAt.w > 0.0) { vec3 to; light += vec3(1.0, 0.94, 0.84) * headlight(p, to) * uHeadAt.w * 0.09; }
            sum += light * part * left; left *= 1.0 - part * 0.55;
          }
          gl_FragColor = vec4(sum, d);
        }`,
    });
    this.blur = new THREE.ShaderMaterial({
      ...flat, vertexShader, uniforms: { tIn: { value: null }, uWay: { value: new THREE.Vector2() } },
      fragmentShader: `varying vec2 vUv; uniform sampler2D tIn; uniform vec2 uWay;
        void main() { vec4 c = texture2D(tIn, vUv); vec3 sum = c.rgb * 0.24; float w = 0.24;
          for (int i = 1; i <= 4; i++) for (int s = -1; s <= 1; s += 2) { vec4 q = texture2D(tIn, vUv + uWay * float(i * s)); float k = (0.22 - 0.042 * float(i)) * max(0.02, 1.0 - abs(q.a - c.a) / (0.08 * c.a + 0.3)); sum += q.rgb * k; w += k; }
          gl_FragColor = vec4(sum / w, c.a); }`,
    });
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }
  get on(): boolean { return this.quality > 0 && this.density > 0.0001; }
  get texture(): THREE.Texture { return this.targets[0]!.texture; }
  setSize(w: number, h: number): void { for (const t of this.targets) t.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1)); }

  /** `now`: time in milliseconds. The grain of the steps moves with it, so the same moment always gives the same picture. */
  render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, now: number): void {
    const u = this.march.uniforms, tan = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom, [a, b] = this.targets as [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
    this.lens.set(tan * camera.aspect, tan, 0, 0);
    this.nearFar.set(camera.near, camera.far);
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    u.uView!.value.copy(camera.matrixWorld);
    u.uAir!.value.set(this.density, this.height);
    u.uSteps!.value = this.quality > 1 ? 20 : 12;
    u.uTurn!.value = Math.floor(now / 16) % 8;
    const pass = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget) => { this.quad.material = m; renderer.setRenderTarget(to); renderer.render(this.scene, this.camera); };
    pass(this.march, a);
    for (const [x, y, from, to] of [[1, 0, a, b], [0, 1, b, a]] as const) {
      this.blur.uniforms.tIn!.value = from.texture;
      this.blur.uniforms.uWay!.value.set(x / from.width, y / from.height);
      pass(this.blur, to);
    }
  }
}
