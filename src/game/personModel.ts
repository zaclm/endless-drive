/** People whose legs and arms are swung by the graphics card, so hundreds can walk at once. Their shapes come from art/figures.py. */
import * as THREE from 'three';
import { patched } from './air.ts';

/** What the parts of a person are made of, in the order of STUFF in art/figures.py. */
export const PERSON_STUFF = ['own', 'coat', 'trousers', 'skin', 'hair', 'shoe', 'bag', 'shirt', 'eye', 'lip', 'iris', 'pupil', 'hat', 'metal', 'lens', 'sole', 'brow', 'trim'] as const;
export type PersonStuff = (typeof PERSON_STUFF)[number];
const Z = (n: PersonStuff) => PERSON_STUFF.indexOf(n);

/** aPaint: openness to the sky (0..255), what a part is made of, the limb it hangs on (0, 1 left leg, 3 right leg, 4 left arm, 2 none), how firmly it is carried along (0..255). */
export const ATTRIBUTES = 'attribute vec4 aPaint; attribute vec4 aLook;';
/** Heights of the joints: hip, knee, shoulder, elbow. The same as in art/figures.py. */
const JOINTS = /* glsl */ `
  float limb = aPaint.z - 2.0, side = sign(limb), firm = aPaint.w / 255.0; bool arm = abs(limb) > 1.5; vec2 joint = arm ? vec2(1.43, 1.12) : vec2(0.93, 0.5);`;
/**
 * aLook: x is the step (a full circle is two steps), y how big the steps are, z and w choose
 * the colours. A foot swings forward with a bent knee and is planted with a straight one.
 * People with a name need no colours by chance: for them z is 2 plus how far they have sat down, and w holds
 * how far the head is turned (whole steps of 64, straight on in the middle) and how high a hand is raised (the rest).
 */
export const STEP = /* glsl */ `
  { ${JOINTS} float swing = sin(aLook.x), big = aLook.y, down = aLook.z > 1.5 ? clamp(aLook.z - 2.0, 0.0, 1.0) : 0.0, raised = aLook.z > 1.5 ? fract(aLook.w) : 0.0, turned = aLook.z > 1.5 ? (floor(aLook.w) - 32.0) / 26.0 : 0.0;
    if (side != 0.0) {
      float turn = (arm ? -0.45 : 0.5) * side * swing * big * firm;
      float bend = arm ? 0.2 + 0.3 * big : -max(0.0, side * cos(aLook.x)) * 0.95 * big - 0.03;
      // Sitting: thighs forward, shins down, hands towards the knees. A raised hand is the right one.
      if (arm) { float lift = side < 0.0 ? raised : raised * 0.35; turn += (0.42 * down + 0.75 * lift) * firm; bend += 0.75 * down * (1.0 - lift) + 1.25 * lift; } else { turn += 1.46 * down * firm; bend -= 1.42 * down; }
      bend *= smoothstep(joint.y + 0.055, joint.y - 0.055, transformed.y);
      vec2 q = transformed.yz - vec2(joint.y, 0.0); float c = cos(bend), s = sin(bend);
      transformed.yz = vec2(q.x * c + q.y * s, -q.x * s + q.y * c) + vec2(joint.y, 0.0);
      q = transformed.yz - vec2(joint.x, 0.0); c = cos(turn); s = sin(turn);
      transformed.yz = vec2(q.x * c + q.y * s, -q.x * s + q.y * c) + vec2(joint.x, 0.0);
    } else {
      // Shoulders turn against the hips, and the head stays level.
      float twist = 0.09 * swing * big * smoothstep(0.95, 1.4, transformed.y) * smoothstep(1.62, 1.48, transformed.y), c = cos(twist), s = sin(twist);
      transformed.xz = vec2(transformed.x * c + transformed.z * s, -transformed.x * s + transformed.z * c);
      float look = turned * smoothstep(1.47, 1.56, transformed.y); c = cos(look); s = sin(look);
      transformed.xz = vec2(transformed.x * c + (transformed.z + 0.02) * s, -transformed.x * s + (transformed.z + 0.02) * c - 0.02);
    }
    transformed.y -= 0.04 * abs(swing) * big + 0.44 * down; }`;
/** The same for the way surfaces face, for people who sit, wave and look around. */
const FACING = /* glsl */ `
  if (aLook.z > 1.5) { ${JOINTS} float down = clamp(aLook.z - 2.0, 0.0, 1.0), raised = fract(aLook.w), a = 0.0, lower = smoothstep(joint.y + 0.055, joint.y - 0.055, position.y);
    if (arm) { float lift = side < 0.0 ? raised : raised * 0.35; a = (0.42 * down + 0.75 * lift) * firm + (0.2 + 0.75 * down * (1.0 - lift) + 1.25 * lift) * lower; }
    else if (side != 0.0) a = 1.46 * down * firm - 1.42 * down * lower;
    float c = cos(a), s = sin(a); objectNormal.yz = vec2(objectNormal.y * c + objectNormal.z * s, -objectNormal.y * s + objectNormal.z * c);
    if (side == 0.0) { a = (floor(aLook.w) - 32.0) / 26.0 * smoothstep(1.47, 1.56, position.y); c = cos(a); s = sin(a); objectNormal.xz = vec2(objectNormal.x * c + objectNormal.z * s, -objectNormal.x * s + objectNormal.z * c); }
  }`;
/** Packs a head turned by `head` radians and a hand raised 0..1 into one number. */
export const gesture = (head: number, hand: number): number => Math.round(32 + Math.max(-1.2, Math.min(1.2, head)) * 26) + Math.max(0, Math.min(0.99, hand));

/** The colours a person of the crowd gets by chance. Fills `ink`, the colour of the part. */
const BY_CHANCE = /* glsl */ `
  vec3 skin = mix(vec3(0.55, 0.3, 0.2), vec3(0.11, 0.055, 0.035), pow(fract(vWho.y * 7.3), 1.35)), hairy = pickOne(vWho.y, vec3(0.012, 0.01, 0.009), vec3(0.045, 0.023, 0.012), vec3(0.2, 0.12, 0.052), vec3(0.3, 0.29, 0.28)); float cut = fract(vWho.x * 9.1);
  if (zone == ${Z('trousers')}) { ink = pickOne(vWho.x, vec3(0.03, 0.05, 0.105), vec3(0.018, 0.018, 0.02), vec3(0.2, 0.15, 0.095), vec3(0.075, 0.075, 0.085)); denim = vWho.x < 0.35 ? 1.0 : 0.0; }
  else if (zone == ${Z('skin')} || zone == ${Z('lip')}) ink = skin;
  else if (zone == ${Z('hair')} || zone == ${Z('brow')}) ink = hairy;
  else if (zone == ${Z('shoe')}) ink = fract(vWho.x * 5.3) < 0.7 ? vec3(0.022, 0.017, 0.014) : vec3(0.42, 0.41, 0.39);
  else if (zone == ${Z('bag')}) ink = pickOne(fract(vWho.x * 3.7), vec3(0.13, 0.12, 0.105), vec3(0.16, 0.065, 0.025), vec3(0.05, 0.075, 0.05), vec3(0.03, 0.045, 0.09));
  else if (zone == ${Z('shirt')}) ink = pickOne(fract(vWho.y * 5.1), vec3(0.6), vec3(0.25, 0.32, 0.42), vec3(0.5, 0.42, 0.36), vec3(0.34, 0.33, 0.31));
  else if (zone == ${Z('hat')}) ink = pickOne(fract(vWho.y * 11.3), vec3(0.02, 0.022, 0.028), vec3(0.3, 0.27, 0.22), vec3(0.2, 0.03, 0.03), vec3(0.025, 0.05, 0.1));
  else if (zone == ${Z('trim')}) ink = pickOne(fract(vWho.x * 13.7), vec3(0.22, 0.03, 0.03), vec3(0.03, 0.06, 0.16), vec3(0.4, 0.3, 0.1), vec3(0.04, 0.045, 0.05));
  else if (zone == ${Z('iris')}) ink = pickOne(fract(vWho.y * 17.9), vec3(0.05, 0.025, 0.01), vec3(0.09, 0.05, 0.02), vec3(0.05, 0.1, 0.16), vec3(0.06, 0.1, 0.05));
  pattern = zone == ${Z('coat')} ? (cut < 0.2 ? 1.0 : cut < 0.34 ? 2.0 : 0.0) : 0.0;`;
/** The colours of one certain person, painted onto the points by art/cast.py, a little washed out like real cloth: the last number is how worn the denim is, in hundredths, or the cloth of the coat. */
const BY_NAME = /* glsl */ `ink = pow(vInk.rgb / 255.0, vec3(2.2)); if (zone != ${Z('skin')} && zone != ${Z('lip')}) ink = mix(vec3(dot(ink, vec3(0.3, 0.59, 0.11))), ink, zone == ${Z('hair')} || zone == ${Z('brow')} ? 0.8 : 0.66); denim = zone == ${Z('trousers')} ? vInk.a / 100.0 : 0.0; pattern = zone == ${Z('coat')} ? vInk.a : 0.0;`;

export interface PersonPatch { /** Colours come with the points instead of by chance, and the pose from aLook. */ named?: boolean }

/** Skin, eyes, hair and cloth, for the crowd and for people with a name. */
export function personMaterial(key = 'person', p: PersonPatch = {}): THREE.MeshStandardMaterial {
  return patched(new THREE.MeshStandardMaterial({ roughness: 0.88 }), key, {
    vertexPars: `${ATTRIBUTES} flat varying float vPart; varying float vBake; varying vec2 vWho; varying vec3 vPlace; ${p.named ? 'attribute vec4 aInk; flat varying vec4 vInk;' : ''}`,
    shape: STEP,
    ...(p.named && { turn: FACING }),
    vertex: `vPart = aPaint.y; vBake = aPaint.x / 255.0; vWho = aLook.zw; vPlace = position; ${p.named ? 'vInk = aInk; vWho = vec2(0.3, 0.6);' : ''}`,
    pars: /* glsl */ `flat varying float vPart; varying float vBake; varying vec2 vWho; varying vec3 vPlace; float gR = 0.9; float gFold = 0.0; vec2 gHair = vec2(0.0);
      ${p.named ? 'flat varying vec4 vInk;' : ''}
      vec3 pickOne(float h, vec3 a, vec3 b, vec3 c, vec3 d) { return h < 0.35 ? a : h < 0.6 ? b : h < 0.8 ? c : d; }`,
    colour: /* glsl */ `
      { int zone = int(vPart + 0.5); vec3 ink = diffuseColor.rgb; float denim = 0.0, pattern = 0.0, away = length(vFogView), fine = 1.0 - smoothstep(5.0, 16.0, away);
        ${p.named ? BY_NAME : BY_CHANCE}
        gCavity = max(vBake, 0.4); gRim = zone == ${Z('hair')} ? 0.08 : 0.3;
        if (zone == ${Z('skin')} || zone == ${Z('lip')}) {
          gScatter = 1.0; gR = 0.5;
          // Blood shows in cheeks, nose, ears and knuckles; pores and freckles break up the rest.
          float warm = 0.5 * exp(-dot(vec2(abs(vPlace.x) - 0.045, vPlace.y - 1.622) * 26.0, vec2(abs(vPlace.x) - 0.045, vPlace.y - 1.622) * 26.0)) + 0.5 * exp(-pow(length(vPlace - vec3(0.0, 1.62, 0.105)) * 45.0, 2.0)) + 0.35 * smoothstep(0.072, 0.082, abs(vPlace.x)) * step(1.5, vPlace.y) + 0.3 * smoothstep(0.83, 0.79, vPlace.y) * step(0.7, vPlace.y);
          ink *= mix(vec3(1.0), vec3(1.08, 0.86, 0.83), warm); ink *= 0.93 + 0.14 * texture2D(uNoise, vPlace.xy * 9.0 + vPlace.z * 5.0).r; ink *= 1.0 - 0.12 * fine * texture2D(uNoise, vPlace.xy * 41.0 + vPlace.z * 23.0).g;
          if (zone == ${Z('lip')}) { ink *= vec3(0.86, 0.62, 0.6); gR = 0.4; }
        } else if (zone == ${Z('hair')} || zone == ${Z('brow')}) {
          // Strands run from the crown down.
          float a = atan(vPlace.x, vPlace.z + 0.02); vec2 q = vec2(a * 7.0, vPlace.y * 1.3 + length(vPlace.xz) * 2.0); float strand = texture2D(uNoise, q).r, thin1 = texture2D(uNoise, q * vec2(3.1, 1.4)).g;
          ink *= 0.4 + 1.2 * mix(0.5, strand * 0.5 + thin1 * 0.5, fine); gHair = (vec2(texture2D(uNoise, q + vec2(0.012, 0.0)).r - strand, 0.0) * 5.0 + vec2(texture2D(uNoise, q * vec2(3.1, 1.4) + vec2(0.02, 0.0)).g - thin1, 0.0) * 4.0) * fine; gR = 0.5;
        } else if (zone == ${Z('eye')}) { ink = vec3(0.62, 0.59, 0.56) * (0.75 + 0.25 * smoothstep(0.0, 0.012, 0.0145 - abs(abs(vPlace.x) - 0.0315))); gR = 0.12; }
        else if (zone == ${Z('iris')}) { ink *= 1.3; gR = 0.08; }
        else if (zone == ${Z('pupil')}) { ink = vec3(0.008); gR = 0.12; }
        else if (zone == ${Z('metal')}) { ink = vec3(0.62, 0.5, 0.28); gR = 0.25; }
        else if (zone == ${Z('lens')}) { ink = vec3(0.015); gR = 0.06; }
        else if (zone == ${Z('sole')}) { ink = vec3(0.42, 0.41, 0.39); gR = 0.8; }
        else if (zone == ${Z('shoe')} || zone == ${Z('bag')}) { gR = 0.5; ink *= 0.85 + 0.3 * texture2D(uNoise, vPlace.zy * 6.0).r; }
        else {
          gFold = zone == ${Z('trousers')} ? 0.8 : 1.0; ink *= 0.9 + 0.2 * texture2D(uNoise, vPlace.xy * 1.7 + vPlace.z).r;
          if (denim > 0.5) ink *= mix(vec3(1.0), vec3(1.75, 1.6, 1.4), 0.75 * smoothstep(0.25, 0.7, texture2D(uNoise, vPlace.xy * vec2(3.0, 1.1) + vPlace.z).g) * smoothstep(0.02, 0.09, vPlace.z)) * (0.88 + 0.24 * texture2D(uNoise, vPlace.xy * 60.0 + vPlace.z * 40.0).b * fine);
          float across = atan(vPlace.x, vPlace.z) * 0.16; if (abs(vPlace.x) > 0.19) across = vPlace.z;
          // Woven stripes and checks.
          if (pattern > 0.5 && pattern < 1.5) ink = mix(ink, ink * 0.3 + 0.3, 0.75 * smoothstep(0.35, 0.42, abs(fract(across * 42.0) - 0.5)) * (1.0 - smoothstep(9.0, 22.0, away)));
          else if (pattern > 1.5) { vec2 q = abs(fract(vec2(across, vPlace.y) * 17.0) - 0.5); ink *= mix(1.0, 0.62 + 0.75 * step(0.27, q.x) * 0.5 + 0.75 * step(0.27, q.y) * 0.5, 1.0 - smoothstep(9.0, 26.0, away)); }
        }
        diffuseColor.rgb = ink; }`,
    rough: 'roughnessFactor = gR;',
    metal: `metalnessFactor = int(vPart + 0.5) == ${Z('metal')} ? 1.0 : 0.0;`,
    // Folds in cloth, mostly running downwards, and single hairs.
    // Points at the edge of hair and cloth may look away from us; turn them round, or they catch the whole sky.
    normal: `{ vec3 to = normalize(vViewPosition); normal = normalize(normal + to * max(0.0, 0.16 - dot(normal, to))); }
      if (gFold > 0.0) { vec2 q = vec2(vPlace.x * 2.6 + vPlace.z * 2.1 + vWho.x, vPlace.y * 0.7); vec2 g = texture2D(uNoise, q).rg - texture2D(uNoise, q + vec2(0.02, 0.012)).rg; normal = normalize(normal + (viewMatrix * vec4(g.x, g.y * 0.4, g.x * 0.7, 0.0)).xyz * 3.2 * gFold * (1.0 - smoothstep(12.0, 40.0, length(vFogView)))); }
      if (gHair.x != 0.0) { vec3 along = normalize(cross(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz) + 1e-5); normal = normalize(normal + along * gHair.x); }`,
  });
}
export const COATS: readonly number[] = [0x2b2f36, 0x3d4a5c, 0x6a2f2c, 0xb9b3a6, 0x55624a, 0x7a6045, 0x1f2d4a, 0x983c35, 0xcfcac0, 0x5b6f7f, 0xb08a3c, 0x6f527a, 0x2f5a52, 0x4a4540, 0xe4ded0, 0xc4674a, 0x7fa3b0];
