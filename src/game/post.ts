import * as THREE from 'three';

const LEVELS = 5;
/**
 * One pixel without a valid brightness (not a number, or infinite) would grow into a black box
 * in the glow. Graphics cards produce them where software drawing does not, so every picture is
 * checked: comparing with an invalid number is always false.
 */
const CLEAN = `vec3 clean(vec3 c) { return vec3(c.r > 0.0 ? min(c.r, 400.0) : 0.0, c.g > 0.0 ? min(c.g, 400.0) : 0.0, c.b > 0.0 ? min(c.b, 400.0) : 0.0); }`;
const quadVertex = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** The picture is drawn in bright, unclipped light first. This adds the glow around lights and turns it into screen colours. */
export class Post {
  bloom = true;
  strength = 1;
  readonly target: THREE.WebGLRenderTarget;
  /** Brightness, colour and warmth, for photo mode. */
  readonly grade = new THREE.Vector3(1, 1, 0);
  set samples(n: number) { if (this.target.samples !== n) { this.target.samples = n; this.target.dispose(); } }
  /** Half-size copy of the last picture. Raindrops on the windscreen look through it. */
  get small(): THREE.Texture { return this.mips[0]!.texture; }
  private mips: THREE.WebGLRenderTarget[] = [];
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private down: THREE.ShaderMaterial;
  private up: THREE.ShaderMaterial;
  private out: THREE.ShaderMaterial;

  constructor() {
    this.target = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 4 });
    for (let i = 0; i < LEVELS; i++) this.mips.push(new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: false }));
    const make = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string, extra: THREE.ShaderMaterialParameters = {}) =>
      new THREE.ShaderMaterial({ uniforms, vertexShader: quadVertex, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
    this.down = make({ tIn: { value: null }, uPx: { value: new THREE.Vector2() } }, `varying vec2 vUv; uniform sampler2D tIn; uniform vec2 uPx; ${CLEAN}
      void main() { vec3 c = vec3(0.0);
        c += min(clean(texture2D(tIn, vUv).rgb), vec3(60.0)) * 0.25;
        for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0); c += min(clean(texture2D(tIn, vUv + o * uPx).rgb), vec3(60.0)) * 0.125; c += min(clean(texture2D(tIn, vUv + vec2(i < 2 ? o.x * 2.0 : 0.0, i < 2 ? 0.0 : o.y * 2.0) * uPx).rgb), vec3(60.0)) * 0.0625; }
        gl_FragColor = vec4(c, 1.0); }`);
    this.up = make({ tIn: { value: null }, uPx: { value: new THREE.Vector2() } }, `varying vec2 vUv; uniform sampler2D tIn; uniform vec2 uPx;
      void main() { vec3 c = texture2D(tIn, vUv).rgb * 4.0;
        for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0); c += texture2D(tIn, vUv + o * uPx).rgb; c += 2.0 * texture2D(tIn, vUv + vec2(i < 2 ? o.x : 0.0, i < 2 ? 0.0 : o.y) * uPx).rgb; }
        gl_FragColor = vec4(c / 16.0, 1.0); }`, { transparent: true, blending: THREE.AdditiveBlending });
    this.out = make({ tIn: { value: null }, tGlow: { value: null }, uGlow: { value: 0 }, uSeed: { value: 0 }, uGrade: { value: this.grade } }, `varying vec2 vUv; uniform sampler2D tIn; uniform sampler2D tGlow; uniform float uGlow; uniform float uSeed; uniform vec3 uGrade; ${CLEAN}
      void main() { vec3 c = clean(texture2D(tIn, vUv).rgb);
        if (uGlow > 0.0) c = mix(c, texture2D(tGlow, vUv).rgb / ${LEVELS - 1}.0, uGlow);
        vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.32;
        c *= uGrade.x * vec3(1.0 + 0.22 * uGrade.z, 1.0, 1.0 - 0.25 * uGrade.z);
        c = max(vec3(0.0), mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, uGrade.y));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy + uSeed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0; }`, { toneMapped: true });
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  setSize(w: number, h: number): void {
    this.target.setSize(w, h);
    this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
  }

  private pass(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget | null): void {
    material.uniforms.tIn!.value = from.texture;
    (material.uniforms.uPx?.value as THREE.Vector2 | undefined)?.set(1 / from.width, 1 / from.height);
    this.quad.material = material;
    renderer.setRenderTarget(to);
    renderer.render(this.scene, this.camera);
  }

  finish(renderer: THREE.WebGLRenderer, seed: number): void {
    const clear = renderer.autoClear, m = this.mips;
    renderer.autoClear = false;
    this.pass(renderer, this.down, this.target, m[0]!);
    const glow = this.bloom && this.strength > 0;
    if (glow) {
      for (let i = 1; i < LEVELS; i++) this.pass(renderer, this.down, m[i - 1]!, m[i]!);
      // Back up again, adding each blurrier level; the first level stays a clean copy.
      for (let i = LEVELS - 1; i > 1; i--) this.pass(renderer, this.up, m[i]!, m[i - 1]!);
    }
    this.out.uniforms.tGlow!.value = m[1]!.texture;
    this.out.uniforms.uGlow!.value = glow ? 0.09 * this.strength : 0;
    this.out.uniforms.uSeed!.value = seed % 61;
    this.pass(renderer, this.out, this.target, null);
    renderer.autoClear = clear;
  }
}
