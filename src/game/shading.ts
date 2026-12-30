/** Shader code shared by all surfaces: shadows of the sun, and what the city around a place hides and reflects. */
export const SUN_PARS = /* glsl */ `
  uniform highp sampler2DShadow uSunMap; uniform mat4 uSunMatrix[3]; uniform vec4 uSunTexel; uniform float uSunOn; uniform float uSoft;
  // The shadow map has one level only. Saying so with zero slopes is the form that DirectX accepts inside loops.
  float sunLook(vec2 at, float z, float k) { vec2 q = clamp(at / uSunTexel.w, 0.002, 0.998); return textureGrad(uSunMap, vec3((q.x + k) / 3.0, q.y, z), vec2(0.0), vec2(0.0)); }
  // A soft edge from a few look-ups placed so that the hardware averages four pixels each time.
  float sunSoft(vec3 q, float k, bool wide) {
    vec2 uv = q.xy * uSunTexel.w, base = floor(uv + 0.5), f = uv + 0.5 - base; base -= 0.5;
    float sum = 0.0;
    if (!wide) {
      vec2 w0 = 3.0 - 2.0 * f, w1 = 1.0 + 2.0 * f, o0 = (2.0 - f) / w0 - 1.0, o1 = f / w1 + 1.0;
      sum = (w0.x * w0.y * sunLook(base + o0, q.z, k) + w1.x * w0.y * sunLook(base + vec2(o1.x, o0.y), q.z, k)
        + w0.x * w1.y * sunLook(base + vec2(o0.x, o1.y), q.z, k) + w1.x * w1.y * sunLook(base + o1, q.z, k)) / 16.0;
    } else {
      vec3 wx = vec3(4.0 - 3.0 * f.x, 7.0, 1.0 + 3.0 * f.x), wy = vec3(4.0 - 3.0 * f.y, 7.0, 1.0 + 3.0 * f.y);
      vec3 ox = vec3((3.0 - 2.0 * f.x) / wx.x - 2.0, (3.0 + f.x) / 7.0, f.x / wx.z + 2.0), oy = vec3((3.0 - 2.0 * f.y) / wy.x - 2.0, (3.0 + f.y) / 7.0, f.y / wy.z + 2.0);
      for (int a = 0; a < 3; a++) for (int b = 0; b < 3; b++) sum += wx[a] * wy[b] * sunLook(base + vec2(ox[a], oy[b]), q.z, k);
      sum /= 144.0;
    }
    return sum;
  }
  /** How much sun reaches a place: 0 in shadow, 1 in the light. */
  float sunAt(vec3 at, vec3 n) {
    if (uSunOn < 0.5) return 1.0;
    float light = 1.0;
    for (int k = 0; k < 3; k++) {
      vec3 q = (uSunMatrix[k] * vec4(at + n * uSunTexel[k] * 1.9, 1.0)).xyz;
      vec2 e = abs(q.xy - 0.5); float edge = max(e.x, e.y);
      if (edge > 0.492) continue;
      light = sunSoft(q, float(k), k == 0 && uSoft > 0.5);
      return k == 2 ? mix(light, 1.0, smoothstep(0.42, 0.492, edge)) : light;
    }
    return light;
  }`;

export const CITY_PARS = /* glsl */ `
  uniform sampler2D uCity; uniform vec3 uCityArea; uniform vec3 uBounce; uniform float uFine; uniform vec3 uWallLight; uniform vec3 uWallSun; uniform vec3 uSunward;
  vec4 cityOver(vec2 xz, float lod) {
    // Seen from above with north up: z runs downwards in the picture.
    vec2 q = (xz - uCityArea.xy) / uCityArea.z; vec2 e = 0.5 - abs(q);
    return textureLod(uCity, vec2(q.x, -q.y) + 0.5, lod) * smoothstep(0.0, 0.03, min(e.x, e.y));
  }
  /** Share of the sky a surface sees between the buildings around it: 1 in the open, near 0 in a narrow alley. */
  vec3 gTown = vec3(1.0);
  float skySeen(vec3 at, vec3 n) {
    float hidden = 0.0; vec2 out2 = n.xz; vec4 town = vec4(0.0);
    for (int k = 0; k < 3; k++) {
      float r = k == 0 ? 7.0 : k == 1 ? 18.0 : 46.0;
      vec4 there = cityOver(at.xz + out2 * r * 0.95, k == 0 ? 2.6 : k == 1 ? 4.0 : 5.3); float h = max(there.a - at.y, 0.0) / (r * 1.5);
      float o = h * h / (1.0 + h * h); town += vec4(there.rgb, 1.0) * o;
      hidden = 1.0 - (1.0 - hidden) * (1.0 - o * (k == 0 ? 0.55 : k == 1 ? 0.6 : 0.5));
    }
    // Light that comes back from the houses around carries their colour.
    vec3 tint = town.rgb / max(town.a, 0.001); gTown = mix(vec3(1.0), clamp(tint / 0.34, 0.45, 1.9), smoothstep(0.0, 0.35, town.a));
    return 1.0 - hidden;
  }
  uniform sampler2D uBack; uniform vec4 uBackArea; uniform vec3 uBackGround;
  /** Light that comes back from walls and streets around, for a surface that looks along n. "plain" is a guess for places without probes. */
  vec3 cameBack(vec3 at, vec3 n, vec3 plain) {
    vec2 uv = (at.xz + n.xz * 2.0 - uBackArea.xy) / uBackArea.z + 0.5; float inside = uBackArea.w > 0.0 ? smoothstep(0.0, 0.08, min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y))) : 0.0;
    if (inside <= 0.0) return plain;
    uv = clamp(uv, 0.004, 0.996); vec2 low = vec2(uv.x / 3.0, uv.y * 0.5), next = vec2(1.0 / 3.0, 0.0); float up = smoothstep(2.0, 14.0, at.y);
    vec4 all = textureLod(uBack, low, 0.0), east = textureLod(uBack, low + next, 0.0), south = textureLod(uBack, low + next * 2.0, 0.0);
    if (up > 0.0) { vec2 high = low + vec2(0.0, 0.5); all = mix(all, textureLod(uBack, high, 0.0), up); east = mix(east, textureLod(uBack, high + next, 0.0), up); south = mix(south, textureLod(uBack, high + next * 2.0, 0.0), up); }
    vec4 got = max(all * (1.0 + vec4(0.6, 0.6, 0.6, -0.9) * n.y) + east * n.x + south * n.z, 0.0);
    return mix(plain, (got.rgb + uBackGround * got.a * min(1.0, 20.0 / (max(at.y, 0.0) + 6.0))) * uBackArea.w + plain * 0.3, inside);
  }
  /** What a mirror at this place shows of the buildings: their colour, and in the last number how much of the sky they hide. */
  vec4 cityMirror(vec3 at, vec3 r, float rough) {
    float flatR = length(r.xz);
    if (uFine < 0.5 || flatR < 0.05) return vec4(0.0);
    vec2 way = r.xz / flatR; float slope = r.y / flatR, hit = 0.0, d = 5.0, before = 0.0; vec4 got = vec4(0.0);
    for (int k = 0; k < 11; k++) {
      vec4 c = cityOver(at.xz + way * d, clamp(log2(d * (0.006 + rough * 0.6)), 0.0, 6.0));
      if (c.a > at.y + slope * d && c.a > 0.5) { got = c; hit = 1.0; break; }
      before = d; d *= 1.5;
    }
    if (hit <= 0.0) return vec4(0.0);
    // Somewhere between this step and the last one the ray went in. Halving finds the wall, so no steps show.
    // This is not inside the loop above on purpose: Windows unrolls loops, and two nested ones take it long to compile.
    for (int q = 0; q < 6; q++) {
      float half2 = (before + d) * 0.5; vec4 m = cityOver(at.xz + way * half2, clamp(log2(half2 * (0.006 + rough * 0.6)), 0.0, 6.0));
      if (m.a > at.y + slope * half2 && m.a > 0.5) { d = half2; got = m; } else before = half2;
    }
    float y = at.y + slope * d; hit = smoothstep(0.0, 1.0 + d * 0.03, got.a - y);
    // Storeys and windows, so it reads as a house front and not as a slab. On a tightly curved mirror they would only be stripes.
    vec2 w = at.xz + way * d; float along = dot(w, vec2(-way.y, way.x)), tight = max(fwidth(along) / 3.1, fwidth(y) / 3.4), fine = (1.0 - smoothstep(60.0, 220.0, d) - rough * 1.5) * (1.0 - smoothstep(0.08, 0.35, tight));
    float pane = span(fract(y / 3.4), 0.28, 0.82, 0.12) * span(fract(along / 3.1), 0.2, 0.8, 0.12);
    vec3 wall = got.rgb * (uWallLight + uWallSun * max(dot(-way, uSunward.xz), 0.0));
    vec3 glass = uWallLight * 0.35;
    #ifdef HAS_NIGHT
      glass += vec3(1.0, 0.7, 0.4) * uNight * step(hash1(vec2(floor(y / 3.4), floor(along / 3.1))), 0.35 * uLit) * 0.9;
    #endif
    return vec4(mix(wall, glass, mix(0.42, pane, clamp(fine, 0.0, 1.0))), hit);
  }`;
