import * as THREE from 'three';
import { casterFor, casters, CASTER_LAYER, HEIGHT_LAYER, MIRROR_LAYER, mirrored, type CasterKind } from './casters.ts';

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

/** What the camera can see right now, in drawing coordinates. Four sides are enough: nothing is beyond the far end. */
export class ViewCone {
  readonly planes = new Float32Array(16);
  private last = { x: Infinity, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 0, fov: 0, aspect: 0, high: false };
  /** Counts up whenever the view has moved enough to look again. */
  turn = 0;
  /** Extra metres and degrees on every side, so the choice stays right for a few pictures. */
  private readonly slack = 5;
  private p = new THREE.Vector3();
  private v = new THREE.Vector3();

  /** `high` keeps everything above the picture as well, for wet roads that mirror it. */
  update(camera: THREE.PerspectiveCamera, high = false): void {
    camera.updateMatrixWorld();
    const { last: l, p } = this, q = camera.quaternion;
    p.setFromMatrixPosition(camera.matrixWorld);
    const moved = Math.hypot(p.x - l.x, p.y - l.y, p.z - l.z), turned = 1 - Math.abs(q.x * l.qx + q.y * l.qy + q.z * l.qz + q.w * l.qw);
    // 1 - cos(half angle): three degrees.
    if (moved < this.slack * 0.5 && turned < 0.00034 && Math.abs(camera.fov - l.fov) < 2 && camera.aspect === l.aspect && high === l.high) return;
    Object.assign(l, { x: p.x, y: p.y, z: p.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w, fov: camera.fov, aspect: camera.aspect, high });
    this.turn++;
    const more = (4 * Math.PI) / 180, up = Math.min(1.5, (camera.fov * Math.PI) / 360 + more), wide = Math.min(1.5, Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) + more);
    const sides = [[Math.cos(wide), 0, -Math.sin(wide)], [-Math.cos(wide), 0, -Math.sin(wide)], [0, Math.cos(up), -Math.sin(up)], [0, -Math.cos(up), -Math.sin(up)]] as const;
    sides.forEach(([x, y, z], k) => {
      const n = this.v.set(x, y, z).applyQuaternion(q);
      this.planes.set([n.x, n.y, n.z, this.slack - n.dot(p)], k * 4);
      if (high && k === 3) this.planes.set([0, 0, 0, 1], k * 4);
    });
  }
  /** Forget the last look, for example when the drawing origin moves. */
  reset(): void { this.last.x = Infinity; }
}

/** Every pool there is. Before a picture is drawn each one picks what can be seen. */
export const pools = new Set<InstancePool>();

/** How big a model is around its own origin, for one instance with scale 1. */
interface Reach { flat: number; low: number; high: number }

/** Edges of the rings, in metres. The last one takes all that is left. */
const RINGS = [20, 32, 46, 64, 88, 120, 170, 250, 400, 650, Infinity] as const;
/** Shadow length per metre of height that the rings already allow for. */
const LEAN = 1.5;
/** How far things show in the paint of the player's car. */
const PAINT_REACH = 400;
const ring = new Uint8Array(30000), next = new Uint32Array(RINGS.length);

/**
 * One model drawn many times in a single draw call. The full list is refilled whenever the
 * world around the car changes. Of that list only what the camera can see goes to the graphics
 * card, nearest first. A second, smaller list holds what is close enough to throw a shadow.
 */
export class InstancePool {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>;
  /** The same model for the shadow pass. */
  readonly caster: THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material> | null = null;
  readonly base = { x: 0, z: 0 };
  count = 0;
  /** Instances sent to the graphics card for this view. */
  shown = 0;
  /** Instances that did not fit. Must stay 0; the tests check it. */
  lost = 0;
  dirty = true;
  /** Set once everything has been on the graphics card. */
  static warm = false;
  /** Shadows are thrown up to this far from the base point, in metres. */
  shadowReach = 130;
  /**
   * Shadow zones this pool is left out of, one bit each. Small things are less than a dot in the far zone,
   * shapes for close by never stand there, and shapes for further away never stand in the near one.
   */
  noZone = 0;
  private look: THREE.InstancedBufferAttribute;
  private all: { matrix: Float32Array; colour: Float32Array; look: Float32Array };
  private casterLook: THREE.InstancedBufferAttribute | null = null;
  private capacity: number;
  private reach: Reach;
  private seen = -1;
  private room: number;

  /** `light` is a simpler shape for shadows and mirrors; `inPaint` says if the player's car shows it in its paint. */
  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number, shadow: CasterKind | null, light: THREE.BufferGeometry = geometry, inPaint = shadow !== null) {
    this.capacity = capacity;
    this.all = { matrix: new Float32Array(capacity * 16), colour: new Float32Array(capacity * 3), look: new Float32Array(capacity * 4) };
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aLook', this.look);
    // Single instances are tested against the view below, so the pool as a whole never is.
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.count = 0;
    geometry.computeBoundingBox();
    const b = geometry.boundingBox!;
    this.reach = { flat: Math.hypot(Math.max(-b.min.x, b.max.x), Math.max(-b.min.z, b.max.z)) || 0, low: Number.isFinite(b.min.y) ? b.min.y : 0, high: Number.isFinite(b.max.y) ? b.max.y : 0 };
    pools.add(this);
    this.room = shadow ? Math.min(capacity, shadow === 'building' ? capacity : 1500) : 0;
    if (!shadow) return;
    const twin = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(light.attributes)) if (name !== 'aLook') twin.setAttribute(name, a);
    twin.setIndex(light.getIndex());
    this.casterLook = new THREE.InstancedBufferAttribute(new Float32Array(this.room * 4), 4).setUsage(THREE.DynamicDrawUsage);
    twin.setAttribute('aLook', this.casterLook);
    const c = (this.caster = new THREE.InstancedMesh(twin, casterFor(shadow, material), this.room));
    c.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    c.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.room * 3), 3).setUsage(THREE.DynamicDrawUsage);
    c.frustumCulled = false;
    c.matrixAutoUpdate = false;
    c.layers.set(CASTER_LAYER);
    if (shadow === 'building') { c.layers.enable(HEIGHT_LAYER); this.shadowReach = Infinity; }
    c.count = 0;
    casters.add(c);
    if (!inPaint) return;
    // The same list once more in its real colours, on a layer that only the car's mirror looks at.
    const m = (this.double = new THREE.InstancedMesh(twin, material, this.room));
    m.instanceMatrix = c.instanceMatrix;
    m.instanceColor = c.instanceColor;
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    m.layers.set(MIRROR_LAYER);
    m.renderOrder = this.mesh.renderOrder;
    mirrored.add(m);
  }
  private double: THREE.InstancedMesh | null = null;

  begin(x: number, z: number): void {
    this.base.x = x;
    this.base.z = z;
    this.count = 0;
    this.lost = 0;
  }
  /** Adds the instances of one chunk that are between two distances from the base point. `tilt` is how far their front rises per metre, for cars on a hill. */
  add(from: Source, near: number, far: number, tilt = 0): void {
    const { data } = from, ox = from.x - this.base.x, oz = from.z - this.base.z;
    const m = this.all.matrix, c = this.all.colour, l = this.all.look;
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
    this.seen = -1;
    this.dirty = false;
    this.fillCaster();
    this.place(origin);
  }

  /** Sorts the shadow list into rings around the base point, nearest first, so each shadow zone draws only the start of it. */
  private fillCaster(): void {
    const { caster: c, all, casterLook: look, upto } = this;
    if (!c || !look) return;
    const m = c.instanceMatrix.array, to = c.instanceColor!.array, r2 = this.shadowReach ** 2, high = this.reach.high;
    upto.fill(0);
    this.tallest = 0;
    for (let k = 0; k < this.count; k++) {
      const a = k * 16, x = all.matrix[a + 12]!, z = all.matrix[a + 14]!, d2 = x * x + z * z;
      if (d2 > r2) { ring[k] = 255; continue; }
      // A tall house throws its shadow further, so it counts as standing nearer.
      const h = high * all.matrix[a + 5]!, near = Math.sqrt(d2) - h * LEAN;
      let r = 0;
      while (r < RINGS.length - 1 && near > RINGS[r]!) r++;
      ring[k] = r;
      upto[r]!++;
      if (h > this.tallest) this.tallest = h;
    }
    let n = 0;
    for (let r = 0; r < RINGS.length; r++) { next[r] = n; n += upto[r]!; upto[r] = Math.min(n, this.room); }
    n = Math.min(n, this.room);
    for (let k = 0; k < this.count; k++) {
      if (ring[k] === 255) continue;
      const q = next[ring[k]!]!++;
      if (q >= this.room) continue;
      for (let e = 0; e < 16; e++) m[q * 16 + e] = all.matrix[k * 16 + e]!;
      for (let e = 0; e < 4; e++) look.array[q * 4 + e] = all.look[k * 4 + e]!;
      for (let e = 0; e < 3; e++) to[q * 3 + e] = all.colour[k * 3 + e]!;
    }
    this.thrown = n;
    c.count = Math.max(1, n);
    if (this.double) this.double.count = Math.max(1, this.within(PAINT_REACH));
    this.hideEmpty();
    if (!n) m.fill(0, 0, 16);
    send(c.instanceMatrix, c.count * 16);
    send(look, c.count * 4);
    send(c.instanceColor!, c.count * 3);
  }
  private upto = new Uint32Array(RINGS.length);
  private tallest = 0;
  /** How many of the shadow list stand within this distance, rounded up to whole rings. */
  private within(d: number): number {
    for (let r = 0; r < RINGS.length; r++) if (d <= RINGS[r]!) return this.upto[r]!;
    return this.thrown;
  }
  /** Keeps only the casters that can throw a shadow within `reach` metres of (x, z); none if that is negative. `cot` is how long shadows are, in heights. */
  cast(x: number, z: number, reach: number, cot: number): void {
    const c = this.caster;
    if (!c) return;
    const n = reach < 0 ? 0 : this.within(Math.hypot(x - c.position.x, z - c.position.z) + reach + this.tallest * Math.max(0, cot - LEAN));
    c.count = Math.max(1, n);
    c.visible = n > 0 || !InstancePool.warm;
  }
  /** The whole list again, for the picture from above. */
  castAll(): void { if (this.caster) { this.caster.count = Math.max(1, this.thrown); this.caster.visible = this.thrown > 0 || !InstancePool.warm; } }

  private thrown = 0;
  /** Nothing to draw, no draw call. */
  hideEmpty(): void {
    this.mesh.visible = this.shown > 0 || !InstancePool.warm;
    if (this.caster) this.caster.visible = this.thrown > 0 || !InstancePool.warm;
    if (this.double) this.double.visible = this.within(PAINT_REACH) > 0 || !InstancePool.warm;
  }

  /** Sends what the camera sees to the graphics card, if the view or the list has changed. */
  show(view: ViewCone): void {
    if (this.seen === view.turn) return;
    this.seen = view.turn;
    const { all, planes = view.planes, reach } = { all: this.all, reach: this.reach, planes: view.planes };
    const m = this.mesh.instanceMatrix.array, c = this.mesh.instanceColor!.array, l = this.look.array, from = all.matrix;
    const ox = this.mesh.position.x, oz = this.mesh.position.z;
    let n = 0;
    for (let k = 0; k < this.count; k++) {
      const a = k * 16, sx = Math.max(Math.abs(from[a]!) + Math.abs(from[a + 2]!), Math.abs(from[a + 8]!) + Math.abs(from[a + 10]!)), sy = from[a + 5]!;
      const x = from[a + 12]! + ox, z = from[a + 14]! + oz, half = ((reach.high - reach.low) / 2) * sy, y = from[a + 13]! + reach.low * sy + half, flat = reach.flat * sx;
      let out = false;
      for (let p = 0; p < 16; p += 4) {
        const nx = planes[p]!, ny = planes[p + 1]!, nz = planes[p + 2]!;
        // A standing cylinder against the plane: how far its nearest point reaches over.
        if (nx * x + ny * y + nz * z + planes[p + 3]! + Math.abs(ny) * half + Math.sqrt(1 - ny * ny) * flat < 0) { out = true; break; }
      }
      if (out) continue;
      const b = n * 16;
      m[b] = from[a]!; m[b + 2] = from[a + 2]!; m[b + 5] = sy; m[b + 8] = from[a + 8]!; m[b + 9] = from[a + 9]!; m[b + 10] = from[a + 10]!; m[b + 12] = from[a + 12]!; m[b + 13] = from[a + 13]!; m[b + 14] = from[a + 14]!; m[b + 15] = 1;
      c[n * 3] = all.colour[k * 3]!; c[n * 3 + 1] = all.colour[k * 3 + 1]!; c[n * 3 + 2] = all.colour[k * 3 + 2]!;
      const e = n * 4, g = k * 4;
      l[e] = all.look[g]!; l[e + 1] = all.look[g + 1]!; l[e + 2] = all.look[g + 2]!; l[e + 3] = all.look[g + 3]!;
      n++;
    }
    this.shown = n;
    // During the first picture an empty pool draws one invisible instance, so its buffers and shader
    // reach the graphics card at the start of the game and not in the middle of a drive.
    if (!n) m.fill(0, 0, 16);
    this.mesh.count = Math.max(1, n);
    this.hideEmpty();
    if (!this.mesh.visible) return;
    send(this.mesh.instanceMatrix, this.mesh.count * 16);
    send(this.mesh.instanceColor!, this.mesh.count * 3);
    send(this.look, this.mesh.count * 4);
  }

  /** Follows a moved drawing origin without touching the instances. */
  place(origin: { x: number; z: number }): void {
    for (const m of [this.mesh, this.caster, this.double]) {
      if (!m) continue;
      m.position.set(this.base.x - origin.x, 0, this.base.z - origin.z);
      m.updateMatrix();
      m.matrixWorldNeedsUpdate = true;
    }
  }
}

function send(a: THREE.BufferAttribute, n: number): void {
  a.clearUpdateRanges();
  a.addUpdateRange(0, n);
  a.needsUpdate = true;
}
