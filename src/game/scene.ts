import * as THREE from 'three';
import { gpuKind, gpuName, type GpuKind } from '../sim/core/gpu.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import { airUniforms, installHaze, patched } from './air.ts';
import { CarMirror } from './carMirror.ts';
import { MIRROR_LAYER, mirrored } from './casters.ts';
import { CityMap } from './cityMap.ts';
import { asFloor } from './floors.ts';
import { GpuClock } from './gpuClock.ts';
import { pools, ViewCone } from './instancePool.ts';
import type { LampMap } from './lampMap.ts';
import { Mirror, NOT_MIRRORED } from './mirror.ts';
import { Post } from './post.ts';
import { SkyDome } from './skyDome.ts';
import { SunShadow } from './sunShadow.ts';
import { grainTexture } from './textures.ts';

const GROUND = 6000;
const GROUND_TILES = 250;
/** Pixels across one shadow zone for each choice in the menu. There are three zones. */
const ZONE_PIXELS: Record<string, number> = { 1024: 1024, 2048: 1536, 4096: 2048 };

/** Renderer, camera, light and the ground plane. */
export class SceneView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.12, 4000);
  readonly sun = new THREE.DirectionalLight(0xfff1dc, 3);
  readonly ambient = new THREE.HemisphereLight(0xffffff, 0xffffff, 1.35);
  readonly fog = new THREE.Fog(0xffffff, 1e5, 900);
  readonly ground: THREE.Mesh;
  readonly sky: SkyDome;
  readonly post = new Post();
  readonly mirror = new Mirror();
  readonly shadow = new SunShadow();
  readonly city = new CityMap();
  readonly carMirror = new CarMirror();

  readonly gpuTime: GpuClock;
  lamps: LampMap | null = null;
  /** How wet the road is, 0 when reflections are switched off. */
  wet = 0;
  readonly canvas: HTMLCanvasElement;
  /** The graphics card the browser gave us. */
  readonly gpu: { name: string; kind: GpuKind };
  /** The player's car in the world, for what must stay sharp while everything else rushes by. */
  readonly carMatrix = new THREE.Matrix4();
  /** Called when the graphics card gives up, and again when it is back. */
  onLost: ((lost: boolean) => void)[] = [];
  private cone = new ViewCone();
  private scale = 1;
  private auto = 1;
  private zoom = 1;
  private reach = 900;
  private inverse = new THREE.Matrix4();

  /** The view opens up in the country: 0 in a city, 1 in the open. `height` is that of the ground at the car. */
  openUp(open: number, height: number): void {
    this.fog.far = this.reach * (1 + 0.9 * open);
    airUniforms.uTown.value = 1 - open;
    airUniforms.uBase.value = this.mirror.level = height;
    // Only a safety net under the city. At road level it would show in the sliver where a tyre is pressed into the tarmac,
    // and in the country it would lie on top of valleys and the sea.
    this.ground.position.y = open > 0 ? -7 : -0.5;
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
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, stencil: false, alpha: false, powerPreference: 'high-performance' });
    const gl = this.renderer.getContext() as WebGL2RenderingContext, info = gl.getExtension('WEBGL_debug_renderer_info'), raw = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    this.gpu = { name: gpuName(raw), kind: gpuKind(raw) };
    this.gpuTime = new GpuClock(gl);
    // Colours, shadows and brightness are our own work; see post.ts and sunShadow.ts.
    this.renderer.toneMapping = THREE.NoToneMapping;
    // A picture takes several passes; count them together.
    this.renderer.info.autoReset = false;
    this.camera.layers.enable(NOT_MIRRORED);
    canvas.addEventListener('webglcontextlost', () => this.onLost.forEach((f) => f(true)));
    canvas.addEventListener('webglcontextrestored', () => { this.refresh(); this.onLost.forEach((f) => f(false)); });

    this.scene.fog = this.fog;
    this.sky = new SkyDome(this.renderer);
    this.scene.add(this.sky.mesh, this.ambient, this.sun, this.sun.target, mirrored);
    // Lights only shine on layers they are on themselves.
    for (const light of [this.sun, this.ambient]) light.layers.enable(MIRROR_LAYER);

    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(GROUND, GROUND).rotateX(-Math.PI / 2),
      patched(new THREE.MeshStandardMaterial({ color: 0x7f8c70, roughness: 1, map: groundTexture(this.renderer.capabilities.getMaxAnisotropy()) }), 'plane', {}, true),
    );
    asFloor(this.ground, 0);
    this.scene.add(this.ground);

    this.camera.position.set(0, 4, 10);
    this.camera.lookAt(0, 1, -20);

    const group = 'Graphics';
    settings.register(
      { id: 'graphics.scale', group, label: 'Render scale', type: 'slider', default: 1, min: 0.5, max: 2, step: 0.05, unit: '×', hint: 'Lower this first if the game is not smooth.' },
      { id: 'graphics.drawDistance', group, label: 'Draw distance', type: 'slider', default: 900, min: 400, max: 1600, step: 100, unit: ' m' },
      { id: 'graphics.antialias', group, label: 'Smooth edges', type: 'choice', default: '4', options: [{ value: '0', label: 'Off' }, { value: '1', label: 'Fast' }, { value: '2', label: 'Good' }, { value: '4', label: 'Best' }] },
      { id: 'graphics.surface', group, label: 'Surface detail', type: 'choice', default: '2', options: [{ value: '0', label: 'Plain' }, { value: '1', label: 'Normal' }, { value: '2', label: 'Full' }], hint: 'Bumps, rooms behind windows and reflections of the city.' },
      { id: 'graphics.shadows', group, label: 'Shadows', type: 'toggle', default: true },
      { id: 'graphics.shadowSize', group, label: 'Shadow sharpness', type: 'choice', default: '2048', options: [{ value: '1024', label: 'Soft and fast' }, { value: '2048', label: 'Normal' }, { value: '4096', label: 'Sharp' }] },
      { id: 'graphics.contact', group, label: 'Contact shadows', type: 'choice', default: '2', options: [{ value: '0', label: 'Off' }, { value: '1', label: 'Fast' }, { value: '2', label: 'Best' }], hint: 'The soft dark where things touch.' },
      { id: 'graphics.bloom', group, label: 'Glow around lights', type: 'toggle', default: true },
      { id: 'graphics.bloomStrength', group, label: 'Glow strength', type: 'slider', default: 1, min: 0, max: 2, step: 0.1, unit: '×' },
      { id: 'graphics.motion', group, label: 'Motion blur', type: 'slider', default: 0.5, min: 0, max: 1, step: 0.1, format: (v) => (v ? `${Math.round(v * 100)} %` : 'off') },
    );
    settings.bind('graphics.antialias', (v) => { this.post.samples = v === '1' ? 0 : Number(v); this.post.smooth = v !== '0'; });
    settings.bind('graphics.surface', (v) => { airUniforms.uFine.value = Number(v); this.carMirror.on = v !== '0'; this.carMirror.resolution = v === '2' ? 256 : 128; });
    settings.bind('graphics.contact', (v) => { this.post.contact = Number(v); });
    settings.bind('graphics.motion', (v) => { this.post.motion = v as number; });
    settings.bind('graphics.bloom', (v) => { this.post.bloom = v as boolean; });
    settings.bind('graphics.bloomStrength', (v) => { this.post.strength = v as number; });
    settings.bind('graphics.scale', (v) => { this.scale = v as number; this.resize(); });
    settings.bind('graphics.drawDistance', (v) => { this.reach = v as number; });
    settings.bind('graphics.shadows', (v) => { this.shadow.on = v as boolean; });
    settings.bind('graphics.shadowSize', (v) => { this.shadow.resolution = ZONE_PIXELS[v as string]!; this.shadow.sharp = v !== '1024'; airUniforms.uSoft.value = v === '1024' ? 0 : 1; });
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

  /** Everything that is painted only now and then has to be painted again. */
  refresh(): void {
    this.shadow.invalidate();
    this.carMirror.invalidate();
    this.city.dirty = true;
    if (this.lamps) this.lamps.dirty = true;
    this.sky.forget();
    this.cone.reset();
    this.post.cut();
    this.gpuTime.forget();
  }
  /** The drawing origin moved by this much. */
  shifted(x: number, z: number): void {
    this.post.shift(x, z);
    this.shadow.invalidate();
    this.city.dirty = true;
    this.cone.reset();
  }

  /** Direction towards the sun. */
  readonly sunward = new THREE.Vector3(0.5, 0.78, 0.36).normalize();
  private look = new THREE.Vector3();

  /** Keeps the ground plane under the car. */
  follow(p: THREE.Vector3, origin: { x: number; z: number }): void {
    this.sun.position.copy(this.sunward);
    this.sun.target.position.set(0, 0, 0);
    const { x, z } = p;
    this.ground.position.x = x;
    this.ground.position.z = z;
    // The plane travels with the car, so its texture slides the other way to look fixed to the world.
    const tile = GROUND / GROUND_TILES;
    const map = (this.ground.material as THREE.MeshStandardMaterial).map!;
    map.offset.set(((origin.x + x) / tile) % 1, (-(origin.z + z) / tile) % 1);
  }

  readonly size = new THREE.Vector2();
  render(now = 0, dt = 0): void {
    const { renderer: r, camera } = this;
    r.info.reset();
    this.gpuTime.begin();
    camera.updateMatrixWorld();
    camera.getWorldDirection(this.look).setY(0).normalize();
    airUniforms.uSunward.value.copy(this.sunward);
    const at = this.carMatrix.elements;
    this.lamps?.render(r, camera.position.x, camera.position.z, this.look);
    this.city.render(r, camera.position.x, camera.position.z);
    this.shadow.render(r, camera, this.sunward, this.sun.intensity);
    const wet = this.wet > 0.01;
    this.cone.update(camera, wet);
    for (const p of pools) p.show(this.cone);
    airUniforms.uMirrorOn.value = 0;
    this.carMirror.render(r, this.scene, this.look.setFromMatrixPosition(this.carMatrix).setY(this.carMatrix.elements[13]! + 0.45), this.shadow.busy);
    airUniforms.uMirrorOn.value = wet ? 1 : 0;
    if (wet) this.mirror.render(r, this.scene, camera);
    r.setRenderTarget(this.post.target);
    r.render(this.scene, camera);
    this.post.finish(r, { camera, car: this.inverse.copy(this.carMatrix).invert(), dt: at[15] ? dt : 0, seed: now });
    this.gpuTime.end();
  }
}

function groundTexture(anisotropy: number): THREE.Texture {
  const t = grainTexture(256, 178, 64, 60, anisotropy);
  t.repeat.set(GROUND_TILES, GROUND_TILES);
  return t;
}
