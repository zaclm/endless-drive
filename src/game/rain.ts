import * as THREE from 'three';
import { mulberry32 } from '../sim/core/rng.ts';
import { wiperAngle, type Wipers } from '../sim/weather/weather.ts';
import { airUniforms, LAMP_AT } from './air.ts';
import { NOT_MIRRORED } from './mirror.ts';

const DROPS = 9000;
const BOX = new THREE.Vector3(30, 15, 30);

/** Falling rain in a box that travels with the camera. The graphics card moves every drop. */
export class RainStreaks {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private fall = new THREE.Vector3();
  private eye = new THREE.Vector3();
  private moved = new THREE.Vector3();
  private uniforms = {
    uFall: { value: this.fall }, uBox: { value: BOX }, uVel: { value: new THREE.Vector3() }, uLight: { value: new THREE.Color() }, uAmount: { value: 0 },
    uBeam: { value: new THREE.Vector4() }, uBeamDir: { value: new THREE.Vector3(0, 0, 1) }, uNight: airUniforms.uNight, uLamps: airUniforms.uLamps, uLampArea: airUniforms.uLampArea,
  };

  constructor(scene: THREE.Scene) {
    const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), rand = mulberry32(3);
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: DROPS * 4 }, () => rand()), 4));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      vertexShader: `attribute vec4 aSeed; uniform vec3 uFall; uniform vec3 uBox; uniform vec3 uVel; uniform vec3 uLight; uniform float uNight; uniform vec4 uBeam; uniform vec3 uBeamDir; varying vec4 vC;
        ${LAMP_AT}
        void main() {
          vec3 p = mod(aSeed.xyz * uBox + uFall - cameraPosition, uBox) - uBox * 0.5 + cameraPosition;
          vec3 to = p - cameraPosition; float dist = length(to);
          vec3 streak = uVel * 0.016, wide = normalize(cross(streak, to)) * (0.0022 + 0.0011 * dist * 0.35);
          vec3 at = p + streak * (position.y - 0.5) + wide * position.x * 2.0;
          vec3 light = uLight + lampAt(p) * uNight * 0.55 * (1.0 - smoothstep(6.0, 13.0, p.y));
          vec3 b = p - uBeam.xyz; float along = dot(b, uBeamDir), off = length(b - uBeamDir * along);
          light += vec3(1.0, 0.93, 0.8) * uBeam.w * step(0.0, along) * smoothstep(0.42, 0.1, off / (along + 1.5)) / (1.0 + along * 0.18);
          vC = vec4(light, smoothstep(1.3, 3.0, dist) * (1.0 - smoothstep(0.32, 0.5, length(to.xz) / uBox.x)) * (0.16 + 0.16 * aSeed.w));
          gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
        }`,
      // Where drops fall the picture's alpha goes down, which tells the film not to average them away.
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      fragmentShader: 'varying vec4 vC; void main() { gl_FragColor = vC; }',
    }));
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(NOT_MIRRORED);
    this.mesh.renderOrder = 50;
    scene.add(this.mesh);
  }

  update(dt: number, amount: number, wind: { x: number; z: number }, camera: THREE.Camera, carSpeed: THREE.Vector3, light: THREE.Color): void {
    this.mesh.geometry.instanceCount = Math.round(DROPS * Math.min(1, amount));
    this.mesh.visible = amount > 0.01;
    if (!this.mesh.visible) return;
    const f = this.fall, v = this.moved.set(wind.x, -10.5, wind.z);
    f.addScaledVector(v, dt);
    f.set(wrap(f.x, BOX.x), wrap(f.y, BOX.y), wrap(f.z, BOX.z));
    // Seen from a moving car the drops slant towards you.
    this.uniforms.uVel.value.copy(v).sub(carSpeed);
    this.uniforms.uLight.value.copy(light);
    this.eye.copy(camera.position);
  }
  beam(at: THREE.Vector3, dir: THREE.Vector3, power: number): void {
    this.uniforms.uBeam.value.set(at.x, at.y, at.z, power);
    this.uniforms.uBeamDir.value.copy(dir);
  }
}
const wrap = (v: number, n: number): number => ((v % n) + n) % n;

/** Pivot across (seen from inside, metres from the middle), blade length, first angle, sweep. */
const BLADES = [[-0.52, 0.6, 0.07, 1.62], [0.1, 0.52, 0.07, 1.75]] as const;
/** Bottom and top edge of the glass in car coordinates: half width, height, forward. */
type Edge = readonly [number, number, number];
const LOW: Edge = [0.68, 0.945, 1.1], TOP: Edge = [0.6, 1.345, 0.4];

/** The windscreen from the driver's seat: drops that gather, and blades that wipe them away. */
export class Windscreen {
  readonly glass: THREE.Mesh;
  readonly blades = new THREE.Group();
  private arms: THREE.Group[] = [];
  readonly uniforms = {
    uScene: { value: null as THREE.Texture | null }, uSize: { value: new THREE.Vector2(1, 1) }, uDrops: { value: 0 }, uRain: airUniforms.uRain, uTime: airUniforms.uTime,
    uWipe: { value: new THREE.Vector3(60, 1, 0) }, uNoise: airUniforms.uNoise,
  };

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(12, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(8, 2));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    const wipers = BLADES.map(([x, len, from, sweep]) => `since = min(since, wiped(q - vec2(${x.toFixed(3)}, -0.02), ${len.toFixed(3)}, ${from.toFixed(3)}, ${sweep.toFixed(3)}));`).join('\n');
    this.glass = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      vertexShader: 'varying vec2 vQ; void main() { vQ = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vQ; uniform sampler2D uScene; uniform sampler2D uNoise; uniform vec2 uSize; uniform float uDrops; uniform float uRain; uniform float uTime; uniform vec3 uWipe;
        float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        // Seconds since the blade last passed this spot. Outside its reach: long ago.
        float wiped(vec2 d, float len, float from, float sweep) {
          float r = length(d), k = (atan(d.y, d.x) - from) / sweep;
          if (r < 0.1 || r > len || k < 0.0 || k > 1.0) return 40.0;
          float there = acos(1.0 - 2.0 * k) / 6.28318 * uWipe.y, back = uWipe.y - there, whole = uWipe.y + uWipe.z;
          return uWipe.x >= back ? uWipe.x - back : uWipe.x >= there ? uWipe.x - there : uWipe.x + whole - back;
        }
        void main() {
          vec2 q = vQ; float since = 40.0;
          ${wipers}
          vec2 bend = vec2(0.0); float mask = 0.0;
          for (int k = 0; k < 3; k++) {
            float cells = k == 0 ? 38.0 : k == 1 ? 80.0 : 150.0;
            vec2 g = q * cells; g.x += 0.5 * mod(floor(g.y), 2.0);
            vec2 id = floor(g) + float(k) * 57.0; float h = hash1(id), h2 = hash1(id.yx + 5.0);
            float born = h * (k == 0 ? 14.0 : k == 1 ? 6.0 : 2.4) / max(uRain, 0.12);
            float size = smoothstep(born, born + 0.35, since) * step(h2, k == 0 ? 0.2 : k == 1 ? 0.32 : 0.45) * (0.17 + 0.22 * fract(h2 * 13.0)) * uDrops;
            vec2 d = fract(g) - 0.5 - 0.3 * (vec2(h, h2) - 0.5); d.y *= 0.82;
            float r = length(d);
            if (size > 0.02 && r < size) { bend = d / size; mask = smoothstep(1.0, 0.75, r / size); break; }
          }
          vec2 uv = gl_FragCoord.xy / uSize;
          // Just behind the blade a thin film of water smears the view for a moment.
          float film = exp(-since * 9.0) * uDrops * 0.55;
          if (mask <= 0.0 && film < 0.01) discard;
          vec3 through = texture2D(uScene, clamp(uv - bend * vec2(0.05, 0.085), 0.002, 0.998)).rgb;
          through = through * (0.85 + 0.25 * bend.y) + 0.015 * smoothstep(0.35, 0.0, length(bend - vec2(-0.35, 0.45)));
          if (mask <= 0.0) through = texture2D(uScene, uv + (texture2D(uNoise, q * vec2(1.5, 9.0)).rg - 0.5) * 0.03).rgb;
          gl_FragColor = vec4(through, max(mask * 0.8, film));
        }`,
    }));
    this.glass.frustumCulled = false;
    this.glass.renderOrder = 60;
    this.glass.layers.set(NOT_MIRRORED);

    const black = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.6 });
    this.place(LOW, TOP);
    for (const [x, len] of BLADES) {
      const arm = new THREE.Group();
      arm.position.set(-x, -0.02, 0.012);
      const bar = (w: number, h: number, d: number, at: number, z: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(-at, 0, z), black); m.layers.set(NOT_MIRRORED); arm.add(m); };
      // The arm, the frame of the blade, its joint and the rubber on the glass.
      bar(len * 0.62, 0.009, 0.005, len * 0.31, 0.017);
      bar(len - 0.1, 0.0075, 0.007, (len + 0.1) / 2, 0.009);
      bar(0.05, 0.013, 0.01, len * 0.6, 0.012);
      bar(len - 0.1, 0.0035, 0.008, (len + 0.1) / 2, 0.002);
      this.arms.push(arm);
      this.blades.add(arm);
    }
  }

  /** Puts glass and blades onto the windscreen of this car, given by its lower and its upper corner. */
  place(low: Edge, top: Edge): void {
    const g = this.glass.geometry, slope = Math.hypot(top[1] - low[1], top[2] - low[2]);
    (g.getAttribute('position') as THREE.BufferAttribute).set([low[0], low[1], low[2], -low[0], low[1], low[2], top[0], top[1], top[2], -top[0], top[1], top[2]]).needsUpdate = true;
    // Metres on the glass: x to the right as the driver sees it, y up.
    (g.getAttribute('uv') as THREE.BufferAttribute).set([-low[0], 0, low[0], 0, -top[0], slope, top[0], slope]).needsUpdate = true;
    // The blades lie on the outside; at rest they are half hidden behind the edge of the bonnet.
    this.blades.position.set(0, low[1] - 0.035, low[2] + 0.03);
    this.blades.rotation.x = -Math.atan2(low[2] - top[2], top[1] - low[1]);
  }

  update(w: Wipers, wet: number, inside: boolean): void {
    const a = wiperAngle(w);
    this.arms.forEach((arm, i) => { arm.rotation.z = -(BLADES[i]![2] + BLADES[i]![3] * a); });
    this.glass.visible = inside && wet > 0.01;
    this.uniforms.uDrops.value = Math.min(1, wet);
    this.uniforms.uWipe.value.set(w.t, w.stroke, w.rest);
  }
}
