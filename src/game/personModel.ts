/** A simple person whose legs and arms are swung by the graphics card, so hundreds can walk at once. */
import * as THREE from 'three';
import { patched } from './air.ts';

/** What colour a part takes: its own, the coat, the trousers, the skin or the hair. */
const OWN = 0, COAT = 1, TROUSERS = 2, SKIN = 3, HAIR = 4;
/** Limbs: 1 legs, 2 arms, the sign is the side. */
interface Limb { side: number; pivot: number; knee: number }
const BODY: Limb = { side: 0, pivot: 0, knee: 0 };

export function personGeometry(kind: 'a' | 'b', near: boolean): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], paint: number[] = [], limb: number[] = [], index: number[] = [], c = new THREE.Color();
  const add = (g: THREE.BufferGeometry, zone: number, l: Limb = BODY, colour = 0xffffff): void => {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), first = pos.length / 3, idx = g.getIndex()!;
    c.set(colour);
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      paint.push(c.r, c.g, c.b, zone);
      limb.push(l.pivot, l.knee, l.side);
    }
    for (let i = 0; i < idx.count; i++) index.push(first + idx.getX(i));
  };
  const ring = near ? 8 : 5;
  /** A rounded tube from y0 up to y1. From afar an open pipe does. */
  const tube = (r: number, y0: number, y1: number, x: number, z = 0, flat = 1) => (near ? new THREE.CapsuleGeometry(r, Math.max(0.01, y1 - y0 - 2 * r), 2, ring) : new THREE.CylinderGeometry(r, r, y1 - y0, ring, 1, true)).scale(1, 1, flat).translate(x, (y0 + y1) / 2, z);
  const ball = (r: number, x: number, y: number, z: number, sy = 1) => new THREE.SphereGeometry(r, near ? 10 : 6, near ? 7 : 4).scale(1, sy, 1).translate(x, y, z);

  // Trunk, head and hair.
  add(new THREE.CylinderGeometry(kind === 'a' ? 0.205 : 0.175, 0.15, 0.48, ring + 3).scale(1, 1, 0.62).translate(0, 1.19, 0), COAT);
  add(ball(kind === 'a' ? 0.205 : 0.175, 0, 1.42, 0, 0.42).scale(1, 1, 0.62), COAT);
  add(tube(0.15, 0.8, 1.06, 0, 0, 0.72), TROUSERS);
  if (near) add(tube(0.05, 1.42, 1.58, 0), SKIN);
  add(ball(0.105, 0, 1.625, 0.012, 1.18), SKIN);
  add(ball(0.116, 0, 1.665, -0.018, 0.98), HAIR);
  if (kind === 'b') {
    add(tube(0.085, 1.36, 1.68, 0, -0.06, 0.6), HAIR);
    // A long coat.
    add(new THREE.CylinderGeometry(0.15, 0.235, 0.46, ring + 3, 1, true).scale(1, 1, 0.75).translate(0, 0.83, 0), COAT);
  }
  for (const s of [1, -1]) {
    const leg: Limb = { side: s, pivot: 0.92, knee: 0.5 }, arm: Limb = { side: s * 2, pivot: 1.41, knee: 1.12 }, x = s * 0.09, ax = s * (kind === 'a' ? 0.235 : 0.205);
    add(tube(0.078, 0.44, 0.98, x), TROUSERS, leg);
    add(tube(0.062, 0.06, 0.55, x), TROUSERS, leg);
    add(new THREE.BoxGeometry(0.095, 0.08, 0.27).translate(x, 0.04, 0.045), OWN, leg, 0x1c1a19);
    add(tube(0.052, 1.08, 1.46, ax), COAT, arm);
    add(tube(0.045, 0.86, 1.16, ax), COAT, arm);
    if (near) add(ball(0.045, ax, 0.84, 0.01, 1.3), SKIN, arm);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPaint', new THREE.Float32BufferAttribute(paint, 4));
  g.setAttribute('aLimb', new THREE.Float32BufferAttribute(limb, 3));
  g.setIndex(index);
  return g;
}

const ATTRIBUTES = 'attribute vec4 aPaint; attribute vec3 aLimb; attribute vec4 aLook;';
/**
 * aLook: x is the step (a full circle is two steps), y how big the steps are, z and w choose
 * the colours. A foot swings forward with a bent knee and is planted with a straight one.
 */
const STRIDE = /* glsl */ `
  { float swing = sin(aLook.x), big = aLook.y, side = sign(aLimb.z);
    if (side != 0.0) {
      bool arm = abs(aLimb.z) > 1.5;
      float turn = (arm ? -0.5 : 0.52) * side * swing * big;
      float bend = arm ? 0.25 + 0.35 * big : -max(0.0, side * cos(aLook.x)) * 0.95 * big - 0.03;
      if (transformed.y < aLimb.y) {
        vec2 q = transformed.yz - vec2(aLimb.y, 0.0); float c = cos(bend), s = sin(bend);
        transformed.yz = vec2(q.x * c + q.y * s, -q.x * s + q.y * c) + vec2(aLimb.y, 0.0);
      }
      vec2 q = transformed.yz - vec2(aLimb.x, 0.0); float c = cos(turn), s = sin(turn);
      transformed.yz = vec2(q.x * c + q.y * s, -q.x * s + q.y * c) + vec2(aLimb.x, 0.0);
    }
    transformed.y -= 0.045 * abs(swing) * big; }`;

export function personMaterial(): THREE.MeshStandardMaterial {
  return patched(new THREE.MeshStandardMaterial({ roughness: 0.88 }), 'person', {
    vertexPars: `${ATTRIBUTES} varying vec4 vPart; varying vec2 vWho;`,
    shape: STRIDE,
    vertex: 'vPart = aPaint; vWho = aLook.zw;',
    pars: `varying vec4 vPart; varying vec2 vWho;
      vec3 pickOne(float h, vec3 a, vec3 b, vec3 c, vec3 d) { return h < 0.35 ? a : h < 0.6 ? b : h < 0.8 ? c : d; }`,
    colour: `{ float zone = floor(vPart.a + 0.5);
      if (zone < 0.5) diffuseColor.rgb = vPart.rgb;
      else if (zone > 3.5) diffuseColor.rgb = pickOne(vWho.y, vec3(0.012, 0.01, 0.009), vec3(0.055, 0.028, 0.014), vec3(0.3, 0.19, 0.08), vec3(0.32, 0.31, 0.3));
      else if (zone > 2.5) diffuseColor.rgb = mix(vec3(0.6, 0.36, 0.25), vec3(0.1, 0.05, 0.032), pow(fract(vWho.y * 7.3), 1.5));
      else if (zone > 1.5) diffuseColor.rgb = pickOne(vWho.x, vec3(0.02, 0.032, 0.07), vec3(0.018, 0.018, 0.02), vec3(0.24, 0.18, 0.11), vec3(0.09, 0.09, 0.1)); }`,
  });
}
/** The same steps for the shadow. */
export function personShadow(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${ATTRIBUTES}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${STRIDE}`);
  };
  return m;
}
export const COATS: readonly number[] = [0x2b2f36, 0x3d4a5c, 0x7a2f2c, 0xc9c3b6, 0x55624a, 0x8a6a45, 0x1f2d4a, 0xb8443a, 0xe0dcd2, 0x6b7f8f, 0xd2a23c, 0x7f5a7a, 0x2f5a52, 0x4a4540];
