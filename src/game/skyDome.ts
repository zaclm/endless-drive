import * as THREE from 'three';
import type { SkyState } from '../sim/weather/sky.ts';
import { airUniforms, GLOW } from './air.ts';
import { MIRROR_LAYER } from './casters.ts';
import { Clouds, PANO } from './clouds.ts';

const FRAGMENT = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGlow; uniform vec3 uSunDir; uniform vec3 uMoonDir; uniform vec3 uCloudLit; uniform vec3 uCloudDark; uniform vec3 uFloor;
  uniform float uStars; uniform float uCloud; uniform float uSunDisc; uniform float uMoonDisc; uniform float uTime; uniform float uFlash; uniform float uPlain; uniform float uMurk; uniform vec2 uDrift; uniform vec4 uBolt;
  uniform sampler2D uNoise; uniform sampler2D tPanoA; uniform sampler2D tPanoB; uniform float uPanoMix; uniform float uPano; uniform vec3 uCloudSun; uniform vec3 uCloudSky;
  ${GLOW}
  ${PANO}
  float hash3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  void main() {
    vec3 d = normalize(vDir);
    float h = max(d.y, 0.0);
    vec3 c = mix(uHorizon, uZenith, 1.0 - exp(-h * 4.2));
    c += uGlow * sunSide(d, uSunDir) * exp(-h * 5.5);
    float toSun = max(dot(d, uSunDir), 0.0);
    c += uGlow * (0.35 * pow(toSun, 60.0) + 0.15 * pow(toSun, 9.0));
    if (uPlain > 0.5) {
      // For reflections: no sharp points of light, and dark ground below.
      gl_FragColor = vec4(d.y < 0.0 ? mix(c, uFloor, smoothstep(0.0, 0.08, -d.y)) : c + uFlash * 0.7, 1.0);
      return;
    }
    if (uStars > 0.0) {
      vec3 q = d * 210.0, id = floor(q); float s = hash3(id);
      vec3 f = fract(q) - 0.5;
      float on = smoothstep(0.32, 0.0, length(f)) * step(0.9962, s);
      c += vec3(0.8, 0.88, 1.0) * on * uStars * smoothstep(0.02, 0.3, h) * (0.35 + 1.6 * fract(s * 7919.0)) * (0.75 + 0.25 * sin(uTime * 3.0 + s * 900.0));
    }
    float moon = dot(d, uMoonDir);
    if (uMoonDisc > 0.0) {
      float r = acos(clamp(moon, -1.0, 1.0)) / 0.021;
      vec3 side = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0)));
      vec2 face = vec2(dot(d, side), dot(d, cross(side, uMoonDir))) * 9.0;
      float spots = 0.62 + 0.5 * texture2D(uNoise, face + 0.3).r;
      c += vec3(0.95, 0.96, 1.0) * uMoonDisc * (1.5 * spots * (1.0 - smoothstep(0.93, 1.0, r)) + 0.05 * exp(-max(r - 1.0, 0.0) * 0.35));
    }
    c += vec3(1.0, 0.8, 0.55) * uSunDisc * (smoothstep(0.99985, 0.99994, toSun) * 24.0 + 0.5 * pow(toSun, 900.0));
    if (uPano > 0.5 && d.y > 0.0) {
      // Clouds with volume, painted ahead of time; see clouds.ts.
      vec2 at = panoAt(d); vec4 s = vec4(0.0);
      // Four taps a pixel apart take the grain out of the painting.
      for (int k = 0; k < 4; k++) { vec2 e = at + (vec2(k & 1, k >> 1) - 0.5) * 0.00075; s += mix(texture2D(tPanoA, e), texture2D(tPanoB, e), uPanoMix) * 0.25; }
      float gone = 1.0 - s.a;
      vec3 puff = uCloudSun * s.r + uCloudSky * s.g + uGlow * sunSide(d, uSunDir) * 0.5 * s.g;
      // The further away, the more air lies in front.
      puff = mix(puff, c * gone, clamp(1.0 - exp(-max(s.b - 0.5, 0.0) * 0.32), 0.0, 0.85));
      c = mix(c, c * s.a + puff, 1.0 - uMurk);
      if (uFlash > 0.0) c += vec3(0.62, 0.7, 1.0) * uFlash * gone * 0.4;
    }
    // Clouds on a flat layer overhead.
    vec2 p = d.xz / (h + 0.14) * 0.075 + uDrift;
    float n = texture2D(uNoise, p).r * 0.58 + texture2D(uNoise, p * 2.3 + 0.4).g * 0.27 + texture2D(uNoise, p * 6.1).b * 0.15;
    vec2 to = normalize(uSunDir.xz + 1e-4) * 0.012;
    float n2 = texture2D(uNoise, p + to).r * 0.58 + texture2D(uNoise, (p + to) * 2.3 + 0.4).g * 0.27 + 0.075;
    float edge = mix(0.74, 0.24, uCloud);
    float dense = smoothstep(edge, edge + 0.2, n) * smoothstep(0.0, 0.16, h) * (1.0 - uMurk) * (1.0 - uPano);
    float light = clamp(0.5 + (n - n2) * 3.2 - (n - edge) * 0.55, 0.0, 1.0);
    c = mix(c, mix(uCloudDark, uCloudLit, light), dense * 0.94);
    if (uFlash > 0.0) {
      float az = atan(d.x, d.z) - uBolt.x; az = mod(az + 3.14159, 6.28318) - 3.14159;
      c += vec3(0.62, 0.7, 1.0) * uFlash * (0.35 + 1.2 * n) * (0.35 + 0.9 * exp(-az * az * 1.6)) * 0.9;
      float x = az + (texture2D(uNoise, vec2(d.y * 0.9, uBolt.z)).r - 0.5) * 0.22 + (texture2D(uNoise, vec2(d.y * 5.0, uBolt.z + 0.3)).g - 0.5) * 0.05;
      c += vec3(0.8, 0.85, 1.0) * uFlash * uBolt.y * smoothstep(0.0055, 0.0, abs(x)) * step(d.y, 0.62) * step(0.0, d.y) * 26.0;
    }
    gl_FragColor = vec4(c, 1.0);
  }`;

/** The painted sky, drawn first behind everything, and a blurred copy of it for reflections. */
export class SkyDome {
  readonly mesh: THREE.Mesh;
  readonly clouds = new Clouds();
  readonly uniforms = {
    ...this.clouds.uniforms, uCloudSun: { value: new THREE.Color() }, uCloudSky: { value: new THREE.Color() },
    uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGlow: airUniforms.uGlow, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
    uCloudLit: { value: new THREE.Color() }, uCloudDark: { value: new THREE.Color() }, uFloor: { value: new THREE.Color() },
    uStars: { value: 0 }, uCloud: { value: 0 }, uSunDisc: { value: 1 }, uMoonDisc: { value: 0 }, uTime: airUniforms.uTime, uFlash: { value: 0 }, uPlain: { value: 0 }, uMurk: { value: 0 },
    uDrift: { value: new THREE.Vector2() }, uBolt: { value: new THREE.Vector4() }, uNoise: airUniforms.uNoise,
  };
  private room = new THREE.Scene();
  private cube = new THREE.WebGLCubeRenderTarget(64, { type: THREE.HalfFloatType });
  private cubeCam = new THREE.CubeCamera(0.1, 10, this.cube);
  private pmrem: THREE.PMREMGenerator;
  private soft: ReturnType<THREE.PMREMGenerator['fromCubemap']> | null = null;
  private last = new Float32Array(10);
  private wait = 0;
  private renderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, fragmentShader: FRAGMENT, side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    });
    const dome = new THREE.BoxGeometry(2, 2, 2);
    this.mesh = new THREE.Mesh(dome, material);
    this.mesh.frustumCulled = false;
    // Last of all solid things, at the far end: only what nothing covers is painted.
    this.mesh.renderOrder = 200;
    this.mesh.layers.enable(MIRROR_LAYER);
    const copy = new THREE.Mesh(dome, material);
    copy.frustumCulled = false;
    this.room.add(copy);
  }

  set(s: SkyState, cloud: number, murk: number, light: THREE.Color): void {
    const u = this.uniforms;
    u.uZenith.value.setRGB(...s.zenith);
    u.uHorizon.value.setRGB(...s.horizon);
    u.uSunDir.value.set(...s.sun);
    u.uMoonDir.value.set(...s.moon);
    u.uStars.value = s.stars;
    u.uCloud.value = cloud;
    u.uMurk.value = Math.min(1, murk * murk * 1.2);
    const clear = Math.max(0, 1 - cloud * 1.15) * (1 - murk);
    u.uSunDisc.value = clear * Math.min(1, Math.max(0, s.sun[1] * 12 + 0.6));
    u.uMoonDisc.value = Math.max(0, 1 - cloud * 1.05) * (1 - murk) * Math.min(1, Math.max(0, -s.sun[1] * 6));
    const day = Math.min(1, s.lightPower / 3) * (1 - s.night);
    u.uCloudLit.value.setRGB(s.horizon[0] * 1.15 + light.r * day * 0.4 + s.glow[0] * 0.45, s.horizon[1] * 1.15 + light.g * day * 0.4 + s.glow[1] * 0.45, s.horizon[2] * 1.15 + light.b * day * 0.4 + s.glow[2] * 0.5);
    u.uCloudDark.value.setRGB(s.horizon[0] * 0.62 + s.zenith[0] * 0.2, s.horizon[1] * 0.62 + s.zenith[1] * 0.2, s.horizon[2] * 0.64 + s.zenith[2] * 0.2);
    // Sunlight and skylight on the clouds with volume. In the last light they take the colour of the glow.
    u.uCloudSun.value.copy(light).multiplyScalar(s.lightPower * 0.62);
    u.uCloudSky.value.setRGB(s.zenith[0] * 0.55 + s.horizon[0] * 0.5, s.zenith[1] * 0.55 + s.horizon[1] * 0.5, s.zenith[2] * 0.5 + s.horizon[2] * 0.5);
    u.uFloor.value.setRGB(s.ambientGround[0] * 0.2, s.ambientGround[1] * 0.2, s.ambientGround[2] * 0.2);
  }

  /** The graphics card lost the blurred copy. */
  forget(): void { this.soft = null; }

  /** Refreshes the blurred copy when the sky has changed enough to notice, at most every other second. */
  reflections(dt: number): THREE.Texture | null {
    const u = this.uniforms, now = [...u.uZenith.value.toArray(), ...u.uHorizon.value.toArray(), ...u.uGlow.value.toArray(), u.uSunDir.value.x];
    this.wait -= dt;
    const level = 0.02 + now[3]! + now[4]! + now[5]!;
    let change = 0;
    now.forEach((v, i) => { change = Math.max(change, Math.abs(v - this.last[i]!) / (i === 9 ? 3 : level)); });
    if (!this.soft || (change > 0.012 && (this.wait <= 0 || change > 0.2))) {
      this.wait = 2;
      this.last.set(now);
      const flash = u.uFlash.value;
      u.uFlash.value = 0;
      u.uPlain.value = 1;
      this.cubeCam.update(this.renderer, this.room);
      this.soft = this.pmrem.fromCubemap(this.cube.texture, this.soft ?? undefined);
      u.uPlain.value = 0;
      u.uFlash.value = flash;
    }
    return this.soft.texture;
  }
}
