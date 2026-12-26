/** People whose legs and arms are swung by the graphics card, so hundreds can walk at once. Their shapes come from art/people.py. */
import * as THREE from 'three';
import { patched } from './air.ts';

/** aPaint: openness to the sky (0..255) and what a part is made of. aLimb: height of the joint, height of the bend below it, side (1 legs, 2 arms), how firmly it is carried along. */
export const ATTRIBUTES = 'attribute vec2 aPaint; attribute vec4 aLimb; attribute vec4 aLook;';
/**
 * aLook: x is the step (a full circle is two steps), y how big the steps are, z and w choose
 * the colours. A foot swings forward with a bent knee and is planted with a straight one.
 */
export const STEP = /* glsl */ `
  { float swing = sin(aLook.x), big = aLook.y, side = sign(aLimb.z);
    if (side != 0.0) {
      bool arm = abs(aLimb.z) > 1.5;
      float turn = (arm ? -0.45 : 0.5) * side * swing * big * aLimb.w;
      float bend = (arm ? 0.2 + 0.3 * big : -max(0.0, side * cos(aLook.x)) * 0.95 * big - 0.03) * smoothstep(aLimb.y + 0.055, aLimb.y - 0.055, transformed.y);
      vec2 q = transformed.yz - vec2(aLimb.y, 0.0); float c = cos(bend), s = sin(bend);
      transformed.yz = vec2(q.x * c + q.y * s, -q.x * s + q.y * c) + vec2(aLimb.y, 0.0);
      q = transformed.yz - vec2(aLimb.x, 0.0); c = cos(turn); s = sin(turn);
      transformed.yz = vec2(q.x * c + q.y * s, -q.x * s + q.y * c) + vec2(aLimb.x, 0.0);
    } else {
      // Shoulders turn against the hips, and the head stays level.
      float twist = 0.09 * swing * big * smoothstep(0.95, 1.4, transformed.y) * smoothstep(1.62, 1.48, transformed.y), c = cos(twist), s = sin(twist);
      transformed.xz = vec2(transformed.x * c + transformed.z * s, -transformed.x * s + transformed.z * c);
    }
    transformed.y -= 0.04 * abs(swing) * big; }`;

export function personMaterial(): THREE.MeshStandardMaterial {
  return patched(new THREE.MeshStandardMaterial({ roughness: 0.88 }), 'person', {
    vertexPars: `${ATTRIBUTES} flat varying float vPart; varying float vBake; varying vec2 vWho; varying vec3 vPlace;`,
    shape: STEP,
    vertex: 'vPart = aPaint.y; vBake = aPaint.x / 255.0; vWho = aLook.zw; vPlace = position;',
    pars: `flat varying float vPart; varying float vBake; varying vec2 vWho; varying vec3 vPlace; float gR = 0.9; float gFold = 0.0;
      vec3 pickOne(float h, vec3 a, vec3 b, vec3 c, vec3 d) { return h < 0.35 ? a : h < 0.6 ? b : h < 0.8 ? c : d; }`,
    colour: `{ int zone = int(vPart + 0.5); gCavity = max(vBake, 0.45); gRim = 0.35; if (zone == 3) gScatter = 1.0;
      if (zone == 1) gFold = 1.0;
      else if (zone == 2) { diffuseColor.rgb = pickOne(vWho.x, vec3(0.02, 0.032, 0.07), vec3(0.018, 0.018, 0.02), vec3(0.2, 0.15, 0.095), vec3(0.075, 0.075, 0.085)); gFold = 0.8; }
      else if (zone == 3) { diffuseColor.rgb = mix(vec3(0.5, 0.27, 0.18), vec3(0.085, 0.042, 0.026), pow(fract(vWho.y * 7.3), 1.5)); gR = 0.55; }
      else if (zone == 4) { diffuseColor.rgb = pickOne(vWho.y, vec3(0.012, 0.01, 0.009), vec3(0.05, 0.025, 0.013), vec3(0.24, 0.15, 0.065), vec3(0.28, 0.27, 0.26)); gR = 0.6; }
      else if (zone == 5) { diffuseColor.rgb = fract(vWho.x * 5.3) < 0.7 ? vec3(0.02, 0.017, 0.015) : vec3(0.55, 0.54, 0.52); gR = 0.45; }
      else if (zone == 6) { diffuseColor.rgb = pickOne(fract(vWho.x * 3.7), vec3(0.13, 0.12, 0.105), vec3(0.16, 0.065, 0.025), vec3(0.05, 0.075, 0.05), vec3(0.03, 0.045, 0.09)); gR = 0.6; }
      else if (zone == 7) diffuseColor.rgb = pickOne(fract(vWho.y * 5.1), vec3(0.6), vec3(0.25, 0.32, 0.42), vec3(0.45, 0.1, 0.08), vec3(0.34, 0.33, 0.31));
      else diffuseColor.rgb = vec3(0.1); }`,
    rough: 'roughnessFactor = gR;',
    // Folds in cloth, mostly running downwards.
    normal: `if (gFold > 0.0) { vec2 q = vec2(vPlace.x * 2.6 + vPlace.z * 2.1 + vWho.x, vPlace.y * 0.7); vec2 g = texture2D(uNoise, q).rg - texture2D(uNoise, q + vec2(0.02, 0.012)).rg; normal = normalize(normal + (viewMatrix * vec4(g.x, g.y * 0.4, g.x * 0.7, 0.0)).xyz * 4.5 * gFold * (1.0 - smoothstep(12.0, 40.0, length(vFogView)))); }`,
  });
}
export const COATS: readonly number[] = [0x2b2f36, 0x3d4a5c, 0x6a2f2c, 0xb9b3a6, 0x55624a, 0x7a6045, 0x1f2d4a, 0x983c35, 0xcfcac0, 0x5b6f7f, 0xb08a3c, 0x6f527a, 0x2f5a52, 0x4a4540];
