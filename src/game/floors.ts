import * as THREE from 'three';
import { MIRROR_LAYER } from './casters.ts';
import { NOT_MIRRORED } from './mirror.ts';

/** Floors come after everything that stands on them, the highest layer first. */
export const floorOrder = (layer: number): number => 100 - layer;

/**
 * Ground, tarmac and paint are all flat and almost touching, which makes them flicker at a
 * distance. So they are drawn in order, and each one marks its pixels: whoever comes first, the
 * upper layer, keeps the pixel. What is hidden behind a house or under another floor costs nothing.
 */
export function asFloor(mesh: THREE.Mesh, layer: number): void {
  mesh.renderOrder = floorOrder(layer);
  mesh.layers.set(NOT_MIRRORED);
  mesh.layers.enable(MIRROR_LAYER);
  const m = mesh.material as THREE.Material;
  m.stencilWrite = true;
  m.stencilRef = 1;
  m.stencilFunc = THREE.NotEqualStencilFunc;
  m.stencilZPass = THREE.ReplaceStencilOp;
}

/** Three index numbers at a time, last triangle first: floors are drawn from the top layer down, and what is covered is skipped. */
export function lastFirst(from: Uint16Array, count: number, to: { [n: number]: number }): void {
  for (let k = 0, q = count - 3; q >= 0; k += 3, q -= 3) { to[k] = from[q]!; to[k + 1] = from[q + 1]!; to[k + 2] = from[q + 2]!; }
}
