import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Joins the meshes directly inside a group that share a material into one, so a car of
 * sixty parts is a handful of draw calls. Meshes in `keep` still move and stay as they are.
 * Returns the new meshes. The old ones are thrown away.
 */
export function joinMeshes(group: THREE.Object3D, keep: ReadonlySet<THREE.Object3D> = new Set()): THREE.Mesh[] {
  const sets = new Map<string, THREE.Mesh[]>();
  for (const o of group.children) {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.children.length || keep.has(m)) continue;
    const key = `${(m.material as THREE.Material).uuid}|${m.castShadow}`;
    const set = sets.get(key);
    if (set) set.push(m); else sets.set(key, [m]);
  }
  const made: THREE.Mesh[] = [];
  for (const parts of sets.values()) {
    if (parts.length < 2) continue;
    const material = parts[0]!.material as THREE.MeshStandardMaterial, textured = !!material.map;
    const shapes = parts.map((p) => {
      p.updateMatrix();
      const g = p.geometry.clone().applyMatrix4(p.matrix);
      // Shapes from different makers carry different extras. Only what is needed is kept.
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal'].includes(name) && !(textured && name === 'uv')) g.deleteAttribute(name);
      return g;
    });
    const mesh = new THREE.Mesh(mergeGeometries(shapes)!, material);
    mesh.castShadow = parts[0]!.castShadow;
    for (const g of shapes) g.dispose();
    for (const p of parts) { p.removeFromParent(); p.geometry.dispose(); }
    group.add(mesh);
    made.push(mesh);
  }
  return made;
}
