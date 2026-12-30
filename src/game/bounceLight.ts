import * as THREE from 'three';
import { airUniforms, LAMP_AT } from './air.ts';

/** Metres between two probes, probes along one side, directions they look in, and the two heights they hang at. */
const GAP = 4, SIDE = 160, WAYS = 16, HIGH = [1.8, 14] as const;
/** Light needs a few rounds to come back from the second and third wall. */
const ROUNDS = 3;
/** Real walls send back a little less, but the eye expects to see it. */
const GAIN = 2;

/**
 * Walls and streets throw light at each other: a sunny brick front warms the pavement across the street,
 * a lit road brightens the houses above it. Probes over the town look around in the picture of the city
 * from above, find the nearest wall, and work out how much of it the sun reaches. They look one way per
 * picture, so a round takes a quarter of a second and nobody can feel it. Finished rounds feed the next
 * one, which lets light bounce more than once.
 *
 * One picture holds everything: three columns (light from all around, how much of it comes from the
 * east, how much from the south) and two rows (street level, fourth floor). Colour is light from walls,
 * the last number is light from sunny ground.
 */
export class BounceLight {
  /** 0 switches it off. */
  strength = 1;
  /** Rounds finished since the start. */
  rounds = 0;
  private targets = [0, 1].map(() => new THREE.WebGLRenderTarget(SIDE * 3, SIDE * 2, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }));
  private areas = [new THREE.Vector3(Infinity, 0, SIDE * GAP), new THREE.Vector3(Infinity, 0, SIDE * GAP)];
  /** Which of the two is on show; the other one is being painted. */
  private shown = 0;
  private turn = 0;
  private left = ROUNDS;
  private sun = new THREE.Vector3();
  private city = -1;
  private night = -1;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private uniforms = {
    uCity: airUniforms.uCity, uCityArea: airUniforms.uCityArea, uLamps: airUniforms.uLamps, uLampArea: airUniforms.uLampArea, uTown: airUniforms.uTown,
    uArea: { value: new THREE.Vector3() }, uSunward: { value: new THREE.Vector3(0, 1, 0) }, uRay: { value: new THREE.Color() }, uSky: { value: new THREE.Color() }, uNight: { value: 0 },
    uTurn: { value: 0 }, uBefore: { value: null as THREE.Texture | null }, uBeforeArea: { value: new THREE.Vector3() },
  };

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms, depthTest: false, depthWrite: false, toneMapped: false, transparent: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        const float SIDE = ${SIDE}.0;
        uniform sampler2D uCity; uniform vec3 uCityArea; uniform vec3 uArea; uniform vec3 uSunward; uniform vec3 uRay; uniform vec3 uSky; uniform float uTurn; uniform float uNight;
        uniform sampler2D uBefore; uniform vec3 uBeforeArea;
        ${LAMP_AT}
        vec4 over(vec2 xz, float lod) {
          vec2 q = (xz - uCityArea.xy) / uCityArea.z, e = 0.5 - abs(q);
          return textureLod(uCity, vec2(q.x, -q.y) + 0.5, lod) * smoothstep(0.0, 0.03, min(e.x, e.y));
        }
        /** Everything below this height is in the shadow of some house. */
        float shade(vec2 p) {
          float flat2 = max(length(uSunward.xz), 0.001), rise = uSunward.y / flat2, top = -1.0, d = 3.0; vec2 way = uSunward.xz / flat2;
          for (int k = 0; k < 8; k++) { top = max(top, over(p + way * d, clamp(log2(d * 0.1), 0.0, 4.0)).a - d * rise); d *= 1.7; }
          return top;
        }
        /** What the last round found, for a wall at this place that looks along n. */
        vec3 before(vec2 xz, float y, vec2 n) {
          vec2 uv = (xz - uBeforeArea.xy) / uBeforeArea.z + 0.5; if (min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)) < 0.01) return vec3(0.0);
          float row = step(8.0, y); vec2 at = vec2(uv.x / 3.0, (uv.y + row) * 0.5);
          return max(textureLod(uBefore, at, 0.0).rgb + textureLod(uBefore, at + vec2(1.0 / 3.0, 0.0), 0.0).rgb * n.x + textureLod(uBefore, at + vec2(2.0 / 3.0, 0.0), 0.0).rgb * n.y, 0.0);
        }
        float across(float f) { return 0.5 * f + 0.25 * sin(2.0 * f); }
        void main() {
          vec2 px = floor(gl_FragCoord.xy); float column = floor(px.x / SIDE), row = floor(px.y / SIDE), y = row < 0.5 ? ${HIGH[0].toFixed(1)} : ${HIGH[1].toFixed(1)};
          vec2 at = uArea.xy + ((mod(px, SIDE) + 0.5) / SIDE - 0.5) * uArea.z;
          if (over(at, 0.0).a > y) {
            // A probe inside a house steps out of it, so walls next to it find light and not the dark.
            float free = 0.0; vec2 to = at;
            for (int k = 0; k < 16; k++) { float a = float(k) * 0.785398, r = k < 8 ? 4.5 : 10.0; vec2 q = at + vec2(cos(a), sin(a)) * r; if (free < 0.5 && over(q, 0.0).a <= y) { to = q; free = 1.0; } }
            if (free < 0.5) { gl_FragColor = vec4(0.0); return; }
            at = to;
          }
          float turn = (uTurn + 0.5) * ${((Math.PI * 2) / WAYS).toFixed(7)}, d = 2.0, near = 0.0, hit = 0.0; vec2 way = vec2(cos(turn), sin(turn)); vec4 c;
          for (int k = 0; k < 11; k++) { c = over(at + way * d, clamp(log2(d * 0.1), 0.0, 4.0)); if (c.a > y + 0.2) { hit = 1.0; break; } near = d; d *= 1.5; }
          vec3 all = vec3(0.0), flat3 = vec3(0.0); float ground = 0.0, groundFlat = 0.0;
          if (hit > 0.5) {
            for (int k = 0; k < 5; k++) { float m = (near + d) * 0.5; if (over(at + way * m, 0.0).a > y + 0.2) d = m; else near = m; }
            vec2 w = at + way * d; c = over(w + way * 1.2, 0.0); float top = max(c.a, y + 0.2);
            vec2 g = vec2(over(w + vec2(2.0, 0.0), 1.0).a - over(w - vec2(2.0, 0.0), 1.0).a, over(w + vec2(0.0, 2.0), 1.0).a - over(w - vec2(0.0, 2.0), 1.0).a), n = length(g) > 0.5 ? -normalize(g) : -way;
            if (dot(n, -way) < 0.15) n = -way;
            float face = max(dot(n, uSunward.xz), 0.0), dark = face > 0.0 ? clamp(shade(w + n * 2.0), 0.0, top) : top, far = max(d, 1.0), f0 = atan(-y / far), f1 = atan((dark - y) / far), f2 = atan((top - y) / far), lamp = atan((min(top, 7.0) - y) / far);
            // Windows are a good part of every front, and dark by day.
            vec3 tone = c.rgb * 0.72, calm = tone * (uSky + before(w + n * 2.5, y, n) * 0.3183), sunny = tone * uRay * face, lit = tone * lampAt(vec3(w.x + n.x, 0.0, w.y + n.y)) * uNight * 0.09;
            all = calm * (sin(f2) - sin(f0)) + sunny * (sin(f2) - sin(f1)) + lit * max(sin(lamp) - sin(f0), 0.0);
            flat3 = calm * (across(f2) - across(f0)) + sunny * (across(f2) - across(f1)) + lit * max(across(lamp) - across(f0), 0.0);
          } else d = 400.0;
          // Three spots on the ground this way, from close by to further off.
          float f = -1.5708;
          for (int k = 0; k < 3; k++) {
            float to = k == 0 ? -0.9 : k == 1 ? -0.45 : 0.0, r = y / tan(k == 0 ? 1.15 : k == 1 ? 0.65 : 0.2);
            if (r < d) { float sun = 1.0 - smoothstep(0.0, 1.5, shade(at + way * r)); ground += sun * (sin(to) - sin(f)); groundFlat += sun * (across(to) - across(f)); }
            f = to;
          }
          const float SLICE = ${((Math.PI * 2) / WAYS).toFixed(7)};
          gl_FragColor = column < 0.5 ? vec4(all, ground) * 0.25 * SLICE : vec4(flat3, groundFlat) * 0.5 * SLICE * (column < 1.5 ? way.x : way.y);
        }`,
    }));
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  /** The drawing origin moved by this much. */
  shift(x: number, z: number): void {
    for (const a of this.areas) { a.x -= x; a.y -= z; }
    airUniforms.uBackArea.value.x -= x; airUniforms.uBackArea.value.y -= z;
    this.again();
  }
  /** Something changed that a finished round does not know yet. */
  again(): void { this.left = ROUNDS; }
  /** The next picture works everything out at once. Costs some 35 ms, so only for what the player does in the menu. */
  anew(): void { this.fresh = true; }
  private fresh = false;

  /** Call after the city from above and the lamps are painted. `city` counts how often that picture was painted. */
  render(renderer: THREE.WebGLRenderer, x: number, z: number, sunward: THREE.Vector3, sun: THREE.DirectionalLight, city: number): void {
    const u = this.uniforms, back = airUniforms.uBackArea.value, show = this.areas[this.shown]!;
    back.w = this.strength * GAIN;
    if (this.strength <= 0) { this.left = ROUNDS; return; }
    const night = airUniforms.uNight.value, away = Math.max(Math.abs(x - show.x), Math.abs(z - show.y));
    // The clock was moved, or the car was put down somewhere else: nothing on show is true any more.
    // When the moon takes over from the sun by itself, the change comes softly instead.
    const jump = this.fresh || away > (SIDE * GAP) / 3;
    if (this.fresh) { this.fresh = false; this.again(); }
    if (this.sun.distanceToSquared(sunward) > 1e-4 || city !== this.city || Math.abs(night - this.night) > 0.03 || away > GAP * 14) {
      this.sun.copy(sunward); this.city = city; this.night = night;
      this.again();
    }
    // After a jump everything is worked out at once, from the beginning.
    if (jump) this.turn = 0;
    let turns = jump ? WAYS * ROUNDS : 1;
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    for (; turns > 0 && this.left > 0; turns--) {
      const next = 1 - this.shown, area = this.areas[next]!;
      renderer.setRenderTarget(this.targets[next]!);
      if (this.turn === 0) {
        area.set(Math.round(x / (GAP * 4)) * GAP * 4, Math.round(z / (GAP * 4)) * GAP * 4, SIDE * GAP);
        u.uArea.value.copy(area);
        u.uSunward.value.copy(sunward);
        u.uRay.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
        u.uSky.value.copy(airUniforms.uWallLight.value);
        u.uNight.value = night;
        u.uBefore.value = this.targets[this.shown]!.texture;
        u.uBeforeArea.value.copy(this.areas[this.shown]!);
        if (!Number.isFinite(u.uBeforeArea.value.x)) u.uBeforeArea.value.set(1e7, 1e7, SIDE * GAP);
        const alpha = renderer.getClearAlpha();
        renderer.getClearColor(this.old);
        renderer.setClearColor(0x000000, 0);
        renderer.clear(true, false, false);
        renderer.setClearColor(this.old, alpha);
      }
      u.uArea.value.copy(area);
      u.uTurn.value = this.turn;
      renderer.render(this.scene, this.camera);
      if (++this.turn < WAYS) continue;
      this.turn = 0;
      this.left--;
      this.rounds++;
      this.shown = next;
      airUniforms.uBack.value = this.targets[next]!.texture;
      back.set(area.x, area.y, area.z, this.strength * GAIN);
      // Asphalt, paving and grass send back about a sixth of the sun that falls on them.
      airUniforms.uBackGround.value.copy(u.uRay.value).multiplyScalar(Math.max(sunward.y, 0)).multiply(GROUND);
    }
    renderer.setRenderTarget(null);
    renderer.autoClear = clear;
  }
  private old = new THREE.Color();
}
const GROUND = new THREE.Color(0.19, 0.18, 0.165);
