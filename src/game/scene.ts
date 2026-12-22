import * as THREE from 'three';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import { grainTexture } from './roadWorld.ts';

const SKY = 0x9fc4e4;
const GROUND = 6000;
const GROUND_TILES = 250;

/**
 * Ground, tarmac and paint are all flat and almost touching, which makes them flicker at a
 * distance. Drawing them first, in order, without depth avoids that: higher layers win.
 */
export function asFloor(mesh: THREE.Mesh, layer: number): void {
  mesh.renderOrder = -100 + layer;
  (mesh.material as THREE.Material).depthWrite = false;
}

/** Renderer, camera, light and the ground plane. */
export class SceneView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.15, 4000);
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
      new THREE.PlaneGeometry(GROUND, GROUND).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x7f8c70, roughness: 1, map: groundTexture(this.renderer.capabilities.getMaxAnisotropy()) }),
    );
    this.ground.receiveShadow = true;
    asFloor(this.ground, 0);
    this.scene.add(this.ground);

    this.scene.environment = skyReflections(this.renderer);
    this.scene.environmentIntensity = 0.55;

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

  /** Keeps the shadow area around the car. Moves in whole shadow pixels so edges do not crawl. */
  follow(p: THREE.Vector3, origin: { x: number; z: number }): void {
    const snap = 90 / 2048;
    const x = Math.round(p.x / snap) * snap;
    const z = Math.round(p.z / snap) * snap;
    this.sun.target.position.set(x, 0, z);
    this.sun.position.set(x + 60, 90, z + 40);
    this.ground.position.set(x, 0, z);
    // The plane travels with the car, so its texture slides the other way to look fixed to the world.
    const tile = GROUND / GROUND_TILES;
    const map = (this.ground.material as THREE.MeshStandardMaterial).map!;
    map.offset.set(((origin.x + x) / tile) % 1, (-(origin.z + z) / tile) % 1);
  }

  render(): void { this.renderer.render(this.scene, this.camera); }
}

function groundTexture(anisotropy: number): THREE.Texture {
  const t = grainTexture(256, 178, 64, 60, anisotropy);
  t.repeat.set(GROUND_TILES, GROUND_TILES);
  return t;
}

/** A tiny painted sky used only for reflections on paint and glass. */
function skyReflections(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const dome = new THREE.SphereGeometry(50, 32, 16);
  const colours: number[] = [];
  const y = dome.getAttribute('position');
  const top = new THREE.Color(0x4f86c6), horizon = new THREE.Color(0xeaf2f8), floor = new THREE.Color(0x3a3c3e), c = new THREE.Color();
  for (let i = 0; i < y.count; i++) {
    const h = y.getY(i) / 50;
    c.copy(horizon).lerp(h > 0 ? top : floor, Math.min(1, Math.abs(h) * (h > 0 ? 1.6 : 8)));
    colours.push(c.r, c.g, c.b);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  scene.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const map = pmrem.fromScene(scene, 0.02).texture;
  pmrem.dispose();
  return map;
}
