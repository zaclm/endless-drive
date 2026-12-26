/** Everything that throws a shadow, drawn with the simplest materials there are. */
import * as THREE from 'three';

/** Shadow casters are on a layer of their own; buildings are also seen from above for the sky map. */
export const CASTER_LAYER = 2, HEIGHT_LAYER = 3;
/** What the player's car mirrors: light versions of the things around it. */
export const MIRROR_LAYER = 4;
/** What can be made out in water: houses, trees, boats, hills, quay walls and the sky. Benches, cars and window frames are lost in the ripples. */
export const WATERSIDE = 5;
export type CasterKind = 'solid' | 'building' | 'leaf' | 'person';

/** All casters live in here. The shadow pass draws this scene and nothing else. */
export const casters = new THREE.Scene();
/** What only the paint of the player's car sees. The scene takes these in. */
export const mirrored = new THREE.Group();
casters.matrixAutoUpdate = false;

const PLACE = /* glsl */ `
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * p;`;
const make = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform> = {}) =>
  // Steep surfaces are pushed away from the light a little, against stripes of false shadow.
  new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, side: THREE.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.6, polygonOffsetUnits: 3, toneMapped: false });

export const solidCaster = make(`void main() { vec4 p = vec4(position, 1.0); ${PLACE} }`, 'void main() { gl_FragColor = vec4(1.0); }');
const leaves = new Map<THREE.Texture, THREE.ShaderMaterial>();
let person: THREE.ShaderMaterial | null = null;
/** The walking people move their legs in the shader, so their shadow needs the same movement. */
export function setPersonStride(pars: string, stride: string): void {
  person = make(`${pars} void main() { vec3 transformed = position; ${stride} vec4 p = vec4(transformed, 1.0); ${PLACE} }`, 'void main() { gl_FragColor = vec4(1.0); }');
}

export function casterFor(kind: CasterKind, material: THREE.Material): THREE.Material {
  if (kind === 'person') return person ?? solidCaster;
  const map = kind === 'leaf' ? (material as THREE.MeshStandardMaterial).map : null;
  if (!map) return solidCaster;
  let m = leaves.get(map);
  if (!m) leaves.set(map, (m = make(`varying vec2 vUv; void main() { vUv = uv; vec4 p = vec4(position, 1.0); ${PLACE} }`, 'varying vec2 vUv; uniform sampler2D tMap; void main() { if (texture2D(tMap, vUv).a < 0.4) discard; gl_FragColor = vec4(1.0); }', { tMap: { value: map } })));
  return m;
}

/** A shadow for a mesh that moves on its own, such as a part of the player's car. It follows the mesh by itself. */
export class Follower {
  readonly mesh: THREE.Mesh;
  private of: THREE.Object3D;
  constructor(of: THREE.Mesh) {
    this.of = of;
    this.mesh = new THREE.Mesh(of.geometry, solidCaster);
    this.mesh.layers.set(CASTER_LAYER);
    this.mesh.matrixAutoUpdate = false;
    this.mesh.matrixWorldAutoUpdate = false;
    this.mesh.frustumCulled = false;
    casters.add(this.mesh);
  }
  follow(shown: boolean): void {
    this.mesh.visible = shown;
    if (shown) this.mesh.matrixWorld.copy(this.of.matrixWorld);
  }
  remove(): void { this.mesh.removeFromParent(); }
}
