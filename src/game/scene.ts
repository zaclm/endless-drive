import * as THREE from 'three';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import { installHaze } from './cityMaterials.ts';
import { grainTexture } from './textures.ts';

const SKY = 0x9fc4e4;
const GROUND = 6000;
const GROUND_TILES = 250;
/** Half the width of the area with shadows, in metres. */
const SHADOW = 95;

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
    installHaze();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;

    this.scene.background = new THREE.Color(SKY);
    const fog = new THREE.Fog(SKY, 1e5, 900);
    this.scene.fog = fog;
    this.scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x5b5a4e, 1.6));

    this.sun.castShadow = true;
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -SHADOW;
    cam.right = cam.top = SHADOW;
    cam.near = 10;
    cam.far = 640;
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.06;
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
      { id: 'graphics.shadowSize', group: 'Graphics', label: 'Shadow sharpness', type: 'choice', default: '2048', options: [
        { value: '1024', label: 'Soft and fast' }, { value: '2048', label: 'Normal' }, { value: '4096', label: 'Sharp' }] },
    );
    settings.bind('graphics.scale', (v) => { this.scale = v as number; this.resize(); });
    settings.bind('graphics.drawDistance', (v) => { fog.far = v as number; });
    settings.bind('graphics.shadows', (v) => { this.sun.castShadow = v as boolean; });
    settings.bind('graphics.shadowSize', (v) => {
      const { shadow } = this.sun;
      shadow.mapSize.setScalar(Number(v));
      shadow.map?.dispose();
      shadow.map = null;
    });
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

  /** Direction towards the sun. */
  readonly sunward = new THREE.Vector3(0.5, 0.78, 0.36).normalize();
  private side = new THREE.Vector3();
  private rise = new THREE.Vector3();
  private look = new THREE.Vector3();

  /**
   * Keeps the shadow area on the street ahead. It moves in whole shadow pixels, measured
   * the way the sun sees them, so shadow edges do not crawl.
   */
  follow(p: THREE.Vector3, origin: { x: number; z: number }): void {
    const { side, rise, look, sunward: s } = this;
    this.camera.getWorldDirection(look).setY(0).normalize();
    side.set(0, 1, 0).cross(s).normalize();
    rise.copy(s).cross(side);
    look.multiplyScalar(SHADOW * 0.55).add(p);
    const px = (SHADOW * 2) / this.sun.shadow.mapSize.x;
    const a = Math.round(look.dot(side) / px) * px, b = Math.round(look.dot(rise) / px) * px, c = look.dot(s);
    this.sun.target.position.set(0, 0, 0).addScaledVector(side, a).addScaledVector(rise, b).addScaledVector(s, c);
    this.sun.position.copy(this.sun.target.position).addScaledVector(s, 420);
    const { x, z } = p;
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
