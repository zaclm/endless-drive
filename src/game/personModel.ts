/** People whose legs and arms are swung by the graphics card, so hundreds can walk at once. Their shapes come from art/figures.py. */
import * as THREE from 'three';
import { patched } from './air.ts';

/** What the parts of a person are made of, in the order of STUFF in art/figures.py. */
export const PERSON_STUFF = ['own', 'coat', 'trousers', 'skin', 'hair', 'shoe', 'bag', 'shirt', 'eye', 'lip', 'iris', 'pupil', 'hat', 'metal', 'lens', 'sole', 'brow', 'trim', 'tooth', 'mouth', 'tongue', 'lash'] as const;
export type PersonStuff = (typeof PERSON_STUFF)[number];
const Z = (n: PersonStuff) => PERSON_STUFF.indexOf(n);

/** aPaint: openness to the sky (0..255), what a part is made of, the limb it hangs on (0, 1 left leg, 3 right leg, 4 left arm, 2 none), how firmly it is carried along (0..255); on a head: age times 16 plus stubble, both 0..15. */
export const ATTRIBUTES = 'attribute vec4 aPaint; attribute vec4 aLook;';
/** Heights of the joints: hip, knee, shoulder, elbow. The same as in art/figures.py. */
const JOINTS = /* glsl */ `
  float limb = aPaint.z - 2.0, side = sign(limb), firm = aPaint.w / 255.0; bool arm = abs(limb) > 1.5; vec2 joint = arm ? vec2(1.43, 1.12) : vec2(0.93, 0.5);`;
/**
 * aLook: x is the step (a full circle is two steps), y how big the steps are, z and w choose
 * the colours. A foot swings forward with a bent knee and is planted with a straight one.
 * People with a name need no colours by chance: for them z is 2 plus how far they have sat down plus twice how far
 * the mouth is open (0..15), and w holds how far the head is turned (whole steps of 64, straight on in the middle),
 * how high a hand is raised (the rest), and 64 times how much they smile (0..7).
 */
export const STEP = /* glsl */ `
  { ${JOINTS} float swing = sin(aLook.x), big = aLook.y, down = aLook.z > 1.5 ? clamp(mod(aLook.z, 2.0), 0.0, 1.0) : 0.0, raised = aLook.z > 1.5 ? fract(aLook.w) : 0.0, turned = aLook.z > 1.5 ? (mod(floor(aLook.w), 64.0) - 32.0) / 26.0 : 0.0;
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
  if (aLook.z > 1.5) { ${JOINTS} float down = clamp(mod(aLook.z, 2.0), 0.0, 1.0), raised = fract(aLook.w), a = 0.0, lower = smoothstep(joint.y + 0.055, joint.y - 0.055, position.y);
    if (arm) { float lift = side < 0.0 ? raised : raised * 0.35; a = (0.42 * down + 0.75 * lift) * firm + (0.2 + 0.75 * down * (1.0 - lift) + 1.25 * lift) * lower; }
    else if (side != 0.0) a = 1.46 * down * firm - 1.42 * down * lower;
    float c = cos(a), s = sin(a); objectNormal.yz = vec2(objectNormal.y * c + objectNormal.z * s, -objectNormal.y * s + objectNormal.z * c);
    if (side == 0.0) { a = (mod(floor(aLook.w), 64.0) - 32.0) / 26.0 * smoothstep(1.47, 1.56, position.y); c = cos(a); s = sin(a); objectNormal.xz = vec2(objectNormal.x * c + objectNormal.z * s, -objectNormal.x * s + objectNormal.z * c); }
  }`;
/** Packs a head turned by `head` radians, a hand raised 0..1 and a smile 0..1 into one number. */
export const gesture = (head: number, hand: number, smile = 0): number => 64 * Math.round(7 * Math.max(0, Math.min(1, smile))) + Math.round(32 + Math.max(-1.2, Math.min(1.2, head)) * 26) + Math.max(0, Math.min(0.99, hand));
/** Packs how far somebody has sat down (0..1) and how far the mouth is open (0..1) into one number. */
export const posture = (sit: number, mouth = 0): number => 2 + Math.max(0, Math.min(0.999, sit)) + 2 * Math.round(15 * Math.max(0, Math.min(1, mouth)));

/**
 * What faces do. All heads have eyes and mouth in the same place (art/heads.py), so one rule moves them all: lids slide
 * down over the eyeball, the lower lip and the chin drop, corners of the mouth and cheeks rise, brows lift.
 */
const FACE = /* glsl */ `
  vGaze = vec3(0.0);
  if (aPaint.z == 2.0 && position.y > 1.5) {
    int part = int(aPaint.y + 0.5); bool named = aLook.z > 1.5; float luck = 0.37;
    #ifdef USE_INSTANCING_COLOR
      luck = named ? fract(instanceColor.r * 91.7 + instanceColor.g * 37.3 + instanceColor.b * 11.1) : fract(aLook.z * 7.7 + aLook.w * 3.1);
    #endif
    float t = uTime + luck * 97.0, k = floor(t / 3.4), ph = t - k * 3.4 - fract(sin(k * 12.9898 + luck * 78.2) * 43758.5) * 2.6;
    float blink = smoothstep(0.0, 0.07, ph) * smoothstep(0.25, 0.11, ph), open = named ? floor(aLook.z * 0.5 - 1.0) / 15.0 : 0.0, smile = named ? floor(aLook.w / 64.0) / 7.0 : 0.35 * fract(luck * 5.3);
    // The eyes jump from one thing to the next. (On teeth the same number says how far the mouth is open.)
    float j = floor(t * 0.9), h = fract(sin(j * 41.3 + luck * 17.0) * 9371.3), g = fract(h * 57.3); vGaze = part != ${Z('iris')} ? vec3(open) : vec3((h - 0.5) * (named && open > 0.0 ? 0.16 : 0.42), (g - 0.6) * 0.14, luck);
    vec3 p = transformed; float X = abs(p.x), sx = p.x < 0.0 ? -1.0 : 1.0;
    vec3 e = vec3(X - 0.0315, p.y - 1.654, p.z - 0.0722); float far = length(e);
    if (part != ${Z('iris')} && far < 0.025 && e.z > -0.004) {
      float u = clamp((e.x + 0.0003) / 0.0146, -1.0, 1.0), up = 0.0045 * pow(max(1.0 - pow(abs(u), 2.3), 0.0), 1.6) + 0.028 * e.x, low = -0.0056 * pow(max(1.0 - pow(abs(u - 0.3 * (1.0 - u * u)), 2.3), 0.0), 0.44) + 0.028 * e.x;
      float R = sqrt(max(0.000216 - e.x * e.x, 0.000004)), a = atan(e.y, e.z), au = asin(clamp(up / R, -0.99, 0.99)), al = asin(clamp(low / R, -0.99, 0.99)), near = smoothstep(0.025, 0.018, far);
      if (part == ${Z('lash')}) a -= blink * (au - al) * 1.02;
      else if (a > mix(al, au, 0.5)) a -= blink * (au - al) * 1.04 * (1.0 - smoothstep(0.0, 0.42, a - au)) * near;
      else a += (0.1 * blink + 0.17 * smile) * (au - al) * smoothstep(-0.45, 0.0, a - al) * near;
      e.yz = length(e.yz) * vec2(sin(a), cos(a)); p.y = 1.654 + e.y; p.z = 0.0722 + e.z;
    }
    float line = 1.5865 + 2.4 * X * X - 0.0011 * exp(-X * X / 0.00004225), lip = sqrt(max(0.0, 1.0 - X * X / 0.000625)), below = (line - position.y) / 0.016;
    float drop = part == ${Z('tooth')} || part == ${Z('tongue')} ? step(position.y, 1.5836) : part == ${Z('mouth')} ? 0.0 : below > 0.0 ? mix(lip, smoothstep(0.08, 0.03, X) * smoothstep(1.5, 1.54, position.y) * smoothstep(0.0, 0.055, position.z), smoothstep(0.0, 1.0, below)) : -0.14 * lip * smoothstep(-1.0, 0.0, below);
    p.y -= 0.0115 * open * drop; p.z -= 0.0035 * open * max(drop, 0.0);
    vec3 corner = vec3(X - 0.0252, position.y - 1.588, position.z - 0.0895), cheek = vec3(X - 0.04, position.y - 1.621, position.z - 0.082), brow = vec3(X - 0.03, position.y - 1.68, position.z - 0.0885);
    if (part != ${Z('tooth')} && part != ${Z('tongue')} && part != ${Z('mouth')} && part != ${Z('iris')}) {
      float s = smile * exp(-dot(corner, corner) / 0.00022); p += s * vec3(sx * 0.0042, 0.0042, -0.0028);
      s = smile * exp(-dot(cheek, cheek) / 0.0003); p += s * vec3(sx * 0.0008, 0.0022, 0.0016);
      p.y += 0.0042 * exp(-dot(brow, brow) / 0.00028) * (0.7 * smoothstep(0.55, 0.95, fract(luck + t * 0.11)) * open + 0.35 * smile);
    }
    transformed = p;
  }`;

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
  roots = hairy; pattern = zone == ${Z('coat')} ? (cut < 0.2 ? 1.0 : cut < 0.34 ? 2.0 : 0.0) : 0.0;`;
/** The colours of one certain person, painted onto the points by art/cast.py, a little washed out like real cloth: the last number is how worn the denim is, in hundredths, the cloth of the coat, or on skin how light the hair is that grows there. */
const BY_NAME = /* glsl */ `ink = pow(vInk.rgb / 255.0, vec3(2.2)); if (zone != ${Z('skin')} && zone != ${Z('lip')}) ink = mix(vec3(dot(ink, vec3(0.3, 0.59, 0.11))), ink, zone == ${Z('hair')} || zone == ${Z('brow')} ? 0.8 : 0.66); denim = zone == ${Z('trousers')} ? vInk.a / 100.0 : 0.0; pattern = zone == ${Z('coat')} ? vInk.a : 0.0; if (zone == ${Z('skin')}) roots = rootsOf(int(vInk.a + 0.5));`;
/** The colour of hair in one number: its light in 32 steps, times eight, plus one of eight tints. The same list is in art/cast.py. */
const ROOTS = /* glsl */ `vec3 rootsOf(int code) {
  int tint = code % 8; float light = float(code / 8) / 31.0;
  vec3 c = tint == 0 ? vec3(1.07, 0.98, 0.86) : tint == 1 ? vec3(1.25, 0.95, 0.6) : tint == 2 ? vec3(1.45, 0.88, 0.42) : tint == 3 ? vec3(1.75, 0.78, 0.2) : tint == 4 ? vec3(2.2, 0.55, 0.15) : tint == 5 ? vec3(2.3, 0.4, 0.75) : tint == 6 ? vec3(1.9, 0.55, 1.0) : vec3(0.3, 1.25, 1.55);
  return mix(vec3(1.0), c, 0.85) * light * light * mix(0.85, 0.55, light);
}`;

export interface PersonPatch { /** Colours come with the points instead of by chance, and the pose from aLook. */ named?: boolean }

/** Skin, eyes, hair and cloth, for the crowd and for people with a name. */
export function personMaterial(key = 'person', p: PersonPatch = {}): THREE.MeshStandardMaterial {
  return patched(new THREE.MeshStandardMaterial({ roughness: 0.88 }), key, {
    vertexPars: `${ATTRIBUTES} attribute vec4 aHair; uniform float uTime; varying vec4 vHair; flat varying float vCode; flat varying vec3 vGaze; flat varying float vPart; varying float vBake; varying vec2 vWho; varying vec3 vPlace; ${p.named ? 'attribute vec4 aInk; flat varying vec4 vInk;' : ''}`,
    shape: FACE + STEP,
    ...(p.named && { turn: FACING }),
    vertex: `vPart = aPaint.y; vBake = aPaint.x / 255.0; vWho = aLook.zw; vPlace = position; vHair = aHair; vCode = aPaint.z == 2.0 && position.y > 1.5 ? aPaint.w + 0.5 : -1.0; ${p.named ? 'vInk = aInk; vWho = vec2(0.3, 0.6);' : ''}`,
    pars: /* glsl */ `flat varying float vPart; varying float vBake; varying vec2 vWho; varying vec3 vPlace; float gR = 0.9; float gFold = 0.0; vec2 gHair = vec2(0.0); vec2 gFace = vec2(0.0); vec2 gSkin;
      varying vec4 vHair; flat varying float vCode; flat varying vec3 vGaze; uniform sampler2D uFace; uniform sampler2D uFaceN; uniform sampler2D uHair; uniform float uGrain;
      ${p.named ? 'flat varying vec4 vInk;\n' + ROOTS : ''}
      vec3 pickOne(float h, vec3 a, vec3 b, vec3 c, vec3 d) { return h < 0.35 ? a : h < 0.6 ? b : h < 0.8 ? c : d; }`,
    colour: /* glsl */ `
      { int zone = int(vPart + 0.5); vec3 ink = diffuseColor.rgb, roots = vec3(0.0); float denim = 0.0, pattern = 0.0, away = length(vFogView), fine = 1.0 - smoothstep(5.0, 16.0, away);
        ${p.named ? BY_NAME : BY_CHANCE}
        gCavity = max(vBake, 0.4); gRim = zone == ${Z('hair')} ? 0.08 : zone == ${Z('skin')} ? 0.12 : 0.3;
        if (zone == ${Z('skin')} || zone == ${Z('lip')}) {
          gScatter = 1.0; gR = 0.5; { float light = dot(ink, vec3(0.3, 0.6, 0.1)); ink = mix(vec3(light), ink, 1.0 + 0.1 * smoothstep(0.3, 0.65, light)) / (1.0 + 0.5 * smoothstep(0.3, 0.65, light)) + 0.007; }
          // Blood shows in cheeks, nose, ears and knuckles; pores and freckles break up the rest.
          float warm = 0.5 * exp(-dot(vec2(abs(vPlace.x) - 0.045, vPlace.y - 1.622) * 26.0, vec2(abs(vPlace.x) - 0.045, vPlace.y - 1.622) * 26.0)) + 0.5 * exp(-pow(length(vPlace - vec3(0.0, 1.62, 0.105)) * 45.0, 2.0)) + 0.35 * smoothstep(0.072, 0.082, abs(vPlace.x)) * step(1.5, vPlace.y) + 0.3 * smoothstep(0.83, 0.79, vPlace.y) * step(0.7, vPlace.y);
          if (vCode < 0.0) ink *= mix(vec3(1.0), vec3(1.08, 0.86, 0.83), warm); ink *= 0.93 + 0.14 * texture2D(uNoise, vPlace.xy * 9.0 + vPlace.z * 5.0).r; ink *= 1.0 - 0.12 * fine * texture2D(uNoise, vPlace.xy * 41.0 + vPlace.z * 23.0).g;
          if (vCode > 0.0) {
            // The sheet of skin. Each point says how far its face has moved it from its place on the shared head (notes, in art/heads.py).
            float old = floor(vCode / 16.0) / 15.0, stubble = mod(floor(vCode), 16.0) / 15.0, close = smoothstep(-0.01, 0.02, vPlace.z), low = smoothstep(1.5, 1.535, vPlace.y); gSkin = vec2(0.5 + atan(vPlace.x, vPlace.z + 0.035) / 2.6, (1.78 - vPlace.y) / 0.28) + (vHair.x > 0.002 ? (vHair.xy * 255.0 - 128.0) / 2540.0 : vec2(0.0));
            vec4 f = mix(vec4(0.12, 0.05, 0.0, 1.0), texture2D(uFace, gSkin), low), n = texture2D(uFaceN, gSkin) * 2.0 - 1.0;
            ink *= mix(vec3(1.0), vec3(1.06, 0.74, 0.7), f.r * 0.8); ink *= 1.0 - f.g * vec3(0.44, 0.52, 0.5); ink = mix(ink, ink * vec3(0.42, 0.44, 0.48), f.b * stubble * 0.8 * close);
            gFace = (n.xy * 0.85 + n.zw * 0.8 * old) * close; gR = mix(0.52, 0.4, smoothstep(0.035, 0.0, abs(vPlace.x)) * step(1.6, vPlace.y));
            ink *= mix(vec3(0.88, 0.69, 0.68), vec3(1.0), f.a); gR = mix(0.38, gR, f.a);
            // Roots: where hair grows the skin takes its colour, in fine broken lines, so no haircut or beard starts at an edge.
            if (vHair.z > 0.0) {
              vec2 q = gSkin; float brow = smoothstep(1.66, 1.664, vPlace.y) * smoothstep(1.7, 1.694, vPlace.y) * smoothstep(0.06, 0.066, vPlace.z); if (brow > 0.5) { float s = vPlace.x < 0.0 ? -1.0 : 1.0; q = vec2(q.y * 1.4 + q.x * 0.55 * s, q.x * 0.9 * s - q.y * 0.6); }
              float grain = texture2D(uNoise, q * mix(vec2(53.0, 21.0), vec2(61.0, 5.0), brow)).r * 0.5 + texture2D(uNoise, q * mix(vec2(127.0, 43.0), vec2(137.0, 11.0), brow) + 0.37).r * 0.5, dense = clamp(vHair.z + mix(2.8, 3.8, brow) * (grain - 0.5) * vHair.z * (1.15 - vHair.z), 0.0, 1.0); ink = mix(ink, roots, dense * 0.9); gR = mix(gR, 0.7, dense); gScatter = 1.0 - 0.8 * dense; }
          }
        } else if ((zone == ${Z('hair')} || zone == ${Z('brow')} || zone == ${Z('lash')}) && vHair.w > 0.5) {
          // A ribbon with the picture of many strands. In a film each pixel draws lots whether a strand crosses it.
          vec4 h = texture2D(uHair, vHair.xy); vec2 dx = dFdx(vHair.xy) * 1024.0, dy = dFdy(vHair.xy) * 1024.0; float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)))), a = min(h.r * (1.0 + lod * 0.06), 1.0);
          if (zone == ${Z('brow')}) a *= 0.5;
          float lot = uGrain > 0.0 ? 0.12 + 0.76 * fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uGrain, vec2(0.06711056, 0.00583715)))) : 0.45; if (a < lot) discard;
          if (zone == ${Z('hair')}) { ink *= (0.5 + 0.95 * h.g) * (0.62 + 0.62 * vHair.z) * mix(0.55, 1.08, smoothstep(0.0, 0.45, vHair.y)); gHair = vec2((h.b * 2.0 - 1.0) * 0.75, 0.0); gR = 0.42; } else if (zone == ${Z('brow')}) { ink = ink * (0.6 + 0.8 * h.g) + 0.012; gR = 0.7; } else { ink = vec3(0.005); gR = 0.95; gCavity *= 0.5; gRim = 0.0; }
        } else if (zone == ${Z('hair')} || zone == ${Z('brow')}) {
          if (vHair.z > 0.1) ink *= vHair.z * 1.5;
          // Strands run from the crown down.
          float a = atan(vPlace.x, vPlace.z + 0.02); vec2 q = vec2(a * 7.0, vPlace.y * 1.3 + length(vPlace.xz) * 2.0); float strand = texture2D(uNoise, q).r, thin1 = texture2D(uNoise, q * vec2(3.1, 1.4)).g;
          ink *= 0.4 + 1.2 * mix(0.5, strand * 0.5 + thin1 * 0.5, fine); gHair = (vec2(texture2D(uNoise, q + vec2(0.012, 0.0)).r - strand, 0.0) * 5.0 + vec2(texture2D(uNoise, q * vec2(3.1, 1.4) + vec2(0.02, 0.0)).g - thin1, 0.0) * 4.0) * fine; gR = 0.5;
        } else if (zone == ${Z('eye')}) { ink = vec3(0.62, 0.59, 0.56) * (0.75 + 0.25 * smoothstep(0.0, 0.012, 0.0145 - abs(abs(vPlace.x) - 0.0315))); gR = 0.12; }
        else if (zone == ${Z('iris')}) {
          // A whole eyeball: white with fine veins, the iris with its fibres and dark edge, the pupil, and the shadow of the upper lid.
          vec3 e = vec3(abs(vPlace.x) - 0.0315, vPlace.y - 1.654, vPlace.z - 0.0722) / 0.0122; float corner = smoothstep(0.96, 1.06, abs(e.x)); vec2 q = vec2(e.x * sign(vPlace.x) - vGaze.x, e.y - vGaze.y); float far = length(q), round_ = atan(q.y, q.x);
          float fibre = texture2D(uNoise, vec2(round_ * 0.9, far * 0.35)).g, vein = smoothstep(0.62, 0.8, texture2D(uNoise, e.xy * 0.55 + vGaze.z).b);
          vec3 white = vec3(0.4, 0.375, 0.35) * mix(vec3(1.0), vec3(1.0, 0.72, 0.68), clamp(0.8 * smoothstep(0.65, 1.1, abs(e.x)) + 0.35 * vein, 0.0, 1.0));
          vec3 ring = ink * (0.7 + 1.5 * fibre) * mix(1.5, 0.75, smoothstep(0.2, 0.44, far)) * (1.0 - 0.8 * smoothstep(0.39, 0.47, far));
          white = mix(white, vec3(0.42, 0.17, 0.14), corner); ink = mix(ring, white, smoothstep(0.455, 0.5, far)); ink = mix(vec3(0.004), ink, smoothstep(0.165, 0.2, far));
          gCavity *= 0.72 * mix(0.32, 1.0, smoothstep(0.46, 0.0, e.y)) * mix(1.0, 0.45, smoothstep(0.55, 1.05, abs(e.x))); ink *= mix(0.45, 1.0, smoothstep(0.42, 0.12, e.y)); gR = 0.06;
        }
        else if (zone == ${Z('tooth')}) { ink = vec3(0.6, 0.54, 0.44) * smoothstep(0.03, 0.012, abs(vPlace.x)) * (0.12 + 0.88 * smoothstep(0.0, 0.3, vGaze.x)); gR = 0.2; }
        else if (zone == ${Z('mouth')}) { ink = vec3(0.03, 0.007, 0.007); gR = 0.6; }
        else if (zone == ${Z('tongue')}) { ink = vec3(0.3, 0.09, 0.085); gR = 0.35; }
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
      if (gFace != vec2(0.0)) normal = bumped(normal, vFogView, gSkin, gFace);
      if (gHair.x != 0.0) { vec3 along = normalize(cross(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz) + 1e-5); normal = normalize(normal + along * gHair.x); }`,
  });
}
export const COATS: readonly number[] = [0x2b2f36, 0x3d4a5c, 0x6a2f2c, 0xb9b3a6, 0x55624a, 0x7a6045, 0x1f2d4a, 0x983c35, 0xcfcac0, 0x5b6f7f, 0xb08a3c, 0x6f527a, 0x2f5a52, 0x4a4540, 0xe4ded0, 0xc4674a, 0x7fa3b0];
