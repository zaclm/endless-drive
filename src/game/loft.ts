import * as THREE from 'three';
import { lerp } from '../sim/core/maths.ts';

/** z along the car, half width, bottom, top, and how much the top narrows. */
export type Section = [z: number, w: number, bottom: number, top: number, taper?: number];

/** Skins a closed shape over rounded cross-sections. */
export function loft(sections: Section[], round = 5, ring = 28): THREE.BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  const pow = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / round);
  for (const [z, w, b, t, taper = 1] of sections) {
    for (let i = 0; i < ring; i++) {
      const a = (i / ring) * Math.PI * 2;
      const v = pow(Math.sin(a));
      pos.push(pow(Math.cos(a)) * w * lerp(1, taper, (v + 1) / 2), (b + t) / 2 + (v * (t - b)) / 2, z);
    }
  }
  const n = sections.length;
  for (let s = 0; s < n - 1; s++) {
    for (let i = 0; i < ring; i++) {
      const j = (i + 1) % ring;
      const a = s * ring + i, b = s * ring + j, c = a + ring, d = b + ring;
      index.push(a, b, c, b, d, c);
    }
  }
  for (const s of [0, n - 1]) {
    const centre = pos.length / 3;
    pos.push(0, (sections[s]![2] + sections[s]![3]) / 2, sections[s]![0]);
    for (let i = 0; i < ring; i++) {
      const j = (i + 1) % ring;
      if (s === 0) index.push(centre, s * ring + j, s * ring + i); else index.push(centre, s * ring + i, s * ring + j);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
