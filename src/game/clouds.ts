import * as THREE from 'three';
import { mulberry32 } from '../sim/core/rng.ts';

/** Pixels along one side of the painted sky, and strips it is painted in, one per picture. */
const SIZE = 2048, STRIPS = 128, GRAIN = 48;

/** A block of billowing noise that repeats in all directions: r large soft shapes, g and b finer lumps. */
function billows(n = GRAIN): THREE.Data3DTexture {
  const rand = mulberry32(0x5c10d), out = new Uint8Array(n * n * n * 4);
  const lumps = (cells: number) => {
    const at = Float32Array.from({ length: cells ** 3 * 3 }, () => rand());
    return (x: number, y: number, z: number) => {
      const X = x * cells, Y = y * cells, Z = z * cells, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z);
      let best = 9;
      for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const o = (((k + c + cells) % cells) * cells + ((j + b + cells) % cells)) * cells + ((i + a + cells) % cells);
        const dx = i + a + at[o * 3]! - X, dy = j + b + at[o * 3 + 1]! - Y, dz = k + c + at[o * 3 + 2]! - Z;
        best = Math.min(best, dx * dx + dy * dy + dz * dz);
      }
      return 1 - Math.min(1, Math.sqrt(best));
    };
  };
  const soft = (cells: number) => {
    const at = Float32Array.from({ length: cells ** 3 }, () => rand()), s = (t: number) => t * t * (3 - 2 * t);
    return (x: number, y: number, z: number) => {
      const X = x * cells, Y = y * cells, Z = z * cells, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z), u = s(X - i), v = s(Y - j), w = s(Z - k);
      const g = (a: number, b: number, c: number) => at[(((k + c) % cells) * cells + ((j + b) % cells)) * cells + ((i + a) % cells)]!;
      const l = (a: number, b: number, t: number) => a + (b - a) * t;
      return l(l(l(g(0, 0, 0), g(1, 0, 0), u), l(g(0, 1, 0), g(1, 1, 0), u), v), l(l(g(0, 0, 1), g(1, 0, 1), u), l(g(0, 1, 1), g(1, 1, 1), u), v), w);
    };
  };
  const s1 = soft(4), s2 = soft(8), s3 = soft(16), l1 = lumps(4), l2 = lumps(8), l3 = lumps(14);
  for (let k = 0, o = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++, o += 4) {
    const x = i / n, y = j / n, z = k / n, a = l1(x, y, z), b = l2(x, y, z), c = l3(x, y, z);
    const smooth = s1(x, y, z) * 0.55 + s2(x, y, z) * 0.3 + s3(x, y, z) * 0.15;
    out[o] = 255 * Math.min(1, Math.max(0, smooth * 0.62 + (a * 0.62 + b * 0.38) * 0.52));
    out[o + 1] = 255 * (b * 0.65 + c * 0.35);
    out[o + 2] = 255 * c;
    out[o + 3] = 255;
  }
  const t = new THREE.Data3DTexture(out, n, n, n);
  t.format = THREE.RGBAFormat;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

/** Where a direction lies on the painted sky: the horizon is a circle, straight up its middle. */
export const PANO = 'vec2 panoAt(vec3 d) { return d.xz / (1.0 + max(d.y, 0.0)) * 0.485 + 0.5; }';

/**
 * Clouds with real volume. For every direction the view is followed through a layer of air one to
 * two and a half kilometres up, and at each step the way to the sun decides how bright it is.
 * That is far too slow for every picture, but clouds are slow too: the whole sky is painted once in
 * 128 pictures, a strip at a time, and two finished skies are blended. The painting holds shares of
 * sunlight and skylight, not colours, so sunsets need no new painting.
 */
export class Clouds {
  on = true;
  readonly uniforms = { tPanoA: { value: null as THREE.Texture | null }, tPanoB: { value: null as THREE.Texture | null }, uPanoMix: { value: 0 }, uPano: { value: 1 } };
  private maps = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, depthBuffer: false }));
  /** The two finished skies between which the picture fades. A third is being painted. */
  private old = this.maps[0]!;
  private now = this.maps[0]!;
  private strip = 0;
  private fresh = true;
  private drift = new THREE.Vector2();
  private sun = new THREE.Vector3(0, 1, 0);
  private cover = 0;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private material: THREE.ShaderMaterial;

  constructor() {
    this.material = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { tBillow: { value: billows() }, uSun: { value: new THREE.Vector3() }, uCover: { value: 0 }, uAt: { value: new THREE.Vector2() }, uTurn: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv; precision highp sampler3D; uniform sampler3D tBillow; uniform vec3 uSun; uniform float uCover; uniform vec2 uAt; uniform float uTurn;
        float grain(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031 + uTurn); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        const float LOW = 950.0, HIGH = 2500.0, EARTH = 1.6e6;
        float height(vec3 p) { return length(p + vec3(0.0, EARTH, 0.0)) - EARTH; }
        float mass(vec3 p, bool fine) {
          float h = (height(p) - LOW) / (HIGH - LOW); if (h <= 0.0 || h >= 1.0) return 0.0;
          vec3 q = vec3(p.x + uAt.x, p.y, p.z + uAt.y);
          // Weather: whole regions with more or less cloud, and how high each cloud climbs.
          vec4 w = texture(tBillow, vec3(q.xz / 31000.0, 0.31)); float cover = clamp(uCover + (w.r - 0.5) * 0.85, 0.0, 1.0), top = mix(0.34, 1.0, smoothstep(0.35, 0.75, w.g + uCover * 0.35));
          float shape = smoothstep(0.0, 0.07, h) * (1.0 - smoothstep(top * 0.45, top, h));
          float n = texture(tBillow, q / 5200.0).r * shape;
          float d = clamp((n - (1.0 - cover) * 0.78) / 0.16, 0.0, 1.0);
          if (d <= 0.0 || !fine) return d;
          vec4 e = texture(tBillow, q / 1150.0 + 0.2); float f = texture(tBillow, q / 390.0).g;
          return clamp(d - (1.0 - d) * (e.g * 0.95 + f * 0.6) * mix(0.75, 1.1, h), 0.0, 1.0);
        }
        void main() {
          vec2 q = (vUv - 0.5) / 0.485; float r2 = dot(q, q); if (r2 > 1.03) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
          vec3 d = normalize(vec3(2.0 * q.x, max(1.0 - r2, 0.004), 2.0 * q.y));
          float b = d.y * EARTH, from = -b + sqrt(b * b + 2.0 * EARTH * LOW + LOW * LOW), to = -b + sqrt(b * b + 2.0 * EARTH * HIGH + HIGH * HIGH);
          to = min(to, from + 9000.0);
          float len = (to - from) / 64.0, jitter = grain(gl_FragCoord.xy), left = 1.0, sun = 0.0, sky = 0.0, far = 0.0, seen = 0.0;
          float c = dot(d, uSun);
          // Bright rims towards the sun, soft light away from it.
          float phase = 0.62 * (1.0 - 0.45) / pow(1.0 + 0.2 - 0.9 * c, 1.5) * 0.55 + 0.42;
          for (int k = 0; k < 64; k++) {
            float t = from + (float(k) + jitter) * len; vec3 p = d * t; float m = mass(p, true);
            if (m > 0.0) {
              float thick = 0.0, reach = 60.0; for (int j = 0; j < 5; j++) { vec3 s = p + uSun * reach; thick += mass(s, j < 2) * reach * 0.75; reach *= 1.95; }
              float h = clamp((height(p) - LOW) / (HIGH - LOW), 0.0, 1.0), dim = thick * 0.0105;
              // Light gets around in a cloud many times before it leaves, so the dark side is never black.
              float lit = max(exp(-dim), 0.55 * exp(-dim * 0.28)) * (1.0 - 0.6 * exp(-m * 5.5) * step(c, 0.4));
              float part = 1.0 - exp(-m * len * 0.0115);
              sun += left * part * lit * phase; sky += left * part * (0.42 + 0.58 * h); far += left * part * t; seen += left * part; left *= 1.0 - part;
              if (left < 0.015) { left = 0.0; break; }
            }
          }
          // Far clouds sink into the haze above the horizon.
          float fade = seen > 0.0 ? exp(-max(far / seen - 6000.0, 0.0) / 34000.0) : 1.0; fade *= smoothstep(0.0, 0.05, d.y);
          gl_FragColor = vec4(sun * fade, sky * fade, seen > 0.0 ? far / seen * 1e-4 : 0.0, mix(1.0, left, fade));
        }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
    this.show();
  }
  private show(): void { this.uniforms.tPanoA.value = this.old.texture; this.uniforms.tPanoB.value = this.now.texture; }

  /** `cover` 0..1 from the weather, `drift` how far the wind has carried them. */
  set(cover: number, drift: { x: number; z: number }, sun: THREE.Vector3): void {
    // A sudden change, as from the menu, is painted at once.
    if (Math.abs(cover - this.cover) > 0.2 || sun.dot(this.sun) < 0.985) this.fresh = true;
    this.cover = cover;
    this.wind.set(drift.x, drift.z).multiplyScalar(26000);
    this.sun.copy(sun);
  }
  private wind = new THREE.Vector2();
  private turn = 0;
  refresh(): void { this.fresh = true; }

  render(renderer: THREE.WebGLRenderer): void {
    this.uniforms.uPano.value = this.on ? 1 : 0;
    if (!this.on) return;
    const paint = (to: THREE.WebGLRenderTarget, from: number, rows: number) => {
      const u = this.material.uniforms, y = Math.floor((from * SIZE) / STRIPS), h = Math.ceil((rows * SIZE) / STRIPS);
      u.uSun!.value.copy(this.sun); u.uCover!.value = 0.17 + this.cover * 0.75; u.uAt!.value.copy(this.drift); u.uTurn!.value = this.turn * 0.618;
      to.scissorTest = true;
      to.scissor.set(0, y, SIZE, h);
      renderer.setRenderTarget(to);
      renderer.render(this.scene, this.camera);
      renderer.setRenderTarget(null);
    };
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    if (this.fresh) {
      // All three at once, so that none has to be made in the middle of a drive.
      for (const m of this.maps) renderer.initRenderTarget(m);
      this.fresh = false;
      this.drift.copy(this.wind);
      this.strip = 0;
      paint(this.maps[0]!, 0, STRIPS);
      this.old = this.now = this.maps[0]!;
      this.show();
    } else {
      if (this.strip === 0) { this.drift.copy(this.wind); this.turn = (this.turn + 1) % 8; }
      const next = this.maps.find((m) => m !== this.old && m !== this.now)!;
      paint(next, this.strip, 1);
      if (++this.strip === STRIPS) { this.strip = 0; this.old = this.now; this.now = next; this.show(); }
    }
    this.uniforms.uPanoMix.value = this.strip / STRIPS;
    renderer.autoClear = clear;
  }
}
