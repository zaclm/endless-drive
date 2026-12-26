/** Water in harbours, ponds and the sea: waves, mirrored surroundings, light on the bottom, and foam. */
import * as THREE from 'three';
import { mulberry32 } from '../sim/core/rng.ts';

/**
 * A square of waves that repeats without a seam. Red and green are the slope, blue is the height,
 * and alpha is the light such waves gather on the bottom: thousands of rays are bent by the
 * slopes and counted where they land. That gives the bright net one sees in a pool.
 */
export function waveTexture(size = 256): THREE.DataTexture {
  const rand = mulberry32(77), n = size * size, sx = new Float32Array(n), sz = new Float32Array(n), h = new Float32Array(n), bx = new Float32Array(n), bz = new Float32Array(n);
  const cos = new Float32Array(size), sin = new Float32Array(size);
  for (let i = 0; i < size; i++) { cos[i] = Math.cos((i / size) * Math.PI * 2); sin[i] = Math.sin((i / size) * Math.PI * 2); }
  for (let w = 0; w < 72; w++) {
    // Mostly along the wind, some across, and only whole numbers of waves per square.
    const long = 2 + 26 * (w / 72) ** 1.7, turn = (rand() - 0.5) * 2.5 + (rand() < 0.12 ? Math.PI : 0), kx = Math.round(Math.cos(turn) * long), kz = Math.round(Math.sin(turn) * long), k = Math.hypot(kx, kz);
    if (!k) continue;
    const slope = (0.5 + rand()) * k ** -0.35, phase = Math.floor(rand() * size), broad = k < 11 ? 1 : 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const a = ((((kx * x + kz * y + phase) % size) + size) % size), c = cos[a]! * slope, at = y * size + x;
      sx[at]! += (c * kx) / k; sz[at]! += (c * kz) / k; h[at]! += (sin[a]! * slope) / k;
      if (broad) { bx[at]! += (c * kx) / k; bz[at]! += (c * kz) / k; }
    }
  }
  const even = (...list: Float32Array[]) => { let sum = 0; for (const v of list) for (const x of v) sum += x * x; const k = 1 / Math.sqrt(sum / (n * list.length)); for (const v of list) for (let i = 0; i < n; i++) v[i]! *= k; };
  even(sx, sz); even(h); even(bx, bz);
  const light = new Float32Array(n), FINE = 3, THROW = size * 0.021;
  for (let y = 0; y < size * FINE; y++) for (let x = 0; x < size * FINE; x++) {
    const at = Math.floor(y / FINE) * size + Math.floor(x / FINE), px = x / FINE + bx[at]! * THROW + size, py = y / FINE + bz[at]! * THROW + size, x0 = Math.floor(px), y0 = Math.floor(py), u = px - x0, v = py - y0;
    for (const [i, j, k] of [[0, 0, (1 - u) * (1 - v)], [1, 0, u * (1 - v)], [0, 1, (1 - u) * v], [1, 1, u * v]] as const) light[((y0 + j) % size) * size + ((x0 + i) % size)]! += k / (FINE * FINE);
  }
  const data = new Uint16Array(n * 4), half = THREE.DataUtils.toHalfFloat;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const at = y * size + x;
    let soft = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) soft += light[((y + j + size) % size) * size + ((x + i + size) % size)]! * (i ? 1 : 2) * (j ? 1 : 2);
    data[at * 4] = half(sx[at]!); data[at * 4 + 1] = half(sz[at]!); data[at * 4 + 2] = half(h[at]!); data[at * 4 + 3] = half(Math.min(8, soft / 16));
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.HalfFloatType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Needs PARS and WET_PARS of air.ts. A surface that is water sets gWater to 1 and calls ripple(). */
export const WATER_PARS = /* glsl */ `
  uniform sampler2D uWaves; uniform float uSeaMirror; uniform float uGust; uniform float uCaustics;
  float gDeep = 1.0; float gCalm = 1.0; float gShore = 9.0; vec2 gSlope = vec2(0.0); float gCrest = 0.0; float gBlur = 0.0;
  // The numbers of a layer are whole, so its pattern repeats exactly where the world's own coordinates do.
  vec3 layer(vec2 w, vec2 m, vec2 drift) {
    vec4 s = texture2D(uWaves, vec2(dot(w, m), dot(w, vec2(-m.y, m.x))) / 1024.0 + drift); vec2 d = normalize(m);
    return vec3(d.x * s.x - d.y * s.y, d.y * s.x + d.x * s.y, s.z);
  }
  /** Waves at a place. calm: 0 open sea, 1 a sheltered basin. deep: metres to the bottom. shore: metres to a wall or a beach. */
  void ripple(vec2 w, float calm, float deep, float shore, float dist) {
    float t = uTime, wind = 0.65 + 0.75 * uGust; gWater = 1.0; gDeep = deep; gCalm = calm; gShore = shore;
    vec3 swell = layer(w, vec2(23.0, 9.0), t * vec2(-0.028, 0.006)), chop = layer(w, vec2(83.0, -47.0), t * vec2(-0.062, -0.017)), cross2 = layer(w, vec2(-71.0, 89.0), t * vec2(-0.04, 0.034)), fine = layer(w, vec2(229.0, 173.0), t * vec2(-0.11, 0.05));
    float shoal = smoothstep(0.0, 1.6, deep);
    gSlope = (swell.xy * mix(0.075, 0.009, calm) * shoal + chop.xy * mix(0.06, 0.026, calm) + cross2.xy * mix(0.045, 0.024, calm) + fine.xy * mix(0.05, 0.03, calm)) * wind;
    gCrest = (swell.z * 0.6 + chop.z * 0.3 + cross2.z * 0.2) * (1.0 - calm * 0.6);
    if (uRain > 0.0 && dist < 45.0) gSlope += rings(w) * 0.16 * uRain * (1.0 - dist / 45.0);
    // What is too small to be seen from here still scatters light.
    gBlur = mix(0.115, 0.05, calm) * wind * smoothstep(4.0, 150.0, dist) + 0.03 * uRain;
    // Seen at a flat angle, the far sides of the waves are hidden.
    gSlope *= clamp(0.3 + 5.0 * max(cameraPosition.y - gSpot.y, 0.2) / dist, 0.0, 1.0);
  }
  /** Light gathered by the waves at a depth: bright lines that drift and cross. */
  float caustic(vec2 w, float deep) {
    float t = uTime, a = texture2D(uWaves, w * (131.0 / 1024.0) + t * vec2(0.021, 0.013)).a, b = texture2D(uWaves, w.yx * (163.0 / 1024.0) - t * vec2(0.017, 0.024)).a;
    return mix(1.0, min(a, b) * 1.75, uCaustics * smoothstep(0.05, 0.6, deep) * exp(-deep * 0.16));
  }
  /** Puts together what comes out of the water, what it mirrors, and the foam on it. */
  vec3 waterLight(vec3 direct, vec3 around2, vec3 glint, vec3 sky, vec3 n) {
    vec3 toEye = normalize(cameraPosition - gSpot); float dist = distance(cameraPosition, gSpot), facing2 = clamp(dot(n, toEye) + gBlur * 0.7, 0.001, 1.0);
    float mirror2 = 0.02 + 0.98 * pow(1.0 - facing2, 5.0);
    // Down through the water to the bottom and back up: red goes first, then the rest.
    vec3 down = refract(-toEye, n, 0.75); float path = gDeep / max(-down.y, 0.3);
    vec3 thick = mix(vec3(0.42, 0.115, 0.1), vec3(0.8, 0.36, 0.34), gCalm), clear = exp(-thick * (path + gDeep * 0.7)), light = direct + around2;
    vec2 bed = gSpot.xz + uOrigin + down.xz * path; float grit = texture2D(uNoise, bed / 16.0).r, stones = texture2D(uNoise, bed * (73.0 / 1024.0)).g;
    vec3 sand = mix(vec3(0.36, 0.3, 0.2), vec3(0.17, 0.16, 0.13), gCalm) * (0.55 + 0.6 * grit + 0.35 * stones);
    float net = dist < 160.0 ? caustic(bed, gDeep) : 1.0;
    vec3 deepTone = mix(vec3(0.012, 0.062, 0.078), vec3(0.018, 0.05, 0.043), gCalm);
    vec3 body = deepTone * light * (1.0 - clear) * 1.5 + sand * (around2 + direct * net) * clear;
    // Sunlight comes through the thin tops of waves and makes them glow green.
    float through = pow(max(dot(-toEye, normalize(uSunward + n * 0.5)), 0.0), 3.0), thin = clamp(gCrest * 0.5 + 0.35, 0.0, 1.0);
    body += direct * vec3(0.03, 0.2, 0.15) * thin * (through * 1.4 + 0.12) * (1.0 - gCalm * 0.75);
    vec3 back = reflect(-toEye, n); back.y = abs(back.y) + 0.01;
    vec3 seen = sky;
    if (uSeaMirror > 0.0) {
      vec4 mp = uMirrorMatrix * vec4(gSpot + back * clamp(dist * 0.8, 7.0, 60.0), 1.0); vec2 muv = mp.xy / mp.w;
      float dither = hash1(gl_FragCoord.xy + fract(uTime) * 31.0) - 0.5, smear = 0.008 + gBlur * 0.55; vec3 sum = vec3(0.0); float total = 0.0;
      for (int k = -2; k <= 2; k++) { float o = (float(k) + dither) * 0.5, wgt = 1.0 - 0.6 * abs(o); sum += min(texture2D(uMirror, clamp(muv + vec2(o * smear * 0.12, o * smear), 0.002, 0.998)).rgb, vec3(12.0)) * wgt; total += wgt; }
      seen = mix(sky, sum / total, uSeaMirror);
    }
    vec3 c = mix(body, seen, mirror2) + glint * 0.65;
    // Foam: a lace that comes and goes with the swell on a beach, thin along walls, and on breaking crests in strong wind.
    vec2 fw = gSpot.xz + uOrigin; float lace = texture2D(uWaves, fw * (201.0 / 1024.0) + uTime * vec2(0.012, -0.007)).a, lace2 = texture2D(uWaves, fw.yx * (89.0 / 1024.0) - uTime * vec2(0.006, 0.01)).a;
    float wash = 0.32 + 0.24 * sin(uTime * 0.55 + texture2D(uNoise, fw / 64.0).r * 11.0), beach = gCalm > 0.5 ? 0.0 : smoothstep(wash, wash * 0.25, gDeep) + 0.55 * smoothstep(1.5, 0.35, gDeep) * smoothstep(0.55, 0.95, sin(gDeep * 5.0 + uTime * 1.1) * 0.5 + 0.5);
    float wall = gCalm > 0.5 ? 0.22 * smoothstep(0.34, 0.04, gShore) : 0.0, caps = (1.0 - gCalm) * smoothstep(1.5, 2.6, gCrest + uGust * 1.1) * 0.7;
    float foam = clamp(beach + wall + caps, 0.0, 1.0) * smoothstep(0.55, 1.5, lace * 0.65 + lace2 * 0.5 + beach * 0.35);
    return mix(c, light * 0.72, clamp(foam, 0.0, 0.92));
  }`;
/** Runs where the normal is worked out. */
export const WATER_NORMAL = 'if (gWater > 0.5) normal = normalize((viewMatrix * vec4(-gSlope.x, 1.0, -gSlope.y, 0.0)).xyz);';
/** Runs just before the colour is written. The lit surface was white, so its diffuse part is the light itself. */
export const WATER_LAST = 'if (gWater > 0.5) outgoingLight = waterLight(reflectedLight.directDiffuse, reflectedLight.indirectDiffuse, reflectedLight.directSpecular, radiance, normal * mat3(viewMatrix));';
/** Roughness for highlights of the sun and of lamps. */
export const WATER_ROUGH = 'if (gWater > 0.5) roughnessFactor = clamp(sqrt(0.012 + gBlur * 1.3), 0.1, 0.5);';
