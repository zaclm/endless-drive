/** Values and shader code shared by everything that stands outside: haze, lamp light, wet ground. */
import * as THREE from 'three';
import { noiseTexture } from './textures.ts';

export const airUniforms = {
  /** 0 by day, 1 at night: windows, lamps and signs light up. */
  uNight: { value: 0 },
  /** Share of windows that are lit. */
  uLit: { value: 1 },
  /** 0 dry, 1 soaked. */
  uWet: { value: 0 },
  /** 0..1, how hard it rains. */
  uRain: { value: 0 },
  uTime: { value: 0 },
  /** Height of the ground at the car, and how built up it is there: 1 in a city, 0 in the open. */
  uBase: { value: 0 },
  uTown: { value: 1 },
  /** Glow around a low sun, and the direction towards it. */
  uGlow: { value: new THREE.Color(0, 0, 0) },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  /** Drawing origin in the world, wrapped to 1024 m, so patterns on the ground stay where they are. */
  uOrigin: { value: new THREE.Vector2() },
  uNoise: { value: null as THREE.Texture | null },
  /** Lamp light seen from above, and the square it covers: centre x, z and size. */
  uLamps: { value: null as THREE.Texture | null },
  uLampArea: { value: new THREE.Vector3(0, 0, 1) },
  /** The street upside down, for wet roads. */
  uMirror: { value: null as THREE.Texture | null },
  uMirrorMatrix: { value: new THREE.Matrix4() },
  uMirrorOn: { value: 0 },
};

/**
 * Air that thickens with distance. Close to the ground it hides the end of the loaded
 * world; higher up it is thinner, so far towers stand above the haze as a skyline.
 * `fogNear` is how far one can see in fog. The haze takes the colour of the sky behind it.
 */
export function installHaze(): void {
  airUniforms.uNoise.value ??= noiseTexture();
  THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nuniform float uBase;\nvarying vec3 vFogView;\nvarying float vFogHeight;\n#endif';
  THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
    vFogView = mvPosition.xyz;
    vFogHeight = dot(viewMatrix[1].xyz, mvPosition.xyz - viewMatrix[3].xyz) - uBase;
  #endif`;
  THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; uniform vec3 uGlow; uniform vec3 uSunDir;
    varying vec3 vFogView; varying float vFogHeight;
    ${GLOW}
  #endif`;
  THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
    float fogDepth = length(vFogView);
    float hazeD = fogDepth / fogFar;
    float hazeLow = 1.0 - exp(-3.6 * pow(hazeD, 2.1));
    float hazeHigh = 1.0 - exp(-hazeD * 0.62);
    float fogFactor = mix(hazeLow, min(hazeLow, hazeHigh), smoothstep(12.0, 95.0, vFogHeight));
    fogFactor = max(fogFactor, 1.0 - exp(-pow(fogDepth / fogNear, 1.6)));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor + uGlow * sunSide(vFogView * mat3(viewMatrix), uSunDir), fogFactor);
  #endif`;
}
/** How much of the sunset colour lies in a direction along the horizon. */
export const GLOW = /* glsl */ `
  float sunSide(vec3 d, vec3 sun) {
    float s = max(dot(normalize(d.xz + 1e-5), normalize(sun.xz + 1e-5)), 0.0);
    return 0.6 * pow(s, 8.0) + 0.25 * s * s;
  }`;

export const NOISE = /* glsl */ `
  float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash1(i), hash1(i + vec2(1, 0)), f.x), mix(hash1(i + vec2(0, 1)), hash1(i + vec2(1, 1)), f.x), f.y); }
  // How much of this pixel lies between a and b on a line that repeats every 1. Softens into the average far away.
  float span(float f, float a, float b, float w) {
    float c = smoothstep(a - w, a + w, f) - smoothstep(b - w, b + w, f);
    return mix(clamp(c, 0.0, 1.0), b - a, smoothstep(0.35, 0.9, w));
  }
`;

/** Lamp light at a place. Works in vertex and fragment shaders. */
export const LAMP_AT = /* glsl */ `
  uniform sampler2D uLamps; uniform vec3 uLampArea; uniform float uTown;
  vec3 lampAt(vec3 at) {
    vec2 uv = (at.xz - uLampArea.xy) / uLampArea.z + 0.5, e = min(uv, 1.0 - uv);
    return mix(vec3(0.17, 0.1, 0.05) * uTown, texture2D(uLamps, uv).rgb, smoothstep(0.0, 0.07, min(e.x, e.y)));
  }`;

const PARS = /* glsl */ `
  uniform float uNight; uniform float uLit; uniform float uWet; uniform float uRain; uniform float uTime; uniform vec2 uOrigin; uniform sampler2D uNoise;
  ${LAMP_AT}
  ${NOISE}`;

/** Street lamps light everything below them; walls get less than the ground. */
const LAMPLIGHT = /* glsl */ `
  if (uNight > 0.0) {
    vec3 lampSpot = vFogView * mat3(viewMatrix) + cameraPosition;
    float lampFace = 0.32 + 0.68 * max((normal * mat3(viewMatrix)).y, 0.0);
    reflectedLight.directDiffuse += lampAt(lampSpot) * uNight * lampFace * (1.0 - smoothstep(4.5, 12.0, vFogHeight)) * diffuseColor.rgb;
  }`;

const WET_PARS = /* glsl */ `
  uniform sampler2D uMirror; uniform mat4 uMirrorMatrix; uniform float uMirrorOn;
  float gPuddle = 0.0; vec3 gSpot; vec2 gWorld;
  // Rings where raindrops land.
  vec2 rings(vec2 p) {
    vec2 sum = vec2(0.0);
    for (int k = 0; k < 2; k++) {
      vec2 q = p * (k == 0 ? 2.1 : 3.3) + float(k) * 7.7, id = floor(q);
      float h = hash1(id + float(k) * 31.0), t = fract(uTime * 1.25 + h), n = floor(uTime * 1.25 + h);
      vec2 d = fract(q) - 0.5 - 0.3 * (vec2(hash1(id + n), hash1(id.yx + n * 1.7)) - 0.5);
      float r = length(d), w = (r - t * 0.42) * 22.0;
      sum += (d / (r + 0.01)) * sin(w * 2.2) * exp(-w * w * 0.7) * (1.0 - t);
    }
    return sum;
  }`;
/** Darkens soaked ground and finds the puddles. Runs right after the surface colour is known. */
const WET_COLOUR = /* glsl */ `
  gSpot = vFogView * mat3(viewMatrix) + cameraPosition;
  gWorld = gSpot.xz + uOrigin;
  if (uWet > 0.0) {
    float low = texture2D(uNoise, gWorld / 64.0).r * 0.7 + texture2D(uNoise, gWorld * (73.0 / 1024.0)).g * 0.3;
    gPuddle = smoothstep(0.6, 0.72, low + 0.04 * uWet) * smoothstep(0.35, 0.95, uWet);
    diffuseColor.rgb *= mix(1.0, 0.5, uWet) * mix(1.0, 0.7, gPuddle);
  }`;
const WET_ROUGH = 'roughnessFactor = mix(roughnessFactor, mix(0.42, 0.08, gPuddle), uWet);';
/** The mirrored street, smeared upwards the way rough wet tarmac does it. */
const WET_LIGHT = /* glsl */ `
  if (uWet > 0.0 && uMirrorOn > 0.0) {
    float dist = length(vFogView);
    float slant = clamp(dot(normalize(-vFogView), normal), 0.0, 1.0);
    float shine = 0.035 + 0.965 * pow(1.0 - slant, 5.0);
    vec2 wave = (texture2D(uNoise, gWorld * (211.0 / 1024.0)).rg - 0.5) * mix(0.05, 0.012, gPuddle);
    if (uRain > 0.0 && dist < 30.0) wave += rings(gWorld) * 0.05 * uRain * (0.35 + 0.65 * gPuddle) * (1.0 - dist / 30.0);
    vec4 mp = uMirrorMatrix * vec4(gSpot + vec3(wave.x, 0.0, wave.y) * min(dist * 0.35 + 0.6, 6.0), 1.0);
    vec2 muv = mp.xy / mp.w;
    float smear = mix(0.15, 0.016, gPuddle), dither = hash1(gl_FragCoord.xy) - 0.5;
    vec3 seen = vec3(0.0); float total = 0.0;
    for (int k = -3; k <= 3; k++) {
      float o = (float(k) + dither) / 3.0, w = 1.0 - 0.75 * abs(o) * 0.9;
      seen += min(texture2D(uMirror, clamp(muv + vec2(o * o * 0.004 * dither, o * smear), 0.002, 0.998)).rgb, vec3(9.0)) * w; total += w;
    }
    float amount = clamp(shine * 1.25 + 0.02, 0.0, 1.0) * mix(0.42, 0.95, gPuddle) * uWet * uMirrorOn;
    reflectedLight.indirectSpecular *= 1.0 - uWet * uMirrorOn;
    reflectedLight.indirectSpecular += seen / total * amount;
    reflectedLight.directDiffuse *= 1.0 - amount * 0.7; reflectedLight.indirectDiffuse *= 1.0 - amount * 0.7;
  }`;

export interface Patch { vertexPars?: string; /** Moves `transformed` before it is placed. */ shape?: string; vertex?: string; pars?: string; colour?: string; rough?: string; metal?: string; normal?: string; emissive?: string }

/** Adds our own shading to a standard material without copying three's shaders. `floor` materials get wet. */
export function patched<M extends THREE.MeshStandardMaterial>(material: M, key: string, p: Patch = {}, floor = false): M {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, airUniforms);
    const put = (code: string, after: string, extra?: string) => (extra ? code.replace(`#include <${after}>`, `#include <${after}>\n${extra}`) : code);
    s.vertexShader = put(put(put(s.vertexShader, 'common', p.vertexPars), 'begin_vertex', p.shape), 'project_vertex', p.vertex);
    let f = put(s.fragmentShader, 'common', `${PARS}\n${floor ? WET_PARS : ''}\n${p.pars ?? ''}`);
    f = put(f, 'color_fragment', (p.colour ?? '') + (floor ? WET_COLOUR : ''));
    f = put(f, 'roughnessmap_fragment', (p.rough ?? '') + (floor ? WET_ROUGH : ''));
    f = put(f, 'metalnessmap_fragment', p.metal);
    f = put(f, 'normal_fragment_maps', p.normal);
    f = put(f, 'lights_fragment_end', LAMPLIGHT + (floor ? WET_LIGHT : ''));
    s.fragmentShader = put(f, 'emissivemap_fragment', p.emissive);
  };
  material.customProgramCacheKey = () => key + (floor ? '+wet' : '');
  return material;
}
