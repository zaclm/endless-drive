import * as THREE from 'three';
import { gpuKind, gpuName, type GpuKind } from '../sim/core/gpu.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import { airUniforms, installHaze, patched } from './air.ts';
import type { LampMap } from './lampMap.ts';
import { Mirror, NOT_MIRRORED } from './mirror.ts';
import { Post } from './post.ts';
import { SkyDome } from './skyDome.ts';
import { grainTexture } from './textures.ts';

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
  mesh.layers.set(NOT_MIRRORED);
  (mesh.material as THREE.Material).depthWrite = false;
}

/** Renderer, camera, light and the ground plane. */
export class SceneView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.15, 4000);
  readonly sun = new THREE.DirectionalLight(0xfff1dc, 3);
  readonly ambient = new THREE.HemisphereLight(0xffffff, 0xffffff, 1.35);
  readonly fog = new THREE.Fog(0xffffff, 1e5, 900);
  readonly ground: THREE.Mesh;
  readonly sky: SkyDome;
  readonly post = new Post();
  readonly mirror = new Mirror();
  lamps: LampMap | null = null;
  /** How wet the road is, 0 when reflections are switched off. */
  wet = 0;
  readonly canvas: HTMLCanvasElement;
  /** The graphics card the browser gave us. */
  readonly gpu: { name: string; kind: GpuKind };
  private scale = 1;
  private auto = 1;
  private zoom = 1;
  private reach = 900;

  /** The view opens up in the country: 0 in a city, 1 in the open. `height` is that of the ground at the car. */
  openUp(open: number, height: number): void {
    this.fog.far = this.reach * (1 + 0.9 * open);
    airUniforms.uTown.value = 1 - open;
    airUniforms.uBase.value = this.mirror.level = height;
  }

  /** Extra factor on the resolution from the automatic setting. */
  set autoScale(v: number) { if (v !== this.auto) { this.auto = v; this.resize(); } }
  get autoScale(): number { return this.auto; }
  /** Draws larger than the screen for a saved picture. The largest size graphics cards take is the limit. */
  zoomOutput(v: number): void {
    const most = Math.min(this.renderer.capabilities.maxTextureSize, 8192) / Math.max(this.canvas.clientWidth, this.canvas.clientHeight, 1);
    this.zoom = v === 1 ? 1 : Math.max(1, Math.min(v, most / this.scale));
    this.resize();
  }

  constructor(canvas: HTMLCanvasElement, settings: SettingsRegistry) {
    this.canvas = canvas;
    installHaze();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    const gl = this.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info'), raw = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    this.gpu = { name: gpuName(raw), kind: gpuKind(raw) };
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    // A picture takes several passes; count them together.
    this.renderer.info.autoReset = false;
    this.camera.layers.enable(NOT_MIRRORED);

    this.scene.fog = this.fog;
    this.sky = new SkyDome(this.renderer);
    this.scene.add(this.sky.mesh, this.ambient);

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
      patched(new THREE.MeshStandardMaterial({ color: 0x7f8c70, roughness: 1, map: groundTexture(this.renderer.capabilities.getMaxAnisotropy()) }), 'plane', {}, true),
    );
    this.ground.receiveShadow = true;
    asFloor(this.ground, 0);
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
      { id: 'graphics.antialias', group: 'Graphics', label: 'Smooth edges', type: 'choice', default: '4', options: [{ value: '0', label: 'Off' }, { value: '2', label: 'Some' }, { value: '4', label: 'Best' }] },
      { id: 'graphics.shadows', group: 'Graphics', label: 'Shadows', type: 'toggle', default: true },
      { id: 'graphics.shadowSize', group: 'Graphics', label: 'Shadow sharpness', type: 'choice', default: '2048', options: [
        { value: '1024', label: 'Soft and fast' }, { value: '2048', label: 'Normal' }, { value: '4096', label: 'Sharp' }] },
      { id: 'graphics.bloom', group: 'Graphics', label: 'Glow around lights', type: 'toggle', default: true },
      { id: 'graphics.bloomStrength', group: 'Graphics', label: 'Glow strength', type: 'slider', default: 1, min: 0, max: 2, step: 0.1, unit: '×' },
    );
    settings.bind('graphics.antialias', (v) => { this.post.samples = Number(v); });
    settings.bind('graphics.bloom', (v) => { this.post.bloom = v as boolean; });
    settings.bind('graphics.bloomStrength', (v) => { this.post.strength = v as number; });
    settings.bind('graphics.scale', (v) => { this.scale = v as number; this.resize(); });
    settings.bind('graphics.drawDistance', (v) => { this.reach = v as number; });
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
    this.renderer.setPixelRatio(this.scale * (this.zoom > 1 ? this.zoom : this.auto));
    this.renderer.setSize(w, h, false);
    const size = this.renderer.getDrawingBufferSize(this.size);
    this.post.setSize(size.x, size.y);
    this.mirror.setSize(size.x, size.y);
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

  readonly size = new THREE.Vector2();
  render(now = 0): void {
    const { renderer: r, camera } = this;
    r.info.reset();
    camera.getWorldDirection(this.look).setY(0).normalize();
    this.lamps?.render(r, camera.position.x, camera.position.z, this.look);
    const wet = this.wet > 0.01;
    airUniforms.uMirrorOn.value = wet ? 1 : 0;
    if (wet) this.mirror.render(r, this.scene, camera);
    r.setRenderTarget(this.post.target);
    r.render(this.scene, camera);
    this.post.finish(r, now);
  }
}

function groundTexture(anisotropy: number): THREE.Texture {
  const t = grainTexture(256, 178, 64, 60, anisotropy);
  t.repeat.set(GROUND_TILES, GROUND_TILES);
  return t;
}
