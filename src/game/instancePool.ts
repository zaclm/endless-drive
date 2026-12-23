import * as THREE from 'three';

/** Numbers kept per instance: position, scale and turn as a 2x2 floor matrix, height scale, colour, look. */
export const STRIDE = 15;

/** Collects instances for one chunk, relative to the chunk's own origin. */
export class InstanceList {
  data: number[] = [];
  private c = new THREE.Color();
  add(x: number, y: number, z: number, yaw: number, w: number, h: number, d: number, colour: number, look: readonly [number, number, number, number]): void {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    this.c.set(colour);
    this.data.push(x, y, z, c * w, -s * w, s * d, c * d, h, this.c.r, this.c.g, this.c.b, ...look);
  }
  pack(): Float32Array { return new Float32Array(this.data); }
}

export interface Source { data: Float32Array; x: number; z: number }

/**
 * One model drawn many times in a single draw call. The list is refilled whenever the
 * world around the car changes; the buffers themselves are made once and kept.
 */
export class InstancePool {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>;
  readonly base = { x: 0, z: 0 };
  count = 0;
  /** Instances that did not fit. Must stay 0; the tests check it. */
  lost = 0;
  dirty = true;
  private look: THREE.InstancedBufferAttribute;
  private capacity: number;

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number, shadow: boolean) {
    this.capacity = capacity;
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aLook', this.look);
    // Instances surround the camera, so testing the whole pool against the view is pointless.
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = true;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.count = 0;
  }

  begin(x: number, z: number): void {
    this.base.x = x;
    this.base.z = z;
    this.count = 0;
    this.lost = 0;
  }
  /** Adds the instances of one chunk that are between two distances from the base point. */
  /** `tilt` is how far their front rises per metre, for cars on a hill. */
  add(from: Source, near: number, far: number, tilt = 0): void {
    const { data } = from, ox = from.x - this.base.x, oz = from.z - this.base.z;
    const m = this.mesh.instanceMatrix.array, c = this.mesh.instanceColor!.array, l = this.look.array;
    const n2 = near * near, f2 = far * far;
    for (let i = 0; i < data.length; i += STRIDE) {
      const x = data[i]! + ox, z = data[i + 2]! + oz, d = x * x + z * z;
      if (d < n2 || d >= f2) continue;
      if (this.count >= this.capacity) { this.lost++; continue; }
      const k = this.count++, a = k * 16, b = k * 3, e = k * 4;
      m[a] = data[i + 3]!; m[a + 1] = 0; m[a + 2] = data[i + 4]!; m[a + 3] = 0;
      m[a + 4] = 0; m[a + 5] = data[i + 7]!; m[a + 6] = 0; m[a + 7] = 0;
      m[a + 8] = data[i + 5]!; m[a + 9] = tilt; m[a + 10] = data[i + 6]!; m[a + 11] = 0;
      m[a + 12] = x; m[a + 13] = data[i + 1]!; m[a + 14] = z; m[a + 15] = 1;
      c[b] = data[i + 8]!; c[b + 1] = data[i + 9]!; c[b + 2] = data[i + 10]!;
      l[e] = data[i + 11]!; l[e + 1] = data[i + 12]!; l[e + 2] = data[i + 13]!; l[e + 3] = data[i + 14]!;
    }
  }
  end(origin: { x: number; z: number }): void {
    // An empty pool draws one invisible instance, so its buffers reach the graphics card at
    // the start of the game and not in the middle of a drive.
    if (!this.count) this.mesh.instanceMatrix.array.fill(0, 0, 16);
    this.mesh.count = Math.max(1, this.count);
    for (const [attr, size] of [[this.mesh.instanceMatrix, 16], [this.mesh.instanceColor!, 3], [this.look, 4]] as const) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, this.mesh.count * size);
      attr.needsUpdate = true;
    }
    this.dirty = false;
    this.place(origin);
  }
  /** Follows a moved drawing origin without touching the instances. */
  place(origin: { x: number; z: number }): void {
    this.mesh.position.set(this.base.x - origin.x, 0, this.base.z - origin.z);
    this.mesh.updateMatrix();
  }
}
