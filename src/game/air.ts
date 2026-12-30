/** Values and shader code shared by everything that stands outside: haze, lamp light, wet ground. */
import * as THREE from 'three';
import { CITY_PARS, SUN_PARS } from './shading.ts';
import { plateTexture } from './plates.ts';
import { noiseTexture } from './textures.ts';
import { waveTexture } from './water.ts';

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
  /** 0..1, how windy it is. */
  uGust: { value: 0 },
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
  /** How much of the mirrored picture water uses instead of the plain sky, how bright the light on its bottom is, and its waves. */
  uSeaMirror: { value: 0 },
  uCaustics: { value: 1 },
  uWaves: { value: null as THREE.Texture | null },
  /** Shadows of the sun: three zones in one picture, the way into each, the size of a shadow pixel in each, and the pixels across one zone. */
  uSunMap: { value: null as THREE.Texture | null },
  uSunMatrix: { value: [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()] },
  uSunTexel: { value: new THREE.Vector4(1, 1, 1, 1) },
  uSunOn: { value: 0 },
  /** Stacks of surface pictures (colour, and slope with roughness and cracks), and of rooms behind windows. */
  uGround: { value: null as THREE.Texture | null },
  uGroundN: { value: null as THREE.Texture | null },
  uWall: { value: null as THREE.Texture | null },
  uWallN: { value: null as THREE.Texture | null },
  uRooms: { value: null as THREE.Texture | null },
  /** The street around the player's car, for its paint, glass and mirrors. */
  uCarCube: { value: null as THREE.CubeTexture | null },
  uCarCubeOn: { value: 0 },
  /** Skin of all faces (blood, dark spots, stubble), its slopes (pores, lines of age), and the ribbons of hair (cover, tone, side). */
  uFace: { value: null as THREE.Texture | null },
  uFaceN: { value: null as THREE.Texture | null },
  uHair: { value: null as THREE.Texture | null },
  /** Which way the leaves on the sheet of trees look. */
  uLeafN: { value: null as THREE.Texture | null },
  /** Counts pictures while a film is drawn, else 0. Thin leaves use it to let part of the background through, a different part each time. */
  uGrain: { value: 0 },
  /** Number plates, and the writing on tyres. */
  uPlates: { value: null as THREE.Texture | null },
  /** Pictures of the cars: colour, and slope with roughness and metal. */
  uBook: { value: null as THREE.Texture | null },
  uBookN: { value: null as THREE.Texture | null },
  /** 1: the softest shadow edges. */
  uSoft: { value: 1 },
  /** How strong the light along the edges of people, trees and things is. */
  uRim: { value: 1 },
  /** How much detail surfaces get: 0 plain, 1 bumps and rooms behind windows, 2 sharper mirrors too, 3 cracks and joints with real depth. */
  uFine: { value: 2 },
  /** The city from above, and the square it covers: centre x, z and size. */
  uCity: { value: null as THREE.Texture | null },
  uCityArea: { value: new THREE.Vector3(0, 0, 1) },
  /** Light that comes back from walls and streets, and how bright walls look in a mirror: in the shade, and in the sun on top of that. */
  uBounce: { value: new THREE.Color() },
  uWallLight: { value: new THREE.Color() },
  /** Light that walls and streets throw at each other (bounceLight.ts): the picture, the square it covers (centre x, z, size) with its strength, and how bright sunny ground is. */
  uBack: { value: null as THREE.Texture | null },
  uBackArea: { value: new THREE.Vector4(1e7, 1e7, 640, 0) },
  uBackGround: { value: new THREE.Color() },
  uWallSun: { value: new THREE.Color() },
  /** Towards the light that throws the shadows, sun or moon. */
  uSunward: { value: new THREE.Vector3(0, 1, 0) },
  /** The player's headlights: place and power, direction, and the direction to their right. */
  uHeadAt: { value: new THREE.Vector4() },
  uHeadDir: { value: new THREE.Vector3(0, 0, 1) },
  uHeadSide: { value: new THREE.Vector3(1, 0, 0) },
};

/**
 * Air that thickens with distance. Close to the ground it hides the end of the loaded
 * world; higher up it is thinner, so far towers stand above the haze as a skyline.
 * `fogNear` is how far one can see in fog. The haze takes the colour of the sky behind it.
 */
export function installHaze(): void {
  airUniforms.uNoise.value ??= noiseTexture();
  airUniforms.uWaves.value ??= waveTexture();
  airUniforms.uPlates.value ??= plateTexture();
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

/** Needs uHeadAt, uHeadDir and uHeadSide. */
export const HEADLIGHT = /* glsl */ `
  /** Light of the car's own low beams: wide, brightest just below a sharp upper edge that rises to the right. */
  float headlight(vec3 at, out vec3 to) {
    vec3 d = uHeadAt.xyz - at; to = d;
    float along = -dot(d, uHeadDir);
    if (along < 0.15) return 0.0;
    float side = -dot(d, uHeadSide), up = -d.y + uHeadDir.y * -along, sum = 0.0;
    for (int k = 0; k < 2; k++) {
      float ax = (side - (k == 0 ? 0.62 : -0.62)) / along, ay = up / along;
      float edge = -0.006 + 0.2 * clamp(ax - 0.02, 0.0, 0.16);
      float spot = exp(-ax * ax * 9.0) * (0.55 + 1.6 * exp(-pow(max(edge - ay, 0.0) * 11.0, 2.0))) + 0.22 * exp(-ax * ax * 1.6);
      sum += spot * (1.0 - smoothstep(edge - 0.012, edge + 0.022, ay)) + 0.012 * exp(-ax * ax * 3.0) * step(ay, 0.6);
    }
    // Real lamps throw most of their light far ahead, so the road right before the bumper does not burn out.
    return sum * 1.6 / (dot(d, d) + 45.0);
  }`;

/** Everything a surface needs to know about where it stands and what shines on it. */
const PARS = /* glsl */ `
  #define HAS_NIGHT
  uniform float uNight; uniform float uLit; uniform float uWet; uniform float uRain; uniform float uTime; uniform vec2 uOrigin; uniform sampler2D uNoise;
  uniform vec4 uHeadAt; uniform vec3 uHeadDir; uniform vec3 uHeadSide;
  ${LAMP_AT}
  ${NOISE}
  ${SUN_PARS}
  ${CITY_PARS}
  /** Place in drawing coordinates, share of the sky it sees, and the dark in the cracks of its own surface. */
  vec3 gSpot; float gSeen = 1.0; float gCavity = 1.0;
  /** Share of the sun that reaches the bottom of a hollow, such as a window set back in its wall. */
  float gSunGate = 1.0;
  /** Less than 1 where a roof hides most of what a surface could mirror, as inside a car. */
  float gShine = 1.0;
  /** How far light spreads under the surface, as in skin, and how much light catches its edges. */
  float gScatter = 0.0; float gRim = 0.0; uniform float uRim;
  /** Bends the surface by a slope measured along a texture that lies on it. */
  vec3 bumped(vec3 n, vec3 p, vec2 uv, vec2 slope) {
    vec3 a = cross(dFdy(p), n), b = cross(n, dFdx(p)); vec2 dx = dFdx(uv), dy = dFdy(uv);
    vec3 t = a * dx.x + b * dy.x, w = a * dx.y + b * dy.y; float k = 1.0 / sqrt(max(max(dot(t, t), dot(w, w)), 1e-24));
    return normalize(n + (t * slope.x + w * slope.y) * k);
  }
  ${HEADLIGHT}`;

const CUBE_PARS = /* glsl */ `
  #define CAR_CUBE
  uniform samplerCube uCarCube; uniform float uCarCubeOn;
  vec3 around(vec3 way, float rough) { return min(textureLod(uCarCube, way, rough * 7.5).rgb, vec3(30.0)); }`;

const BEGIN = 'gSpot = vFogView * mat3(viewMatrix) + cameraPosition;\n';

/** Replaces the light loops of three.js: one sun with its own shadows, one pair of headlights, and nothing that is not there. */
const LIGHTS = /* glsl */ `
  vec3 gLitBy = vec3(0.0);
  vec3 geometryPosition = -vViewPosition, geometryNormal = normal, geometryViewDir = normalize(vViewPosition), geometryClearcoatNormal = vec3(0.0);
  #ifdef USE_CLEARCOAT
    geometryClearcoatNormal = clearcoatNormal;
  #endif
  vec3 worldNormal = normal * mat3(viewMatrix);
  material.dfg = textureLod(dfgLUT, vec2(material.roughness, saturate(dot(geometryNormal, geometryViewDir))), 0.0).rg;
  material.multiScatteringCompensation = 1.0 + material.specularColorBlended * (1.0 / (material.dfg.x + material.dfg.y) - 1.0);
  gSeen = skySeen(gSpot, worldNormal);
  IncidentLight directLight;
  directLight.visible = true;
  #if NUM_DIR_LIGHTS > 0
    directLight.direction = directionalLights[0].direction;
    directLight.color = directionalLights[0].color;
    float facing = dot(geometryNormal, directLight.direction);
    #ifdef THIN
      // Leaves let some of the light through: seen from their dark side they glow yellow-green.
      { float lit = sunAt(gSpot, worldNormal * 0.4);
        reflectedLight.directDiffuse += directLight.color * lit * BRDF_Lambert(material.diffuseContribution) * (max(facing * 0.7 + 0.3, 0.0) + THIN * (max(0.25 - facing, 0.0) * 1.3 + pow(saturate(dot(-directLight.direction, geometryViewDir)), 3.0) * 1.9) * vec3(1.0, 1.08, 0.42)); }
    #else
      if (directLight.color.g > 0.0 && (facing > 0.0 || gScatter > 0.0)) {
        directLight.color *= sunAt(gSpot, worldNormal) * gSunGate; gLitBy = directLight.color;
        if (facing > 0.0) RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
        if (gScatter > 0.0) {
          // Under skin red light travels furthest, so the edge of a shadow on it is soft and warm.
          const vec3 SPREAD = vec3(0.5, 0.2, 0.11); vec3 soft = max((facing + SPREAD) / (1.0 + SPREAD), 0.0) - max(facing, 0.0);
          reflectedLight.directDiffuse += gLitBy * BRDF_Lambert(material.diffuseContribution) * max(soft, 0.0) * gScatter;
          reflectedLight.directDiffuse += gLitBy * vec3(0.5, 0.09, 0.035) * 0.3183 * gScatter * pow(saturate(dot(-directLight.direction, geometryViewDir)), 3.0) * saturate(1.0 - abs(facing)) * 0.5;
        }
      }
    #endif
  #endif
  if (uHeadAt.w > 0.0) {
    vec3 to; float beam = headlight(gSpot, to);
    if (beam > 0.00002) {
      directLight.direction = normalize((viewMatrix * vec4(to, 0.0)).xyz);
      directLight.color = vec3(1.0, 0.94, 0.84) * beam * uHeadAt.w;
      RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    }
  }
  vec3 irradiance = vec3(0.0), radiance = vec3(0.0), clearcoatRadiance = vec3(0.0);
  #if NUM_HEMI_LIGHTS > 0
    irradiance += getHemisphereLightIrradiance(hemisphereLights[0], geometryNormal);
  #endif`;

const REFLECTED = /* glsl */ `
  #ifdef USE_ENVMAP
    irradiance += getIBLIrradiance(geometryNormal);
    {
      vec3 view = -geometryViewDir, way = reflect(view, geometryNormal) * mat3(viewMatrix);
      radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness);
      #ifdef USE_CLEARCOAT
        vec3 way2 = reflect(view, geometryClearcoatNormal) * mat3(viewMatrix);
        clearcoatRadiance += getIBLRadiance(geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness);
        #ifdef CAR_CUBE
        if (uCarCubeOn > 0.5) { clearcoatRadiance = around(way2, material.clearcoatRoughness); radiance = around(way, material.roughness); }
        else
        #endif
        { vec4 town2 = cityMirror(gSpot + worldNormal * 0.3, way2, 0.05);
          clearcoatRadiance = mix(clearcoatRadiance, town2.rgb, town2.a);
          radiance = mix(radiance, town2.rgb, town2.a); }
      #else
        #ifdef CAR_CUBE
        if (uCarCubeOn > 0.5) radiance = around(way, material.roughness);
        else
        #endif
        if (material.roughness < 0.45) { vec4 town = cityMirror(gSpot + worldNormal * 0.6, way, material.roughness); radiance = mix(radiance, town.rgb, town.a); }
        else radiance *= mix(0.25, 1.0, gSeen);
      #endif
    }
  #endif
  // What the sky does not reach is lit a little by the walls and streets around it.
  irradiance = irradiance * gSeen * gCavity + cameBack(gSpot, worldNormal, uBounce * gTown * (1.0 - gSeen)) * (0.55 + 0.45 * gCavity);
  radiance *= mix(gCavity, 1.0, 0.3) * gShine; clearcoatRadiance *= mix(gCavity, 1.0, 0.5);
  if (gRim * uRim > 0.0) {
    // Seen along its edge, cloth, bark and leaves catch the light from behind them.
    float edge = pow(1.0 - saturate(dot(nonPerturbedNormal, geometryViewDir)), 4.0) * gRim * uRim * gCavity;
    #if NUM_DIR_LIGHTS > 0
      reflectedLight.directSpecular += edge * (uWallLight * 0.5 * gSeen + directionalLights[0].color * pow(saturate(dot(-directionalLights[0].direction, geometryViewDir)), 2.0) * 0.3 * gSeen * (0.35 + 0.65 * step(0.001, gLitBy.g + max(-dot(geometryNormal, directionalLights[0].direction), 0.0))));
    #endif
    if (uNight > 0.0) reflectedLight.directSpecular += edge * lampAt(gSpot) * uNight * 0.5 * (1.0 - smoothstep(4.5, 12.0, vFogHeight));
  }`;

/** Street lamps light everything below them; walls get less than the ground. */
const LAMPLIGHT = /* glsl */ `
  if (uNight > 0.0) {
    float lampFace = 0.32 + 0.68 * max(worldNormal.y, 0.0);
    reflectedLight.directDiffuse += lampAt(gSpot) * uNight * 1.35 * lampFace * gCavity * gShine * (1.0 - smoothstep(4.5, 12.0, vFogHeight)) * material.diffuseContribution;
  }`;

const WET_PARS = /* glsl */ `
  uniform sampler2D uMirror; uniform mat4 uMirrorMatrix; uniform float uMirrorOn;
  float gPuddle = 0.0; vec2 gWorld;
  /** 1 where the surface is open water, which rain does not soak. */
  float gWater = 0.0;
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
  gWorld = gSpot.xz + uOrigin;
  if (uWet > 0.0 && gWater < 0.5) {
    float low = texture2D(uNoise, gWorld / 64.0).r * 0.7 + texture2D(uNoise, gWorld * (73.0 / 1024.0)).g * 0.3;
    gPuddle = smoothstep(0.6, 0.72, low + 0.04 * uWet) * smoothstep(0.35, 0.95, uWet);
    diffuseColor.rgb *= mix(1.0, 0.5, uWet) * mix(1.0, 0.7, gPuddle);
  }`;
const WET_ROUGH = 'roughnessFactor = mix(roughnessFactor, mix(0.42, 0.08, gPuddle), uWet * (1.0 - gWater));';
/** The mirrored street, smeared upwards the way rough wet tarmac does it. */
const WET_LIGHT = /* glsl */ `
  if (uWet > 0.0 && uMirrorOn > 0.0 && gWater < 0.5) {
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

export interface Patch { /** Mirrors the live picture of the surroundings: only for parts of the player's car. */ cube?: boolean; /** How much light shines through, for leaves. */ thin?: number; vertexPars?: string; /** Moves `transformed` before it is placed. */ shape?: string; /** Turns `objectNormal` along with it. */ turn?: string; vertex?: string; pars?: string; colour?: string; rough?: string; metal?: string; normal?: string; emissive?: string; /** Changes the finished `material` just before it is lit. */ physical?: string; /** The very last word on `outgoingLight`. */ last?: string }

/** Where opposite sides of a thin part meet, their directions cancel out. Dividing by that length would give an invalid number. */
const SAFE_NORMAL = 'if (!(dot(normal, normal) > 0.5)) { normal = normalize(vViewPosition); nonPerturbedNormal = normal; }';
/** Comparing with an invalid number is always false, so none gets into the picture. One alone would spread into a black box in blurred copies. */
const SAFE_LIGHT = 'outgoingLight = vec3(outgoingLight.r > 0.0 ? min(outgoingLight.r, 400.0) : 0.0, outgoingLight.g > 0.0 ? min(outgoingLight.g, 400.0) : 0.0, outgoingLight.b > 0.0 ? min(outgoingLight.b, 400.0) : 0.0);';

/** Adds our own shading to a standard material without copying three's shaders. `floor` materials get wet. */
export function patched<M extends THREE.MeshStandardMaterial>(material: M, key: string, p: Patch = {}, floor = false): M {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, airUniforms);
    const put = (code: string, after: string, extra?: string) => (extra ? code.replace(`#include <${after}>`, `#include <${after}>\n${extra}`) : code);
    s.vertexShader = put(put(put(put(s.vertexShader, 'common', p.vertexPars), 'begin_vertex', p.shape), 'project_vertex', p.vertex), 'beginnormal_vertex', p.turn);
    let f = put(s.fragmentShader, 'common', `${p.thin ? `#define THIN ${p.thin.toFixed(2)}` : ''}\n${p.cube ? CUBE_PARS : ''}\n${PARS}\n${floor ? WET_PARS : ''}\n${p.pars ?? ''}`);
    f = put(f, 'color_fragment', BEGIN + (p.colour ?? '') + (floor ? WET_COLOUR : ''));
    f = put(f, 'roughnessmap_fragment', (p.rough ?? '') + (floor ? WET_ROUGH : ''));
    f = put(f, 'metalnessmap_fragment', p.metal);
    f = put(f, 'normal_fragment_begin', SAFE_NORMAL);
    f = put(f, 'normal_fragment_maps', p.normal);
    f = f.replace('#include <lights_fragment_begin>', LIGHTS).replace('#include <lights_fragment_maps>', REFLECTED);
    f = put(f, 'lights_physical_fragment', p.physical);
    f = f.replace('#include <opaque_fragment>', `${p.last ?? ''}\n${SAFE_LIGHT}\n#include <opaque_fragment>`);
    f = put(f, 'lights_fragment_end', LAMPLIGHT + (floor ? WET_LIGHT : ''));
    s.fragmentShader = put(f, 'emissivemap_fragment', p.emissive);
  };
  material.customProgramCacheKey = () => key + (floor ? '+wet' : '');
  return material;
}
