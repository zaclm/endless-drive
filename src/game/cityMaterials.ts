import * as THREE from 'three';
import { grainTexture } from './textures.ts';

/** Values every city material shares. Phase 5 drives them; by day they are all at rest. */
export const cityUniforms = {
  /** 0 by day, 1 at night: windows, lamps and signs light up. */
  uNight: { value: 0 },
  /** 0 dry, 1 soaked. */
  uWet: { value: 0 },
  uTime: { value: 0 },
};

/**
 * Air that thickens with distance. Close to the ground it hides the end of the loaded
 * world; higher up it is thinner, so far towers stand above the haze as a skyline.
 */
export function installHaze(): void {
  THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogView;\nvarying float vFogHeight;\n#endif';
  THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
    vFogView = mvPosition.xyz;
    vFogHeight = dot(viewMatrix[1].xyz, mvPosition.xyz - viewMatrix[3].xyz);
  #endif`;
  THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\nuniform vec3 fogColor;\nuniform float fogNear;\nuniform float fogFar;\nvarying vec3 vFogView;\nvarying float vFogHeight;\n#endif';
  THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
    float fogDepth = length(vFogView);
    float hazeD = fogDepth / fogFar;
    float hazeLow = 1.0 - exp(-3.6 * pow(hazeD, 2.1));
    float hazeHigh = 1.0 - exp(-hazeD * 0.62);
    float fogFactor = mix(hazeLow, min(hazeLow, hazeHigh), smoothstep(12.0, 95.0, vFogHeight));
    fogFactor = max(fogFactor, 1.0 - exp(-pow(fogDepth / fogNear, 2.0)));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
  #endif`;
}

const NOISE = /* glsl */ `
  float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash1(i), hash1(i + vec2(1, 0)), f.x), mix(hash1(i + vec2(0, 1)), hash1(i + vec2(1, 1)), f.x), f.y); }
  // How much of this pixel lies between a and b on a line that repeats every 1. Softens into the average far away.
  float span(float f, float a, float b, float w) {
    float c = smoothstep(a - w, a + w, f) - smoothstep(b - w, b + w, f);
    return mix(clamp(c, 0.0, 1.0), b - a, smoothstep(0.35, 0.9, w));
  }
`;

type Patch = { vertexPars?: string; vertex?: string; pars?: string; colour?: string; rough?: string; metal?: string; normal?: string; emissive?: string };

/** Adds our own shading to a standard material without copying three's shaders. */
function patched(material: THREE.MeshStandardMaterial, key: string, p: Patch): THREE.MeshStandardMaterial {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, cityUniforms);
    const put = (code: string, after: string, extra?: string) => (extra ? code.replace(`#include <${after}>`, `#include <${after}>\n${extra}`) : code);
    s.vertexShader = put(put(s.vertexShader, 'common', p.vertexPars), 'project_vertex', p.vertex);
    let f = put(s.fragmentShader, 'common', `uniform float uNight;\nuniform float uWet;\nuniform float uTime;\n${NOISE}\n${p.pars ?? ''}`);
    f = put(f, 'color_fragment', p.colour);
    f = put(f, 'roughnessmap_fragment', p.rough);
    f = put(f, 'metalnessmap_fragment', p.metal);
    f = put(f, 'normal_fragment_maps', p.normal);
    s.fragmentShader = put(f, 'emissivemap_fragment', p.emissive);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

// Buildings ------------------------------------------------------------------------

/** One material for every wall and roof. The window pattern is worked out per pixel, so a tower costs twelve triangles. */
export function facadeMaterial(): THREE.MeshStandardMaterial {
  return patched(new THREE.MeshStandardMaterial({ roughness: 0.85 }), 'facade', {
    vertexPars: /* glsl */ `
      attribute vec4 aLook; varying vec4 vLook; varying vec3 vWall; varying vec2 vSize; varying float vBase; varying float vSlope;`,
    vertex: /* glsl */ `
      vLook = aLook;
      vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vec3 metres = position * size;
      vBase = instanceMatrix[3].y;
      vSlope = normal.y;
      // vWall: along the wall, up the wall, and 1 on roofs.
      if (abs(normal.y) > 0.9) { vWall = vec3(metres.xz, 1.0); vSize = size.xz; }
      else if (aLook.w > 0.5) { float a = atan(position.x, position.z); vWall = vec3(a * size.x * 0.5, metres.y, 0.0); vSize = vec2(size.x * 3.1416, size.y); }
      else if (abs(normal.x) > abs(normal.z)) { vWall = vec3(metres.z * -sign(normal.x), metres.y, 0.0); vSize = vec2(size.z, size.y); }
      else { vWall = vec3(metres.x * sign(normal.z), metres.y, 0.0); vSize = vec2(size.x, size.y); }`,
    pars: /* glsl */ `
      varying vec4 vLook; varying vec3 vWall; varying vec2 vSize; varying float vBase; varying float vSlope;
      float gGlass = 0.0; float gRough = 0.86; float gMetal = 0.0; vec3 gLit = vec3(0.0); vec3 gTilt = vec3(0.0);`,
    colour: /* glsl */ `
      {
        int look = int(vLook.x + 0.5);
        float seed = vLook.y;
        vec3 wall = diffuseColor.rgb;
        float up = vWall.y + vBase, dist = length(vFogView);
        vec2 px = fwidth(vWall.xy) + 1e-5;
        float near = 1.0 - smoothstep(60.0, 160.0, dist);
        if (vWall.z > 0.5 && look != 8) {
          // Flat roof: gravel, joints and a darker rim.
          wall = mix(vec3(0.17, 0.17, 0.175), wall, look == 0 ? 0.85 : 0.18) * (0.86 + 0.2 * vnoise(vWall.xy * 0.7));
          vec2 e = vSize * 0.5 - abs(vWall.xy);
          if (look != 0 && look != 6) wall = mix(wall * 1.7, wall, smoothstep(0.3, 0.3 + px.x * 2.0, min(e.x, e.y)));
          gRough = 0.95;
        } else if (look == 8) {
          // Shingles; gable ends are plain boards.
          if (vSlope < 0.05) wall = vec3(0.62, 0.6, 0.56) * (0.94 + 0.06 * step(0.12, fract(up / 0.18)));
          else { float row = vWall.y / 0.16; vec2 id = vec2(floor(row), floor(vWall.x / 0.3 + 0.5 * mod(floor(row), 2.0)));
            wall *= mix(1.0, (0.72 + 0.4 * hash1(id + seed * 91.0)) * (0.8 + 0.2 * smoothstep(0.0, 0.25, fract(row))), near); }
          gRough = 0.92;
        } else if (look == 0) {
          wall *= 0.93 + 0.1 * vnoise(vWall.xy * 1.3 + seed * 50.0);
        } else if (look == 6) {
          // Ribbed metal with loading doors and high windows.
          float rib = fract(vWall.x / 0.42);
          float fine = 1.0 - smoothstep(0.15, 0.6, px.x / 0.42);
          wall *= 1.0 - 0.22 * fine * smoothstep(0.55, 0.95, rib);
          gTilt.x = fine * (rib < 0.5 ? 0.25 : -0.25) * smoothstep(0.0, 0.2, abs(rib - 0.5));
          wall *= 0.8 + 0.28 * vnoise(vec2(vWall.x * 0.35, vWall.y * 0.12) + seed * 30.0);
          gRough = 0.55; gMetal = 0.35;
          if (vBase < 1.0 && vSize.x > 14.0 && vSize.y > 5.0) {
            float n = floor(vSize.x / 9.0), cell = vSize.x / n, fu = fract((vWall.x + vSize.x * 0.5) / cell), id = floor((vWall.x + vSize.x * 0.5) / cell);
            float door = span(fu, 0.28, 0.72, px.x / cell) * (1.0 - smoothstep(4.0 - px.y, 4.0 + px.y, vWall.y)) * step(0.35, hash1(vec2(id, seed * 77.0)));
            vec3 shut = mix(vec3(0.55, 0.56, 0.55), vec3(0.3, 0.38, 0.45), step(0.6, hash1(vec2(id, seed * 13.0)))) * (0.82 + 0.18 * span(fract(vWall.y / 0.45), 0.12, 1.0, px.y / 0.45));
            wall = mix(wall, shut, door); gTilt.x *= 1.0 - door; gMetal *= 1.0 - door;
            float win = span(fract(vWall.x / 2.4), 0.08, 0.92, px.x / 2.4) * span(vWall.y / vSize.y, 0.66, 0.8, px.y / vSize.y);
            gGlass = win; vec2 pane = vec2(floor(vWall.x / 2.4), 3.0);
            gLit = vec3(1.0, 0.86, 0.6) * step(0.45, hash1(pane + seed * 40.0));
          }
        } else {
          // Everything with floors of windows.
          float storey = look == 7 ? 2.95 : look == 3 ? 3.7 : 3.3;
          float bay = look == 1 ? 2.6 : look == 2 ? 3.0 : look == 3 ? 1.6 : look == 4 ? 1.8 : look == 5 ? 4.2 : look == 9 ? 2.5 : 2.7;
          bay *= 0.9 + 0.35 * seed;
          float street = vLook.z > 0.5 && vBase < 1.0 ? 4.5 : 0.0;
          float n = max(1.0, floor(vSize.x / bay)); float cell = vSize.x / n;
          vec2 at = vec2((vWall.x + vSize.x * 0.5) / cell, (up - street) / storey);
          vec2 id = floor(at), f = fract(at), w = vec2(px.x / cell, px.y / storey);
          float h = hash1(id + seed * 137.0), h2 = hash1(id.yx * 1.7 + seed * 53.0);
          float win; vec3 frame = wall;
          if (look == 9) {
            // Bricks, stone lintels and sills.
            float row = up / 0.09; vec2 b = vec2(vWall.x / 0.26 + 0.5 * mod(floor(row), 2.0), row);
            float bn = near * (1.0 - smoothstep(0.2, 0.6, max(px.y / 0.09, px.x / 0.2)));
            float joint = max(smoothstep(0.8, 0.95, fract(b.y)), smoothstep(0.9, 0.98, fract(b.x)));
            wall *= mix(1.0, 0.8 + 0.4 * hash1(floor(b)), bn); wall = mix(wall, vec3(0.42, 0.4, 0.37), joint * 0.55 * bn);
            wall *= 0.88 + 0.22 * vnoise(vWall.xy * 0.35 + seed * 70.0);
            win = span(f.x, 0.27, 0.73, w.x) * span(f.y, 0.24, 0.8, w.y);
            float trim = span(f.x, 0.22, 0.78, w.x) * (span(f.y, 0.17, 0.24, w.y) + span(f.y, 0.8, 0.88, w.y));
            wall = mix(wall, vec3(0.55, 0.51, 0.44), clamp(trim, 0.0, 1.0) * step(street, up));
            frame = vec3(0.6, 0.58, 0.53);
          } else if (look == 7) {
            wall *= 0.86 + 0.14 * mix(0.8, smoothstep(0.0, 0.22, fract(up / 0.17)), near);
            win = span(f.x, 0.26, 0.74, w.x) * span(f.y, 0.3, 0.78, w.y) * step(0.24, h2);
            float trim = span(f.x, 0.22, 0.78, w.x) * span(f.y, 0.26, 0.82, w.y) * step(0.24, h2);
            wall = mix(wall, vec3(0.78, 0.77, 0.74), clamp(trim - win, 0.0, 1.0));
            frame = vec3(0.75);
          } else if (look == 2) {
            win = span(f.y, 0.32, 0.86, w.y); wall *= 0.92 + 0.1 * vnoise(vWall.xy * 0.4 + seed * 20.0);
            win *= 1.0 - 0.8 * (1.0 - span(f.x, 0.035, 0.965, w.x));
          } else if (look == 3) {
            win = span(f.x, 0.03, 0.97, w.x) * span(f.y, 0.03, 0.97, w.y);
            float solid = span(f.y, 0.03, 0.22, w.y); wall = mix(wall * 0.45, wall * 0.6, solid); win *= 1.0 - solid * 0.75;
          } else if (look == 4) {
            win = span(f.x, 0.3, 0.98, w.x) * (0.25 + 0.75 * span(f.y, 0.1, 0.94, w.y));
            gTilt.x = (f.x < 0.15 ? -0.5 : f.x < 0.3 ? 0.5 : 0.0) * near;
          } else if (look == 5) {
            // Balconies: deep shaded rooms behind pale slabs and glass rails.
            float slab = 1.0 - span(f.y, 0.08, 1.0, w.y), side = 1.0 - span(f.x, 0.05, 0.95, w.x);
            float open = clamp(1.0 - slab - side, 0.0, 1.0), rail = open * span(f.y, 0.08, 0.38, w.y);
            wall = mix(wall, wall * 0.36, open * 0.85);
            win = open * span(f.x, 0.14, 0.86, w.x) * span(f.y, 0.1, 0.8, w.y);
            wall = mix(wall, vec3(0.4, 0.47, 0.5), rail * 0.7); win *= 1.0 - rail * 0.5;
          } else {
            wall *= 0.9 + 0.14 * vnoise(vWall.xy * 0.4 + seed * 20.0);
            win = span(f.x, 0.2, 0.8, w.x) * span(f.y, 0.26, 0.84, w.y);
            wall *= 1.0 - 0.25 * span(f.x, 0.2, 0.8, w.x) * span(f.y, 0.2, 0.26, w.y);
          }
          // Frames across the glass, and a shadow under the lintel, for windows close enough to see them.
          float bars = max(1.0 - span(fract(f.x * 2.0 + 0.5), 0.045, 0.955, w.x * 2.0), 0.0) * near;
          if (look == 1 || look == 7 || look == 9) { wall = mix(wall, frame, win * bars); win *= 1.0 - bars * 0.9; }
          // Real rooms: some blinds are down, some curtains are pale.
          vec3 room = mix(vec3(0.035, 0.045, 0.055), vec3(0.32, 0.3, 0.26), step(0.68, h) * step(1.0 - 0.75 * h2, f.y) * (look == 3 ? 0.25 : 0.8));
          float lit = step(h2, look == 2 || look == 3 || look == 4 ? 0.4 : 0.46);
          vec3 lamp = mix(vec3(1.0, 0.72, 0.42), vec3(0.85, 0.93, 1.0), step(look == 9 || look == 7 || look == 5 ? 0.88 : 0.45, h)) * (0.45 + 0.75 * h);
          float inWindow = 1.0;
          if (street > 0.0 && up < street) {
            // Shops: big panes between piers, a dark plinth, a sign band above.
            float sn = max(1.0, floor(vSize.x / 4.5)), sc = vSize.x / sn, sf = fract((vWall.x + vSize.x * 0.5) / sc), sid = floor((vWall.x + vSize.x * 0.5) / sc);
            float sw = px.x / sc, sy = px.y / street;
            win = span(sf, 0.07, 0.93, sw) * span(up / street, 0.09, 0.7, sy);
            win *= 1.0 - (1.0 - span(fract(sf * 3.0), 0.03, 0.97, sw * 3.0)) * near;
            wall = mix(wall, vec3(0.13, 0.13, 0.14), span(up / street, 0.72, 0.98, sy) * 0.75);
            h = hash1(vec2(sid, seed * 31.0)); lit = step(h, 0.85);
            // Goods on low shelves behind the glass, darkness above them.
            vec2 shelf = floor(vec2(vWall.x / 0.55, up / 0.6)); float item = hash1(shelf + seed * 17.0);
            vec3 goods = 0.12 + 0.4 * vec3(hash1(shelf + 1.3), hash1(shelf + 5.1), hash1(shelf + 8.7));
            room = mix(vec3(0.018, 0.02, 0.024), goods, step(up, 0.6 + 1.5 * hash1(vec2(shelf.x, 2.0) + sid)) * step(0.35, item) * near * 0.55);
            lamp = mix(vec3(1.0, 0.82, 0.58), vec3(0.8, 0.95, 1.0), step(0.6, h)) * (0.75 + 0.6 * vnoise(vec2(vWall.x * 1.4, up * 1.6)));
          }
          wall = mix(wall, room, win);
          gGlass = win;
          gLit = lamp * lit;
          gTilt += win * vec3(hash1(id + 3.1) - 0.5, hash1(id + 7.7) - 0.5, 0.0) * (look == 3 ? 0.035 : 0.02);
        }
        // Grime where walls meet the pavement.
        if (vWall.z < 0.5 && vBase < 1.0) wall *= 0.72 + 0.28 * smoothstep(0.0, 2.2, vWall.y);
        diffuseColor.rgb = wall;
        gRough = mix(gRough, 0.07, gGlass);
        gMetal = mix(gMetal, look == 3 ? 0.55 : 0.12, gGlass);
        if (gGlass > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, look == 3 ? vec3(0.28, 0.36, 0.42) : vec3(0.2, 0.24, 0.28), gGlass * (look == 3 ? 0.75 : 0.2));
      }`,
    rough: 'roughnessFactor = gRough;',
    metal: 'metalnessFactor = gMetal;',
    normal: /* glsl */ `
      if (dot(gTilt, gTilt) > 0.0) { vec3 side = normalize(cross((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, normal)); normal = normalize(normal + side * gTilt.x + (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz * gTilt.y); }`,
    emissive: 'totalEmissiveRadiance += gLit * gGlass * uNight * 1.35;',
  });
}

// Street furniture, cars --------------------------------------------------------------

/**
 * Props carry their own colours per vertex. aMask: x takes the instance colour, y glows at
 * night, z is how shiny. aLook.x scales the glow, so single things can be dark.
 */
export function propMaterial(): THREE.MeshStandardMaterial {
  return patched(new THREE.MeshStandardMaterial({ roughness: 0.7 }), 'prop', {
    vertexPars: 'attribute vec3 aMask; attribute vec3 aColour; attribute vec4 aLook; varying vec3 vMask; varying vec3 vPaint; varying vec4 vLook;',
    vertex: 'vMask = aMask; vPaint = aColour; vLook = aLook;',
    pars: 'varying vec3 vMask; varying vec3 vPaint; varying vec4 vLook;',
    colour: 'diffuseColor.rgb = mix(vec3(1.0), diffuseColor.rgb, vMask.x) * vPaint;',
    rough: 'roughnessFactor = mix(0.85, 0.1, vMask.z);',
    metal: 'metalnessFactor = vMask.z * 0.35;',
    // Glow 2, 3, 4 are the lenses of a traffic light; aLook.y says which one is on, day and night.
    emissive: `if (vMask.y > 1.5) { float on = 1.0 - step(0.5, abs(vMask.y - vLook.y)); diffuseColor.rgb *= 0.12; totalEmissiveRadiance += vPaint * on * 3.2; }
      else totalEmissiveRadiance += vPaint * vMask.y * uNight * vLook.x * 5.0;`,
  });
}

/** Leaves: soft light through them, darker inside the crown. */
export function leafMaterial(map: THREE.Texture | null): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide });
  if (map) { m.map = map; m.alphaTest = 0.42; }
  return patched(m, map ? 'leaf' : 'leafFar', {
    vertexPars: 'attribute vec3 aMask; attribute vec3 aColour; varying vec3 vMask; varying vec3 vPaint;',
    vertex: 'vMask = aMask; vPaint = aColour;',
    pars: 'varying vec3 vMask; varying vec3 vPaint;',
    colour: 'diffuseColor.rgb = mix(vec3(1.0), diffuseColor.rgb, vMask.x) * vPaint;',
    // Cards face every way; light them all from their place on the crown.
    normal: map ? 'normal = normalize(vNormal);' : undefined,
  });
}

// Signs ----------------------------------------------------------------------------------

export function signMaterial(atlas: THREE.Texture): THREE.MeshStandardMaterial {
  return patched(new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.6 }), 'sign', {
    pars: 'varying vec4 vLook;',
    vertexPars: 'attribute vec4 aLook; varying vec4 vLook;',
    vertex: 'vMapUv = aLook.xy + uv * aLook.zw; vLook = aLook;',
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * vColor.r * uNight * 1.6;',
    colour: 'diffuseColor.rgb = texture2D(map, vMapUv).rgb;',
  });
}

// Ground ---------------------------------------------------------------------------------

export function groundMaterial(anisotropy: number): THREE.MeshStandardMaterial {
  return patched(new THREE.MeshStandardMaterial({ map: grainTexture(256, 150, 100, 40, anisotropy), roughness: 0.95 }), 'ground', {
    vertexPars: 'attribute float aKind; varying float vKind; varying vec2 vM;',
    vertex: 'vKind = aKind; vM = uv;',
    pars: 'varying float vKind; varying vec2 vM; float gRough = 0.95; vec3 gTilt = vec3(0.0);',
    colour: /* glsl */ `
      {
        int kind = int(vKind + 0.5);
        vec2 px = fwidth(vM) + 1e-5;
        float g1 = texture2D(map, vM / 2.3).r, g2 = texture2D(map, vM / 17.0).r, big = vnoise(vM * 0.13);
        vec3 c;
        if (kind == 1) {
          c = mix(vec3(0.075, 0.13, 0.032), vec3(0.15, 0.19, 0.055), big * 0.7 + g2 * 0.4 - 0.1) * (0.35 + 0.95 * g1);
        } else if (kind == 0 || kind == 5) {
          float s = kind == 0 ? 1.1 : 1.5; vec2 q = vM / s, f = fract(q), w = px / s;
          float joint = 1.0 - span(f.x, 0.025, 0.975, w.x) * span(f.y, 0.025, 0.975, w.y);
          c = vec3(0.4, 0.385, 0.36) * (0.84 + 0.2 * mix(0.5, hash1(floor(q)), 1.0 - smoothstep(0.3, 0.8, w.x))) * (0.62 + 0.5 * g1) * (0.86 + 0.25 * g2) * (1.0 - 0.45 * joint);
        } else if (kind == 2) c = vec3(0.085, 0.087, 0.092) * (0.6 + 0.6 * g1) * (0.75 + 0.5 * g2);
        else if (kind == 3) {
          vec2 q = vM / 5.0, w = px / 5.0;
          c = vec3(0.3, 0.295, 0.28) * (0.65 + 0.45 * g1) * (0.6 + 0.65 * g2) * (0.85 + 0.3 * big) * (0.72 + 0.28 * span(fract(q.x), 0.01, 0.99, w.x) * span(fract(q.y), 0.01, 0.99, w.y));
        } else if (kind == 4) {
          c = vec3(0.012, 0.05, 0.058); gRough = 0.16;
          vec2 p = vM * 0.55; float t = uTime;
          vec2 r = vec2(vnoise(p + t * vec2(0.5, 0.3)) - vnoise(p * 1.9 - t * vec2(0.35, 0.6)), vnoise(p * 1.3 + 9.0 - t * vec2(0.4, 0.2)) - vnoise(p * 2.3 + t * vec2(0.3, 0.5)));
          gTilt = vec3(r.x, 0.0, r.y) * 0.16 / (1.0 + px.x * 5.0 + px.y * 5.0);
        } else if (kind == 6) c = vec3(0.72);
        else c = vec3(0.47, 0.46, 0.44) * (0.7 + 0.4 * g1) * (0.55 + 0.45 * span(fract(vM.x / 1.8), 0.012, 0.988, px.x / 1.8));
        diffuseColor.rgb = c;
      }`,
    rough: 'roughnessFactor = gRough;',
    normal: 'normal = normalize(normal + (viewMatrix * vec4(gTilt, 0.0)).xyz);',
  });
}
