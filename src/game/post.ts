import * as THREE from 'three';
import { SHARE, Temporal } from './temporal.ts';

const LEVELS = 6;
/**
 * One pixel without a valid brightness (not a number, or infinite) would grow into a black box
 * in the glow. Graphics cards produce them where software drawing does not, so every picture is
 * checked: comparing with an invalid number is always false.
 */
const CLEAN = `vec3 clean(vec3 c) { return vec3(c.r > 0.0 ? min(c.r, 400.0) : 0.0, c.g > 0.0 ? min(c.g, 400.0) : 0.0, c.b > 0.0 ? min(c.b, 400.0) : 0.0); }`;
const quadVertex = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** Distance along the view from the depth picture, and the place in view coordinates. */
const DEPTH = `uniform sampler2D tDepth; uniform vec4 uLens; uniform vec2 uNearFar;
  float farAt(vec2 uv) { float z = textureLod(tDepth, uv, 0.0).r * 2.0 - 1.0; return 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x)); }
  vec3 placeAt(vec2 uv, float d) { return vec3((uv * 2.0 - 1.0) * uLens.xy * d, -d); }`;

/** Contact shadows and light in the air, laid over the picture. */
const LIGHTEN = /* glsl */ `
        if (uAo > 0.0) { float a = texture2D(tAo, vUv).r, bright = dot(c, vec3(0.3, 0.6, 0.1)) * uExposure; c *= mix(1.0, a, uAo * (1.0 - smoothstep(1.2, 5.0, bright))); }
        if (uAirOn > 0.0) {
          // Of the four coarse values around this pixel, those at its own distance count most, so nothing glows through an edge.
          vec2 size = vec2(textureSize(tAir, 0)), q0 = vUv * size - 0.5, f0 = fract(q0); vec2 base = (floor(q0) + 0.5) / size; float dd = farAt(vUv), w0 = 0.0; vec3 air = vec3(0.0);
          for (int i = 0; i < 4; i++) { vec2 o = vec2(i & 1, i >> 1); vec4 s = texture2D(tAir, base + o / size); vec2 b = mix(1.0 - f0, f0, o); float k = (b.x * b.y + 0.001) / (0.02 + abs(s.a - dd) / dd); air += s.rgb * k; w0 += k; }
          c += air / w0;
        }
`;

/** What the last pass needs to know about this picture. */
export interface Shot {
  /** Light in the air, half size, or null. */
  air: THREE.Texture | null;
  camera: THREE.PerspectiveCamera;
  /** The player's car: its place in the world, turned round, and its half size. What moves along with the camera is not smeared. */
  car: THREE.Matrix4;
  /** Seconds since the last picture. */
  dt: number;
  seed: number;
}

/** The picture is drawn in bright, unclipped light first. This adds soft contact shadows, glow and motion, and turns it into screen colours. */
export class Post {
  bloom = true;
  strength = 1;
  /** Contact shadows: 0 off, 1 few samples, 2 many. */
  contact = 2;
  /** Smear of motion, 0 to 1. */
  motion = 0.5;
  /** Builds the picture from several smaller ones; see temporal.ts. */
  film = false;
  /** From full-sized ones instead, for a picture to keep. */
  whole = false;
  /** Smooths what is left of jagged edges and sharpens the rest. */
  smooth = true;
  readonly target: THREE.WebGLRenderTarget;
  /** Brightness, colour and warmth, for photo mode. */
  readonly grade = new THREE.Vector3(1, 1, 0);
  /** Set by the sky: overall brightness, and colour added to the darkest parts. */
  exposure = 1;
  readonly shade = new THREE.Color(0, 0, 0);
  set samples(n: number) { if (this.target.samples !== n) { this.target.samples = n; this.target.dispose(); } }
  /** Half-size copy of the last picture. Raindrops on the windscreen look through it. */
  get small(): THREE.Texture { return this.mips[0]!.texture; }
  private mips: THREE.WebGLRenderTarget[] = [];
  private ao: THREE.WebGLRenderTarget[] = [];
  private ldr = new THREE.WebGLRenderTarget(8, 8, { depthBuffer: false });
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private down: THREE.ShaderMaterial;
  private up: THREE.ShaderMaterial;
  private corners: THREE.ShaderMaterial;
  private blur: THREE.ShaderMaterial;
  private out: THREE.ShaderMaterial;
  private meter: THREE.ShaderMaterial;
  private eye = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
  private edges: THREE.ShaderMaterial;
  private lay: THREE.ShaderMaterial;
  private laid = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: false });
  private temporal: Temporal;
  private lens = new THREE.Vector4();
  private nearFar = new THREE.Vector2();
  private was = new THREE.Matrix4();
  private wasAt = new THREE.Vector3(Infinity, 0, 0);
  private now = new THREE.Matrix4();
  private back = new THREE.Matrix4();
  private at = new THREE.Vector3();

  constructor() {
    const depth = new THREE.DepthTexture(8, 8, THREE.UnsignedInt248Type);
    depth.format = THREE.DepthStencilFormat;
    this.target = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 4, stencilBuffer: true, depthTexture: depth });
    for (let i = 0; i < LEVELS; i++) this.mips.push(new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: false }));
    for (let i = 0; i < 2; i++) this.ao.push(new THREE.WebGLRenderTarget(8, 8, { format: THREE.RGFormat, type: THREE.HalfFloatType, depthBuffer: false }));
    const make = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string, extra: THREE.ShaderMaterialParameters = {}) =>
      new THREE.ShaderMaterial({ uniforms, vertexShader: quadVertex, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
    const room = () => ({ tDepth: { value: this.target.depthTexture }, uLens: { value: this.lens }, uNearFar: { value: this.nearFar } });

    this.temporal = new Temporal(quadVertex, DEPTH, room);
    this.lay = make({ ...room(), tIn: { value: null }, tAo: { value: null }, uAo: { value: 0 }, tAir: { value: null }, uAirOn: { value: 0 }, uExposure: { value: 1 } }, `varying vec2 vUv; uniform sampler2D tIn; uniform sampler2D tAo; uniform float uAo; uniform float uExposure; uniform sampler2D tAir; uniform float uAirOn; ${CLEAN} ${DEPTH}
      void main() { vec4 s = texture2D(tIn, vUv); vec3 c = clean(s.rgb); ${LIGHTEN} gl_FragColor = vec4(c, clamp(s.a, 0.0, 1.0)); }`);
    this.down = make({ tIn: { value: null }, uPx: { value: new THREE.Vector2() } }, `varying vec2 vUv; uniform sampler2D tIn; uniform vec2 uPx; ${CLEAN}
      void main() { vec3 c = vec3(0.0);
        c += min(clean(texture2D(tIn, vUv).rgb), vec3(60.0)) * 0.25;
        for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0); c += min(clean(texture2D(tIn, vUv + o * uPx).rgb), vec3(60.0)) * 0.125; c += min(clean(texture2D(tIn, vUv + vec2(i < 2 ? o.x * 2.0 : 0.0, i < 2 ? 0.0 : o.y * 2.0) * uPx).rgb), vec3(60.0)) * 0.0625; }
        gl_FragColor = vec4(c, 1.0); }`);
    this.up = make({ tIn: { value: null }, uPx: { value: new THREE.Vector2() } }, `varying vec2 vUv; uniform sampler2D tIn; uniform vec2 uPx;
      void main() { vec3 c = texture2D(tIn, vUv).rgb * 4.0;
        for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0); c += texture2D(tIn, vUv + o * uPx).rgb; c += 2.0 * texture2D(tIn, vUv + vec2(i < 2 ? o.x : 0.0, i < 2 ? 0.0 : o.y) * uPx).rgb; }
        gl_FragColor = vec4(c / 16.0, 1.0); }`, { transparent: true, blending: THREE.AdditiveBlending });

    // Contact shadows: how much of the space in front of each point is closed off by things near it.
    this.corners = make({ ...room(), uPx: { value: new THREE.Vector2() }, uMany: { value: 1 } }, `varying vec2 vUv; ${DEPTH} uniform vec2 uPx; uniform float uMany;
      void main() {
        // This picture has half the size, so its pixels lie exactly between four others. A nudge keeps rounding from choosing a different one in every row, which drew dark lines.
        vec2 at = vUv + uPx * 0.25; float d = farAt(at);
        if (d > 160.0) { gl_FragColor = vec4(1.0, d, 0.0, 1.0); return; }
        vec3 p = placeAt(at, d);
        // The flatter of the two neighbours on each side gives the direction of the surface.
        vec2 dx = vec2(uPx.x, 0.0), dy = vec2(0.0, uPx.y);
        vec3 r = placeAt(at + dx, farAt(at + dx)) - p, l = p - placeAt(at - dx, farAt(at - dx)), u = placeAt(at + dy, farAt(at + dy)) - p, b = p - placeAt(at - dy, farAt(at - dy));
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b));
        // A small radius for things close by, up to two metres further off.
        float reach = clamp(0.35 + d * 0.06, 0.35, 2.2), size = min(reach / (d * uLens.y * 2.0), 0.22);
        float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), sum = 0.0;
        int ways = uMany > 0.5 ? 6 : 4, steps = uMany > 0.5 ? 4 : 3;
        for (int k = 0; k < ways; k++) {
          float a = (float(k) + turn) * 6.28318 / float(ways); vec2 way = vec2(cos(a) * uLens.y / uLens.x, sin(a)) * size; float top = 0.0;
          for (int s = 0; s < steps; s++) {
            float t = (float(s) + 0.35 + 0.6 * fract(turn * 7.0 + float(k) * 0.37)) / float(steps); vec2 q = at + way * t * t;
            vec3 v = placeAt(q, farAt(q)) - p; float len = length(v);
            top = max(top, (dot(v, n) / (len + 1e-4) - 0.09) * (1.0 - smoothstep(reach * 0.6, reach * 1.35, len)));
          }
          sum += top;
        }
        float open = clamp(1.0 - 1.25 * sum / float(ways), 0.0, 1.0);
        gl_FragColor = vec4(mix(open * open * (3.0 - 2.0 * open) * 0.5 + open * 0.5, 1.0, smoothstep(90.0, 160.0, d)), d, 0.0, 1.0); }`);
    this.blur = make({ tIn: { value: null }, uPx: { value: new THREE.Vector2() }, uWay: { value: new THREE.Vector2(1, 0) } }, `varying vec2 vUv; uniform sampler2D tIn; uniform vec2 uPx; uniform vec2 uWay;
      void main() { vec2 c = texture2D(tIn, vUv).rg; float sum = c.r * 0.3, w = 0.3;
        for (int i = 1; i <= 3; i++) for (int s = -1; s <= 1; s += 2) { vec2 q = texture2D(tIn, vUv + uWay * uPx * float(i * s)).rg; float k = (0.26 - 0.055 * float(i)) * max(0.0, 1.0 - abs(q.g - c.g) / (0.05 * c.g + 0.05)); sum += q.r * k; w += k; }
        gl_FragColor = vec4(sum / w, c.g, 0.0, 1.0); }`);

    // Like an eye, the picture gets used to dark streets and bright squares within a second or two.
    this.meter = make({ tIn: { value: null }, tEye: { value: null }, uStep: { value: 1 } }, `varying vec2 vUv; uniform sampler2D tIn; uniform sampler2D tEye; uniform float uStep;
      void main() { float sum = 0.0, w = 0.0;
        for (int i = 0; i < 8; i++) for (int j = 0; j < 8; j++) { vec2 q = (vec2(float(i), float(j)) + 0.5) / 8.0; float k = 1.0 - 0.7 * length(q - vec2(0.5, 0.45)); sum += k * log2(max(dot(texture2D(tIn, q).rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0005)); w += k; }
        float was = texture2D(tEye, vec2(0.5)).r, now = clamp(sum / w, -11.0, 6.0); if (!(was > -20.0 && was < 20.0)) was = now;
        gl_FragColor = vec4(mix(was, now, uStep), 0.0, 0.0, 1.0); }`);

    this.out = make({
      tEye: { value: null }, uAdapt: { value: 0.5 }, ...room(), tIn: { value: null }, tGlow: { value: null }, tAo: { value: null }, uGlow: { value: 0 }, uSeed: { value: 0 }, uGrade: { value: this.grade }, uExposure: { value: 1 }, uShade: { value: this.shade }, uAo: { value: 0 },
      tAir: { value: null }, uAirOn: { value: 0 },
      uBack: { value: this.back }, uCar: { value: new THREE.Matrix4() }, uView: { value: new THREE.Matrix4() }, uMotion: { value: 0 }, uCarFar: { value: 0 },
    }, `varying vec2 vUv; uniform sampler2D tIn; uniform sampler2D tGlow; uniform sampler2D tAo; uniform sampler2D tEye; uniform float uAdapt; uniform float uGlow; uniform float uSeed; uniform vec3 uGrade; uniform float uExposure; uniform vec3 uShade; uniform float uAo; uniform sampler2D tAir; uniform float uAirOn;
      uniform mat4 uBack; uniform mat4 uCar; uniform mat4 uView; uniform float uMotion; uniform float uCarFar; ${CLEAN} ${DEPTH}
      // Film curve after Hill, with the shoulder that keeps colours of bright lights.
      vec3 film(vec3 c) {
        c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c;
        c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
        return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
      }
      float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec3 c = clean(texture2D(tIn, vUv).rgb);
        float d = 1.0;
        if (uMotion > 0.0) {
          d = farAt(vUv);
          vec3 v = placeAt(vUv, min(d, 600.0)), w = (uView * vec4(v, 1.0)).xyz, mine = (uCar * vec4(w, 1.0)).xyz, own = abs(mine);
          // The road under and beside the car runs past like any other.
          if (own.x > 1.25 || own.y > 1.6 || own.z > 2.9 || mine.y < -0.42) {
            vec4 q = uBack * vec4(w, 1.0); vec2 move = (vUv - (q.xy / q.w * 0.5 + 0.5)) * uMotion;
            float len = length(move);
            if (len > 0.0012) {
              move *= min(1.0, 0.024 / len);
              float t0 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), total = 1.0;
              for (int i = 0; i < 9; i++) {
                vec2 at = vUv + move * ((float(i) + t0) / 9.0 - 0.5);
                // The player's car must not smear over the road behind it: it stays sharp.
                float k = farAt(at) > min(d * 0.6, uCarFar) ? 1.0 : 0.0; c += clean(texture2D(tIn, at).rgb) * k; total += k;
              }
              c /= total;
            }
          }
        }
        ${LIGHTEN}
        if (uGlow > 0.0) c = mix(c, texture2D(tGlow, vUv).rgb / ${LEVELS - 1}.0, uGlow);
        vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.42;
        // Half way to an even grey: dark places stay darker than bright ones.
        c *= clamp(exp2(-(texture2D(tEye, vec2(0.5)).r + 1.75) * uAdapt), 0.5, 2.8);
        c *= uExposure * uGrade.x * vec3(1.0 + 0.22 * uGrade.z, 1.0, 1.0 - 0.25 * uGrade.z);
        c = film(c + uShade);
        float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = max(vec3(0.0), mix(vec3(lum), c, uGrade.y * 1.06));
        // A touch more contrast in the middle.
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.16);
        c = mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, vec3(lessThan(c, vec3(0.0031308))));
        c += (grain(gl_FragCoord.xy + uSeed) - 0.5) * (1.0 / 255.0 + 0.008 * (1.0 - lum));
        gl_FragColor = vec4(c, dot(c, vec3(0.299, 0.587, 0.114)));
      }`);

    // Finds edges that are still stepped and blends along them, then sharpens what is flat.
    this.edges = make({ tIn: { value: null }, uPx: { value: new THREE.Vector2() }, uSharp: { value: 0.35 }, uBlend: { value: 1 } }, `varying vec2 vUv; uniform sampler2D tIn; uniform vec2 uPx; uniform float uSharp; uniform float uBlend;
      void main() {
        vec4 m = texture2D(tIn, vUv);
        vec4 n = texture2D(tIn, vUv + vec2(0.0, uPx.y)), s = texture2D(tIn, vUv - vec2(0.0, uPx.y)), e = texture2D(tIn, vUv + vec2(uPx.x, 0.0)), w = texture2D(tIn, vUv - vec2(uPx.x, 0.0));
        float hi = max(m.a, max(max(n.a, s.a), max(e.a, w.a))), lo = min(m.a, min(min(n.a, s.a), min(e.a, w.a))), range = hi - lo;
        if (uBlend < 0.5 || range < max(0.045, hi * 0.125)) {
          vec3 low = min(m.rgb, min(min(n.rgb, s.rgb), min(e.rgb, w.rgb))), high = max(m.rgb, max(max(n.rgb, s.rgb), max(e.rgb, w.rgb)));
          vec3 sharp = m.rgb + (m.rgb * 4.0 - n.rgb - s.rgb - e.rgb - w.rgb) * uSharp;
          gl_FragColor = vec4(clamp(sharp, low - 0.03, high + 0.03), 1.0); return;
        }
        float nw = texture2D(tIn, vUv + vec2(-uPx.x, uPx.y)).a, ne = texture2D(tIn, vUv + uPx).a, sw = texture2D(tIn, vUv - uPx).a, se = texture2D(tIn, vUv + vec2(uPx.x, -uPx.y)).a;
        vec2 dir = vec2((nw + ne) - (sw + se), (nw + sw) - (ne + se));
        float least = max((nw + ne + sw + se) * 0.03125, 1.0 / 128.0);
        dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + least), -8.0, 8.0) * uPx;
        vec4 a = 0.5 * (texture2D(tIn, vUv - dir / 6.0) + texture2D(tIn, vUv + dir / 6.0)), b = a * 0.5 + 0.25 * (texture2D(tIn, vUv - dir * 0.5) + texture2D(tIn, vUv + dir * 0.5));
        gl_FragColor = vec4(b.a < lo || b.a > hi ? a.rgb : b.rgb, 1.0);
      }`);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** Size of the picture that is shown. While films are built from smaller pictures, those are smaller. */
  setSize(w: number, h: number): void {
    const k = this.film && !this.whole ? SHARE : 1, [sw, sh] = [Math.max(8, Math.round(w * k)), Math.max(8, Math.round(h * k))];
    this.target.setSize(sw, sh);
    if (this.film) { this.temporal.setSize(w, h); this.laid.setSize(sw, sh); }
    this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    for (const a of this.ao) a.setSize(Math.max(2, sw >> 1), Math.max(2, sh >> 1));
    this.ldr.setSize(w, h);
  }
  /** The next picture has nothing to do with the last one. */
  cut(): void { this.wasAt.x = Infinity; this.adapted = false; this.temporal.cut(); }
  /** Around drawing the world: a film needs every picture a hair's breadth beside the last. */
  begin(camera: THREE.PerspectiveCamera): void { if (this.film) this.temporal.begin(camera, this.target.width, this.target.height); }
  end(camera: THREE.PerspectiveCamera): void { if (this.film) this.temporal.end(camera); }
  private adapted = false;
  /** The drawing origin moved by this much. */
  shift(x: number, z: number): void { if (Number.isFinite(this.wasAt.x)) { this.was.multiply(this.now.makeTranslation(x, 0, z)); this.wasAt.x -= x; this.wasAt.z -= z; this.temporal.shiftWorld(x, z); } }

  private pass(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget | null): void {
    if (material.uniforms.tIn) material.uniforms.tIn.value = from.texture;
    (material.uniforms.uPx?.value as THREE.Vector2 | undefined)?.set(1 / from.width, 1 / from.height);
    this.quad.material = material;
    renderer.setRenderTarget(to);
    renderer.render(this.scene, this.camera);
  }

  finish(renderer: THREE.WebGLRenderer, shot: Shot): void {
    const clear = renderer.autoClear, m = this.mips, { camera } = shot, tan = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
    renderer.autoClear = false;
    this.lens.set(tan * camera.aspect, tan, 0, 0);
    this.nearFar.set(camera.near, camera.far);
    if (this.contact) {
      this.corners.uniforms.uMany!.value = this.contact > 1 ? 1 : 0;
      this.pass(renderer, this.corners, this.target, this.ao[0]!);
      for (const [x, y, from, to] of [[1, 0, 0, 1], [0, 1, 1, 0]] as const) { this.blur.uniforms.uWay!.value.set(x, y); this.pass(renderer, this.blur, this.ao[from]!, this.ao[to]!); }
    }
    // Where each point was in the last picture.
    this.now.copy(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    this.at.setFromMatrixPosition(camera.matrixWorld);
    const near = this.at.distanceTo(this.wasAt) < 6, same = near && shot.dt > 0;
    this.back.copy(this.was);
    this.was.copy(this.now);
    this.wasAt.copy(this.at);
    const lighten = (u: Record<string, THREE.IUniform>, on: boolean) => {
      u.tAo!.value = this.ao[0]!.texture;
      u.uAo!.value = on && this.contact ? 0.92 : 0;
      u.tAir!.value = shot.air;
      u.uAirOn!.value = on && shot.air ? 1 : 0;
      u.uExposure!.value = this.exposure;
    };
    let picture = this.target;
    if (this.film) {
      lighten(this.lay.uniforms, true);
      this.pass(renderer, this.lay, this.target, this.laid);
      picture = this.temporal.resolve((q, to) => this.pass(renderer, q, this.laid, to), this.laid.texture, { x: this.target.width, y: this.target.height }, camera, this.back, shot.car, near);
    }
    this.pass(renderer, this.down, picture, m[0]!);
    const glow = this.bloom && this.strength > 0;
    if (glow) {
      for (let i = 1; i < LEVELS; i++) this.pass(renderer, this.down, m[i - 1]!, m[i]!);
      // Back up again, adding each blurrier level; the first level stays a clean copy.
      for (let i = LEVELS - 1; i > 1; i--) this.pass(renderer, this.up, m[i]!, m[i - 1]!);
    }
    const [last, next] = this.eye as [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
    this.meter.uniforms.tEye!.value = last.texture;
    this.meter.uniforms.uStep!.value = this.adapted && shot.dt > 0 ? 1 - Math.exp(-shot.dt * 1.6) : 1;
    this.pass(renderer, this.meter, glow ? m[LEVELS - 1]! : m[0]!, next);
    this.eye.reverse();
    this.adapted = true;
    this.out.uniforms.tEye!.value = next.texture;
    const u = this.out.uniforms;
    lighten(u, !this.film);
    u.tGlow!.value = m[1]!.texture;
    u.uGlow!.value = glow ? 0.1 * this.strength : 0;
    u.uSeed!.value = shot.seed % 61;
    // The shutter stays open for the same time whatever the frame rate is.
    u.uMotion!.value = same && this.motion > 0 ? Math.min(3, (this.motion * 0.02) / shot.dt) : 0;
    u.uCar!.value.copy(shot.car);
    u.uCarFar!.value = this.at.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(shot.car).length() + 2.4;
    u.uView!.value.copy(camera.matrixWorld);
    this.pass(renderer, this.out, picture, this.smooth ? this.ldr : null);
    this.edges.uniforms.uBlend!.value = this.film ? 0 : 1;
    this.edges.uniforms.uSharp!.value = this.film ? 0.5 : 0.35;
    if (this.smooth) this.pass(renderer, this.edges, this.ldr, null);
    renderer.autoClear = clear;
  }
}
