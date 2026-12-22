import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { asFloor } from './scene.ts';
import type { RigidBody, World } from '@dimforge/rapier3d-compat';

export const PAD_RADIUS = 34;

/** Flat tarmac with a painted figure eight and some light cones to knock about. */
export class TestPad {
  private cones: { body: RigidBody; home: THREE.Vector3 }[] = [];
  private mesh: THREE.InstancedMesh;
  private matrix = new THREE.Matrix4();
  private one = new THREE.Vector3(1, 1, 1);
  private p = new THREE.Vector3();
  private q = new THREE.Quaternion();

  constructor(scene: THREE.Scene, world: World, rapier: typeof RAPIER) {
    const tarmac = new THREE.Mesh(new THREE.PlaneGeometry(500, 500).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3d4045, roughness: 0.92 }));
    tarmac.position.y = 0.01;
    tarmac.receiveShadow = true;
    asFloor(tarmac, 1);
    scene.add(tarmac);

    const paint = new THREE.MeshStandardMaterial({ color: 0xd9d9d2, roughness: 0.8 });
    const faint = new THREE.MeshStandardMaterial({ color: 0x575b61, roughness: 0.9 });
    for (const x of [-PAD_RADIUS, PAD_RADIUS]) {
      for (const r of [PAD_RADIUS - 5, PAD_RADIUS + 5]) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.09, r + 0.09, 96).rotateX(-Math.PI / 2), paint);
        ring.position.set(x, 0.03, 0);
        ring.receiveShadow = true;
        asFloor(ring, 3);
        scene.add(ring);
      }
    }
    const strip = new THREE.InstancedMesh(new THREE.PlaneGeometry(500, 0.12).rotateX(-Math.PI / 2), faint, 50);
    for (let i = 0; i < 25; i++) {
      this.matrix.makeTranslation(0, 0.02, (i - 12) * 20);
      strip.setMatrixAt(i, this.matrix);
      this.matrix.makeRotationY(Math.PI / 2).setPosition((i - 12) * 20, 0.021, 0);
      strip.setMatrixAt(25 + i, this.matrix);
    }
    strip.receiveShadow = true;
    asFloor(strip, 2);
    strip.frustumCulled = false;
    scene.add(strip);

    const spots: THREE.Vector3[] = [];
    for (const x of [-PAD_RADIUS, PAD_RADIUS]) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        spots.push(new THREE.Vector3(x + Math.cos(a) * (PAD_RADIUS - 7), 0.35, Math.sin(a) * (PAD_RADIUS - 7)));
      }
    }
    this.mesh = new THREE.InstancedMesh(new THREE.ConeGeometry(0.2, 0.7, 12), new THREE.MeshStandardMaterial({ color: 0xff6a1f, roughness: 0.6 }), spots.length);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    for (const home of spots) {
      const body = world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(home.x, home.y, home.z).setLinearDamping(0.6).setAngularDamping(0.8));
      world.createCollider(rapier.ColliderDesc.cylinder(0.35, 0.18).setMass(2).setRestitution(0.3), body);
      this.cones.push({ body, home });
    }
  }

  update(): void {
    this.cones.forEach(({ body }, i) => {
      this.matrix.compose(this.p.copy(body.translation() as THREE.Vector3), this.q.copy(body.rotation() as THREE.Quaternion), this.one);
      this.mesh.setMatrixAt(i, this.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Stands every cone up again. */
  reset(): void {
    for (const { body, home } of this.cones) {
      body.setTranslation(home, true);
      body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
  }
}
