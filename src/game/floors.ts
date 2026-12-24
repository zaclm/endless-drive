import * as THREE from 'three';
import { MIRROR_LAYER } from './casters.ts';
import { NOT_MIRRORED } from './mirror.ts';

/** Every floor there is, so the car's mirror can leave out the far ones. */
export const floors = new Set<THREE.Mesh>();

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
  floors.add(mesh);
  // A new piece goes to the graphics card with the next picture, in view or not, and not at some later moment of the drive.
  mesh.frustumCulled = false;
  mesh.onAfterRender = () => { mesh.frustumCulled = true; mesh.onAfterRender = () => {}; };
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

/** Fits the bounds of a floor around the corners it really has, so pieces behind the camera are skipped. */
export function fit(g: THREE.BufferGeometry, pos: Float32Array, corners: number): void {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < corners * 3; i += 3) {
    const x = pos[i]!, y = pos[i + 1]!, z = pos[i + 2]!;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  const s = g.boundingSphere!;
  if (corners) { s.center.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); s.radius = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 0.5; } else s.radius = 0;
}
