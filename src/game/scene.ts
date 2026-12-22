import * as THREE from 'three';
import type { SettingsRegistry } from '../sim/core/settings.ts';

const SKY = 0x9fc4e4;

/** Renderer, camera, light and the ground plane. */
export class SceneView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 4000);
  readonly sun = new THREE.DirectionalLight(0xfff1dc, 3);
  readonly ground: THREE.Mesh;
  private canvas: HTMLCanvasElement;
  private scale = 1;

  constructor(canvas: HTMLCanvasElement, settings: SettingsRegistry) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;

    this.scene.background = new THREE.Color(SKY);
    const fog = new THREE.Fog(SKY, 200, 900);
    this.scene.fog = fog;
    this.scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x5b5a4e, 1.6));

    this.sun.position.set(60, 90, 40);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -45;
    cam.right = cam.top = 45;
    cam.near = 10;
    cam.far = 220;
    this.sun.shadow.bias = -0.0004;
    this.scene.add(this.sun, this.sun.target);

    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x6d7a62, roughness: 1 }),
    );
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);

    this.camera.position.set(0, 4, 10);
    this.camera.lookAt(0, 1, -20);

    settings.register(
      {
        id: 'graphics.scale', group: 'Graphics', label: 'Render scale', type: 'slider',
        default: 1, min: 0.5, max: 2, step: 0.05, unit: '×', hint: 'Lower this first if the game is not smooth.',
      },
      {
        id: 'graphics.drawDistance', group: 'Graphics', label: 'Draw distance', type: 'slider',
        default: 900, min: 400, max: 1600, step: 100, unit: ' m',
      },
      { id: 'graphics.shadows', group: 'Graphics', label: 'Shadows', type: 'toggle', default: true },
    );
    settings.bind('graphics.scale', (v) => { this.scale = v as number; this.resize(); });
    settings.bind('graphics.drawDistance', (v) => {
      fog.far = v as number;
      fog.near = fog.far * 0.25;
    });
    settings.bind('graphics.shadows', (v) => { this.sun.castShadow = v as boolean; });
    addEventListener('resize', () => this.resize());
  }

  resize(): void {
    const w = this.canvas.clientWidth || innerWidth;
    const h = this.canvas.clientHeight || innerHeight;
    this.renderer.setPixelRatio(this.scale);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(): void { this.renderer.render(this.scene, this.camera); }
}
