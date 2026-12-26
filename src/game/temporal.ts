import * as THREE from 'three';
import { airUniforms } from './air.ts';

/** How much smaller each picture is drawn than it is shown. */
export const SHARE = 0.72;
const TURNS = 16;
/** Points that fill a pixel evenly, one after the other. */
const halton = (n: number, base: number): number => { let f = 1, r = 0; for (let i = n; i > 0; i = Math.floor(i / base)) { f /= base; r += f * (i % base); } return r; };

/**
 * Builds a fine picture out of many coarse ones, the way film games do. Each picture is drawn a
 * little smaller and shifted by part of a pixel; here it is laid over what the last pictures
 * showed of the same places. That smooths every edge and leaves time for a richer world.
 * Whatever has no counterpart in the last picture (something moved, or came into view) is held
 * within the colours around it, so it cannot leave a ghost.
 */
export class Temporal {
  readonly targets = [0, 1].map(() => new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: false }));
  readonly shift = new THREE.Vector2();
  private turn = 0;
  private fresh = true;
  private material: THREE.ShaderMaterial;
  private wasCar = new THREE.Matrix4();

  constructor(vertexShader: string, depth: string, room: () => Record<string, THREE.IUniform>) {
    this.material = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false, vertexShader,
      uniforms: { ...room(), tIn: { value: null }, tWas: { value: null }, uSmall: { value: new THREE.Vector2() }, uFull: { value: new THREE.Vector2() }, uShift: { value: this.shift }, uKeep: { value: 0 }, uBack: { value: new THREE.Matrix4() }, uView: { value: new THREE.Matrix4() }, uCar: { value: new THREE.Matrix4() }, uCarBack: { value: new THREE.Matrix4() } },
      fragmentShader: /* glsl */ `varying vec2 vUv; uniform sampler2D tIn; uniform sampler2D tWas; uniform vec2 uSmall; uniform vec2 uFull; uniform vec2 uShift; uniform float uKeep;
        uniform mat4 uBack; uniform mat4 uView; uniform mat4 uCar; uniform mat4 uCarBack; ${depth}
        // Very bright points are held down while averaging, or they would flicker.
        vec3 calm(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
        vec3 wake(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 0.002); }
        vec3 split(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }
        vec3 join(vec3 c) { return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
        vec3 past(vec2 uv) {
          // A sharp look-up: a plain one would blur the picture a little more every time.
          vec2 p = uv * uFull, c = floor(p - 0.5) + 0.5, f = p - c, w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2;
          vec2 a = (c - 1.0) / uFull, b = (c + 2.0) / uFull, m = (c + w2 / w12) / uFull;
          float k0 = w12.x * w0.y, k1 = w0.x * w12.y, k2 = w12.x * w12.y, k3 = w3.x * w12.y, k4 = w12.x * w3.y;
          vec3 s = calm(texture2D(tWas, vec2(m.x, a.y)).rgb) * k0 + calm(texture2D(tWas, vec2(a.x, m.y)).rgb) * k1 + calm(texture2D(tWas, m).rgb) * k2 + calm(texture2D(tWas, vec2(b.x, m.y)).rgb) * k3 + calm(texture2D(tWas, vec2(m.x, b.y)).rgb) * k4;
          return max(s / (k0 + k1 + k2 + k3 + k4), 0.0);
        }
        void main() {
          // uShift: how far this picture was moved, in its own pixels.
          vec2 at = vUv * uSmall + uShift, mid = floor(at) + 0.5; vec3 sum = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0); float total = 0.0, best = 0.0, quick = 0.0, near = 1e9; vec2 nearAt = vUv;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 q = mid + vec2(float(x), float(y)), o = q - at; vec4 s = texture2D(tIn, q / uSmall); vec3 c = split(calm(s.rgb)); float w = exp(-dot(o, o) * 2.3);
            sum += c * w; total += w; best = max(best, w); m1 += c; m2 += c * c; quick = max(quick, (1.0 - s.a) * step(abs(o.x) + abs(o.y), 1.6));
            if ((x + y) % 2 == 0) { float d = farAt(q / uSmall); if (d < near) { near = d; nearAt = vUv + vec2(float(x), float(y)) / uSmall; } }
          }
          vec3 now = sum / total;
          // Where was this place in the last picture? What belongs to the player's car moved along with it.
          vec3 w = (uView * vec4(placeAt(nearAt, min(near, 2000.0)), 1.0)).xyz, own = (uCar * vec4(w, 1.0)).xyz, size = abs(own);
          if (size.x < 1.25 && size.y < 1.6 && size.z < 2.9 && own.y > -0.42) w = (uCarBack * vec4(own, 1.0)).xyz;
          vec4 q = uBack * vec4(w, 1.0); vec2 was = vUv + (q.xy / q.w * 0.5 + 0.5 - nearAt);
          float keep = uKeep * step(max(abs(was.x - 0.5), abs(was.y - 0.5)), 0.5) * step(0.0, q.w);
          if (keep > 0.0) {
            m1 /= 9.0; vec3 wide = sqrt(max(m2 / 9.0 - m1 * m1, 0.0)) * 1.35 + 0.002, old = split(past(was)), off = old - m1, over = abs(off / wide); float much = max(over.x, max(over.y, over.z));
            if (much > 1.0) old = m1 + off / much;
            // A sample right on this spot counts more than one from beside it.
            float fast = length((was - vUv) * uFull), part = mix(0.045, 0.14, best) + min(fast * 0.0012, 0.05);
            now = mix(old, now, mix(1.0, max(part, clamp(quick * 3.0, 0.0, 0.85)), keep));
          }
          gl_FragColor = vec4(wake(max(join(now), 0.0)), 1.0);
        }`,
    });
  }
  setSize(w: number, h: number): void { for (const t of this.targets) t.setSize(w, h); this.fresh = true; }
  cut(): void { this.fresh = true; this.turn = 0; }

  /** Moves the camera by part of a pixel for the picture that is about to be drawn. */
  begin(camera: THREE.PerspectiveCamera, w: number, h: number): void {
    const k = (this.turn++ % TURNS) + 1;
    this.shift.set(this.fresh ? 0 : halton(k, 2) - 0.5, this.fresh ? 0 : halton(k, 3) - 0.5);
    airUniforms.uGrain.value = k;
    const e = camera.projectionMatrix.elements;
    e[8]! += (-this.shift.x * 2) / w;
    e[9]! += (-this.shift.y * 2) / h;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  end(camera: THREE.PerspectiveCamera): void { airUniforms.uGrain.value = 0; camera.updateProjectionMatrix(); }

  /** `back`: from the world to the last picture. `car`: from the world to the player's car, now. */
  resolve(pass: (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget) => void, from: THREE.Texture, small: { x: number; y: number }, camera: THREE.PerspectiveCamera, back: THREE.Matrix4, car: THREE.Matrix4, same: boolean): THREE.WebGLRenderTarget {
    const u = this.material.uniforms, [was, to] = this.targets as [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
    u.tIn!.value = from;
    u.tWas!.value = was.texture;
    u.uSmall!.value.set(small.x, small.y);
    u.uFull!.value.set(to.width, to.height);
    u.uKeep!.value = same && !this.fresh ? 1 : 0;
    u.uBack!.value.copy(back);
    u.uView!.value.copy(camera.matrixWorld);
    u.uCar!.value.copy(car);
    u.uCarBack!.value.copy(this.wasCar);
    this.wasCar.copy(car).invert();
    pass(this.material, to);
    this.targets.reverse();
    this.fresh = false;
    return to;
  }
  /** The drawing origin moved by this much. */
  shiftWorld(x: number, z: number): void { this.wasCar.premultiply(new THREE.Matrix4().makeTranslation(-x, 0, -z)); }
}
