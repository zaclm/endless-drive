import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import { buildGroundMesh, GROUND_INDEX, GROUND_VERTS, GroundBuffer, kerbShape } from '../sim/world/blockMesh.ts';
import { CLUTTER_KINDS, cityChunk, LOOKS, skylineChunk, type CityChunk, type Part, type PropKind } from '../sim/world/city.ts';
import type { Place } from '../sim/world/districts.ts';
import { lightAt, LENS } from '../sim/traffic/signals.ts';
import { CHUNK, type RoadMap, type Vec } from '../sim/world/roads.ts';
import { facadeMaterial, groundMaterial, leafMaterial, propMaterial, signMaterial, woodMaterial } from './cityMaterials.ts';
import { WATERSIDE, type CasterKind } from './casters.ts';
import { InstanceList, InstancePool, STRIDE, type Source } from './instancePool.ts';
import { fleetMaterial } from './carMaterials.ts';
import { FAR_LIKE, FLEET, SIZE_OF, props, trees, treeSheet, wholeCar } from './models.ts';
import { parkedModel } from './trafficWorld.ts';
import { buildingShapes, furnitureModels, lampDot, shadeGeometry, shadeMaterial, lampFar, simpleFurniture, simpleSignalHead } from './propModels.ts';
import { LandWorld } from './landWorld.ts';
import { shopLights } from '../sim/world/shopLight.ts';
import { GLOW_STRIDE, LampMap } from './lampMap.ts';
import { NOT_MIRRORED } from './mirror.ts';
import { asFloor, fit, lastFirst } from './floors.ts';
import { signArea, signAtlas } from './signs.ts';
import { WaterWorld } from './waterWorld.ts';
import { SEA } from '../sim/world/country.ts';

/** Things of one sort in a chunk, and which pools draw them at which distances. */
interface Layer { pool: string; from: number; to: number; list: string; group: Group }
type Group = 'buildings' | 'trees' | 'furniture' | 'parked' | 'signs' | 'clutter';
type Ground = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
interface Live extends Vec { cx: number; cz: number; lists: Map<string, Source>; ground: Ground; solids: Float32Array; glows: Float32Array; content: CityChunk }

const SORTS = ['building', 'tree', 'car', 'furniture', 'clutter'] as const;
/** Small things on the street and how far away they are drawn; flowers and hedges after them. */
const CLUTTER = new Set<string>(CLUTTER_KINDS);
const PLANTS = { hedge: 210, bed: 130, bed2: 130, tuft: 55, paddles: 170, climber: 190, climber2: 190 } as const;
const TREES = ['tree', 'plane', 'locust', 'poplar', 'conifer', 'palm', 'bush'] as const;
/** The broad trees of a neighbourhood: oaks, planes or airy honey locusts, with a few others between them. */
const BROAD = [['plane', 'plane', 'plane', 'locust'], ['locust', 'locust', 'tree', 'locust'], ['tree', 'tree', 'plane', 'tree']] as const;
const broadTree = (pick: number, cx: number, cz: number): (typeof TREES)[number] => BROAD[Math.abs(Math.floor(cx / 3) * 5 + Math.floor(cz / 3) * 7) % 3]![pick % 4]!;
const CARS = ['sedan', 'suv', 'van', 'truck'] as const;
const FAR = Infinity;
/** How far the towers of the skyline are drawn. */
const SKYLINE = 3200;
/** The car's surroundings are re-sorted by distance after this many metres. */
const RESORT = 22;
/** Big enough to be made out in the paint of the player's car. */
const SOLID_LOOK = new Set<PropKind>(['mast', 'crane', 'tank', 'boat']);
const SOLID = 8;
/** Firs stay green while the trees around them turn. */
const EVERGREEN = [0x3f5f38, 0x4a6b40, 0x36543a, 0x55713f];
const SHOPLIGHT = [0.5, 0.4, 0.29] as const;

/** Buildings, street furniture, trees and parked cars around the car. Chunks come and go with the roads. */
export class CityWorld {
  readonly live = new Map<string, Live>();
  readonly pools = new Map<string, InstancePool>();
  created = 0;
  private map!: RoadMap;
  private origin = { x: 0, z: 0 };
  private at = { x: Infinity, z: Infinity };
  private layers: Layer[] = [];
  private spare: Ground[] = [];
  private group = new THREE.Group();
  private groundMat: THREE.MeshStandardMaterial;
  private buffer = new GroundBuffer();
  private sky = new Map<string, Source | null>();
  private skyAt = '';
  private world: RAPIER.World;
  private colliders = new Map<string, RAPIER.Collider>();
  private on: Record<Group, boolean> = { buildings: true, trees: true, furniture: true, parked: true, signs: true, clutter: true };
  private skyline = true;
  private detail = 1;
  private tick = 0;
  private skyDue = false;
  readonly lamps = new LampMap();
  readonly land: LandWorld;
  readonly water: WaterWorld;
  /** False once the car is on hills, where the flat floor must not hold it up. */
  flatFloor = true;
  private lampsDue = true;

  constructor(scene: THREE.Scene, settings: SettingsRegistry, world: RAPIER.World, anisotropy: number) {
    this.world = world;
    this.land = new LandWorld(scene, world);
    this.water = new WaterWorld(scene);
    this.groundMat = groundMaterial();
    scene.add(this.group);
    this.makePools(anisotropy);

    const toggle = (id: string, label: string, groups: Group[], hint?: string) => {
      settings.register({ id, group: 'City', label, type: 'toggle', default: true, hint });
      settings.bind(id, (v) => { for (const g of groups) this.on[g] = v as boolean; this.refresh(); });
    };
    toggle('city.buildings', 'Buildings', ['buildings', 'signs']);
    toggle('city.trees', 'Trees', ['trees']);
    toggle('city.furniture', 'Street lights, signs and benches', ['furniture']);
    toggle('city.clutter', 'Street life', ['clutter'], 'Power lines, café tables, bicycles, flowers, fire escapes and other small things.');
    toggle('city.parked', 'Parked cars', ['parked']);
    settings.register(
      { id: 'city.skyline', group: 'City', label: 'Distant skyline', type: 'toggle', default: true },
      { id: 'graphics.detail', group: 'Graphics', label: 'Detail distance', type: 'slider', default: 1, min: 0.4, max: 2, step: 0.1, unit: '×', hint: 'How far away trees, signs and small things are drawn in full.' },
    );
    settings.bind('city.skyline', (v) => { this.skyline = v as boolean; this.refresh(); });
    settings.bind('graphics.detail', (v) => { this.detail = v as number; this.refresh(); });
  }

  private makePools(anisotropy: number): void {
    const facade = facadeMaterial(), prop = propMaterial(), shade = shadeMaterial();
    const pool = (id: string, g: THREE.BufferGeometry, m: THREE.Material, capacity: number, shadow: CasterKind | false, light?: THREE.BufferGeometry, mirrored?: boolean) => {
      const p = new InstancePool(g, m, capacity, shadow || null, light, mirrored);
      this.pools.set(id, p);
      this.group.add(p.mesh);
    };
    const layer = (list: string, group: Group, poolId: string, from: number, to: number) => this.layers.push({ list, group, pool: poolId, from, to });

    const shapes = buildingShapes(), room = { box: 26000, gable: 5000, wedge: 6000, cylinder: 1200 };
    for (const s of ['box', 'gable', 'wedge', 'cylinder'] as const) {
      pool(s, shapes[s], facade, room[s], 'building');
      layer(s, 'buildings', s, 0, FAR);
      layer(`${s}+`, 'buildings', s, 0, 260);
    }
    pool('skyline', buildingShapes().box, facade, 10000, false);
    pool('skylineRound', buildingShapes().cylinder, facade, 1500, false);

    // Leaves on branches up close, fewer and larger sprays half way off, a picture of the tree beyond.
    const leaves = leafMaterial(treeSheet), wood = woodMaterial(), tree = (id: string) => trees.get(id)!;
    for (const t of TREES) {
      const near = t === 'bush' ? 26 : 44, half = 95, mid = t === 'bush' ? 240 : 180;
      // The simpler tree, trunk and all, throws the shadow.
      pool(`${t}Wood`, tree(`${t}0w`), wood, 700, false);
      pool(`${t}Leaves`, tree(`${t}0l`), leaves, 700, 'leaf', tree(`${t}${t === 'bush' ? 2 : 1}`));
      layer(t, 'trees', `${t}Wood`, 0, near);
      layer(t, 'trees', `${t}Leaves`, 0, near);
      for (const id of [`${t}Wood`, `${t}Leaves`]) this.pools.get(id)!.mesh.layers.set(NOT_MIRRORED);
      // What stands close by, and what is small, throws nothing that could be seen in the far zone.
      this.pools.get(`${t}Leaves`)!.noZone = 4;
      if (t !== 'bush') { pool(`${t}Mid`, tree(`${t}1`), leaves, 1500, 'leaf'); layer(t, 'trees', `${t}Mid`, near, half); this.pools.get(`${t}Mid`)!.mesh.layers.enable(WATERSIDE); }
      pool(`${t}Far`, tree(`${t}2`), leaves, t === 'bush' ? 2500 : 4000, 'leaf');
      layer(t, 'trees', `${t}Far`, t === 'bush' ? near : half, mid);
      this.pools.get(`${t}Far`)!.noZone = t === 'bush' ? 4 : 1;
      if (t !== 'bush') { pool(`${t}Dot`, tree(`${t}3`), leaves, t === 'conifer' ? 20000 : 8000, false); layer(t, 'trees', `${t}Dot`, mid, FAR); }
    }
    for (const [t, to] of Object.entries(PLANTS)) { pool(t, tree(`${t}0l`), leaves, t === 'tuft' ? 3000 : 1200, t !== 'tuft' && 'leaf'); layer(t, 'clutter', t, 0, to); this.pools.get(t)!.mesh.layers.set(NOT_MIRRORED); this.pools.get(t)!.noZone = 4; }
    const fleet = fleetMaterial();
    for (const c of FLEET) {
      const near = 42, mid = 125;
      ([[1, 0, near, 260], [2, near, mid, 700], [3, mid, 380, 1500]] as const).forEach(([lod, from, to, room]) => {
        const like = lod === 3 && FAR_LIKE[c];
        if (like) { layer(c, 'parked', `${like}3`, from, to); return; }
        pool(`${c}${lod}`, wholeCar(c, lod), fleet, room, lod < 3 && 'solid', lod < 3 ? wholeCar(c, lod + 1 as 2 | 3) : undefined, lod === 1); layer(c, 'parked', `${c}${lod}`, from, to);
        this.pools.get(`${c}${lod}`)!.noZone = lod === 1 ? 4 : 1;
      });
    }
    for (const c of CARS) {
      // Soft dark under the car, so it stands on the road on grey days too.
      pool(`${c}Shade`, shadeGeometry(c), shade, 700, false);
      for (const m of FLEET) if (SIZE_OF[m] === c) layer(m, 'parked', `${c}Shade`, 0, 130);
      this.pools.get(`${c}Shade`)!.mesh.layers.set(NOT_MIRRORED);
    }
    const simple = simpleFurniture();
    const reach: Partial<Record<PropKind, number>> = { lamp: 420, lampTall: 900, mast: FAR, crane: FAR, tank: 500, boat: 500, signal: 450, cactus: 420, rock: 600, bale: 500, pole: 420, wire: 300, planter: 150, news: 110, cone: 100, bags: 90, dumpster: 170, cafe: 160, ac: 130, meter: 90, mail: 120, bike: 85, escape: 200, bollard: 90, flag: 240, deck: 130, fence: 140 };
    for (const [kind, g] of Object.entries(furnitureModels()) as [PropKind, THREE.BufferGeometry][]) {
      const lit = kind === 'lamp' || kind === 'lampTall';
      pool(kind, g, prop, 1200, 'solid', lit ? lampFar(kind) : simple[kind], lit || kind === 'signal' || SOLID_LOOK.has(kind));
      if (lit) { pool(`${kind}Far`, lampFar(kind), prop, 4000, false); layer(kind, 'furniture', kind, 0, 85); layer(kind, 'furniture', `${kind}Far`, 85, reach[kind]!); continue; }
      if ((reach[kind] ?? 160) <= 170) this.pools.get(kind)!.noZone = 4;
      if (CLUTTER.has(kind)) { layer(kind, 'clutter', kind, 0, reach[kind]!); if (reach[kind]! < 130) this.pools.get(kind)!.mesh.layers.set(NOT_MIRRORED); continue; }
      const building = kind === 'mast' || kind === 'crane' || kind === 'tank' || kind === 'boat';
      const grown = kind === 'cactus' || kind === 'rock' || kind === 'bale';
      layer(kind, building ? 'buildings' : grown ? 'trees' : 'furniture', kind, 0, reach[kind] ?? 160);
    }
    // Beyond their poles, lamps go on as points of light down the road.
    for (const kind of ['lamp', 'lampTall'] as const) { pool(`${kind}Dot`, lampDot(kind), prop, 5000, false); layer(kind, 'furniture', `${kind}Dot`, reach[kind]!, FAR); }
    pool('signalArm', props.get('signalArm')!, prop, 1200, 'solid', undefined, false);
    layer('signalArm', 'furniture', 'signalArm', 0, 450);
    pool('signalHead', props.get('signalHead')!, prop, 1200, 'solid', simpleSignalHead());
    layer('signalHead', 'furniture', 'signalHead', 0, 450);
    const plate = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    pool('sign', plate, signMaterial(signAtlas(anisotropy)), 4000, false);
    layer('sign', 'signs', 'sign', 0, 380);
    layer('roadSign', 'furniture', 'sign', 0, 220);
    // Too small, too high or too far away to be made out in a wet street.
    for (const [id, p] of this.pools) if (/^(ac|escape|wire|tank|mast|crane|dumpster|hydrant|stop|bin|post|bushFar|(?!lamp).*Dot)$/.test(id)) p.mesh.layers.set(NOT_MIRRORED);
    for (const [id, p] of this.pools) if (/^(box|gable|wedge|cylinder|skyline.*|sign|boat|crane|mast|tank|.*Far|.*Dot)$/.test(id)) p.mesh.layers.enable(WATERSIDE);
  }

  // Chunks ---------------------------------------------------------------------------

  reset(map: RoadMap): void {
    this.map = map;
    this.ready = null;
    this.land.reset(map);
    this.sky.clear();
    this.skyAt = '';
    this.clearColliders();
    this.refresh();
  }

  private ready: { cx: number; cz: number; content: ReturnType<typeof cityChunk> } | null = null;
  /** Works out what stands on a chunk before it is loaded. False if that is done already. */
  prepare(cx: number, cz: number): boolean {
    if (this.ready?.cx === cx && this.ready.cz === cz) return false;
    this.ready = { cx, cz, content: cityChunk(this.map, cx, cz) };
    return true;
  }
  load(key: string, cx: number, cz: number, at: Vec): void {
    const early = this.ready?.cx === cx && this.ready.cz === cz ? this.ready.content : null;
    this.ready = null;
    const content = early ?? cityChunk(this.map, cx, cz), lists = new Map<string, InstanceList>();
    const list = (id: string) => { let l = lists.get(id); if (!l) lists.set(id, (l = new InstanceList())); return l; };
    for (const p of content.parts) addPart(list(p.detail === 2 ? `${p.shape}+` : p.shape), p, at);
    for (const p of content.props) {
      const parked = (CARS as readonly string[]).includes(p.kind), name = parked ? parkedModel(p.kind as (typeof CARS)[number], Math.floor(p.seed * 997), cx, cz) : p.kind === 'tree' ? broadTree(Math.floor(p.seed * 991), cx, cz) : p.kind, colour = name === 'taxi' ? 0xe3ab22 : p.kind === 'conifer' ? EVERGREEN[Math.floor(p.seed * 97) % EVERGREEN.length]! : p.colour;
      const add = (id: string, w: number, h: number) => list(id).add(p.x - at.x, p.y, p.z - at.z, p.yaw, w, h, h, colour, parked ? [0, 0, 0, p.seed * 6] : [1, 0, 0, p.kind === 'boat' ? 1 + p.seed * 6 : 0]);
      // The scale of a signal is the length of its arm; the pole stays as it is.
      if (p.kind === 'wire') list('wire').add(p.x - at.x, p.y, p.z - at.z, p.yaw, p.scale, 1, 1, 0, [0, 0, 0, 0]);
      else if (p.kind === 'signal') { add('signal', 1, 1); add('signalArm', p.scale, 1); } else add(name, p.scale, p.scale);
    }
    for (const s of content.signs) {
      const l = list(s.set === 'road' || s.set === 'street' ? 'roadSign' : 'sign');
      l.add(s.x - at.x, s.y - s.h / 2, s.z - at.z, s.yaw, s.w, s.h, 1, s.glow ? 0xff0000 : 0, signArea(s));
    }
    for (const s of content.signals) list('signalHead').add(s.x - at.x, s.y, s.z - at.z, s.yaw, 1, 1, 1, 0xffffff, [1, LENS[lightAt(this.map, s.i, s.j, s.dir & 1 ? 0 : 1, this.time).light], 0, 0]);

    const solids = new Float32Array(content.solids.length * SOLID);
    content.solids.forEach((s, i) => solids.set([s.x - at.x, s.z - at.z, s.yaw, s.hw, s.hd, s.h, s.y ?? 0, SORTS.indexOf(s.sort ?? 'building')], i * SOLID));
    const glows: number[] = [];
    for (const p of content.props) if (p.kind === 'lamp' || p.kind === 'lampTall') {
      const tall = p.kind === 'lampTall', arm = (tall ? 3.6 : 2.2) * p.scale;
      glows.push(p.x + Math.sin(p.yaw) * arm - at.x, p.z + Math.cos(p.yaw) * arm - at.z, (tall ? 34 : 23) * p.scale, (tall ? 11.4 : 7.4) * p.scale, ...content.lamplight);
    }
    for (const s of content.signs) if (s.glow) glows.push(s.x + Math.sin(s.yaw) * 1.6 - at.x, s.z + Math.cos(s.yaw) * 1.6 - at.z, 6 + s.w, 3, ...SHOPLIGHT);
    for (const s of shopLights(content.parts)) glows.push(s.x - at.x, s.z - at.z, s.reach, s.height, ...s.colour);
    const packed = new Map([...lists].map(([id, l]): [string, Source] => [id, { data: l.pack(), x: at.x, z: at.z }]));
    const live: Live = { cx, cz, x: at.x, z: at.z, lists: packed, ground: this.ground(content, at), solids, glows: new Float32Array(glows), content };
    this.live.set(key, live);
    this.loads++;
    this.land.load(key, cx, cz, at, content.wild);
    this.water.load(key, at, content.pools);
    this.place(live);
    this.lampsDue = true;
    this.touch(packed.keys());
  }

  unload(key: string): void {
    const c = this.live.get(key);
    if (!c) return;
    c.ground.visible = false;
    this.spare.push(c.ground);
    this.live.delete(key);
    this.land.unload(key);
    this.water.unload(key);
    this.touch(c.lists.keys());
  }

  shift(x: number, z: number): void {
    this.origin.x = x;
    this.origin.z = z;
    for (const c of this.live.values()) this.place(c);
    this.land.shift(x, z);
    this.water.shift(x, z);
    for (const p of this.pools.values()) p.place(this.origin);
    this.lampsDue = true;
    this.clearColliders();
  }

  /** The kind of area at plan coordinates (u, v). */
  areaAt(u: number, v: number): Place { return this.map.placeNear(u, v); }

  /** Height of the nearest water in view, or null. */
  waterAhead(camera: THREE.PerspectiveCamera): number | null {
    const eye = camera.position;
    this.view.setFromProjectionMatrix(this.look.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const pool = this.water.seen(eye, this.view, 150), sea = this.land.seaAhead(eye, this.view, 900);
    return pool && pool.far < sea ? pool.level : sea < Infinity ? SEA : null;
  }
  private view = new THREE.Frustum();
  private look = new THREE.Matrix4();

  /** Marks the pools these lists feed for refilling. */
  private touch(lists: Iterable<string>): void {
    const ids = new Set(lists);
    for (const l of this.layers) if (ids.has(l.list)) this.pools.get(l.pool)!.dirty = true;
    this.pools.get('skyline')!.dirty = this.pools.get('skylineRound')!.dirty = true;
  }
  private refresh(): void { for (const p of this.pools.values()) p.dirty = true; this.lampsDue = true; }

  // Every step --------------------------------------------------------------------------

  private row: [string, InstancePool][] | null = null;
  private next = 0;
  /** `budget` jobs are done per call (refilling one big pool or fourteen small ones is a job), so no single step carries all the work. */
  update(x: number, z: number, budget = 1): void {
    if (Math.hypot(x - this.at.x, z - this.at.z) > RESORT) {
      this.at.x = x;
      this.at.z = z;
      for (const l of this.layers) if (l.from > 0 || l.to < FAR) this.pools.get(l.pool)!.dirty = true;
      this.skyDue = this.lampsDue = true;
    }
    if (budget > 0 && this.skyDue) {
      this.skyDue = false;
      if (this.updateSkyline(x, z)) budget--;
    }
    if (budget > 0 && this.land.update(x, z)) budget--;
    if (budget > 0 && this.lampsDue) {
      this.lampsDue = false;
      this.fillLamps();
      budget--;
    }
    // Take turns, or at speed the last ones in the row would never be reached. Most pools are small and cost next to nothing.
    const row = (this.row ??= [...this.pools]);
    for (let k = 0; k < row.length && budget > 0; k++) {
      const [id, p] = row[this.next]!;
      this.next = (this.next + 1) % row.length;
      if (!p.dirty) continue;
      this.fill(id, p);
      // The towers and their skyline copies must change hands in the same picture.
      if (id === 'box') this.fill('skyline', this.pools.get('skyline')!);
      if (id === 'cylinder') this.fill('skylineRound', this.pools.get('skylineRound')!);
      budget -= p.count > 2500 ? 1 : 0.07;
    }
    if (this.tick++ % 6 === 0) {
      this.updateColliders(x, z);
      this.flatFloor = !this.land.solidify(x, z, budget === Infinity ? Infinity : 1);
    }
  }

  private fill(id: string, p: InstancePool): void {
    p.begin(this.at.x, this.at.z);
    if (id.startsWith('skyline')) {
      const which = id === 'skyline' ? 'box' : 'cylinder';
      if (this.on.buildings && this.skyline) for (const [key, s] of this.sky) if (s && !this.live.has(key.slice(which.length + 1)) && key.startsWith(which)) p.add(s, 0, FAR);
    } else { const near = this.nearest(); for (const l of this.layers) {
      if (l.pool !== id || !this.on[l.group]) continue;
      const from = l.from * this.detail, to = l.to * this.detail;
      // Nearest chunks first, so what they hide need not be painted.
      for (const c of near) {
        const list = c.lists.get(l.list);
        if (!list) continue;
        const d = Math.hypot(c.x - this.at.x, c.z - this.at.z);
        if (d - 190 < to && d + 190 > from) p.add(list, from, to);
      }
    } }
    p.end(this.origin);
    if (id === 'box') this.changed = true;
  }
  /** Buildings came or went since the last time somebody asked. */
  changed = true;
  private near: { at: string; list: Live[] } = { at: '', list: [] };
  private nearest(): Live[] {
    const at = `${this.at.x},${this.at.z},${this.live.size},${this.loads}`;
    if (this.near.at !== at) this.near = { at, list: [...this.live.values()].sort((a, b) => Math.hypot(a.x - this.at.x, a.z - this.at.z) - Math.hypot(b.x - this.at.x, b.z - this.at.z)) };
    return this.near.list;
  }
  private loads = 0;

  /** The pools of light under the lamps near the car. */
  private fillLamps(): void {
    const { lamps } = this;
    lamps.begin();
    for (const c of this.live.values()) {
      if (Math.hypot(c.x - this.at.x, c.z - this.at.z) > 700) continue;
      const data = this.on.furniture && this.on.signs ? c.glows : c.glows.filter((_, i) => { const lamp = c.glows[i - (i % GLOW_STRIDE) + 3]! > 3.5; return lamp ? this.on.furniture : this.on.signs; });
      lamps.add(data, c.x - this.origin.x, c.z - this.origin.z);
    }
    lamps.end();
  }

  private updateSkyline(x: number, z: number): boolean {
    const plan = this.map.unwarp(x, z), cx = Math.floor(plan.u / CHUNK), cz = Math.floor(plan.v / CHUNK), at = `${cx},${cz}`;
    if (at === this.skyAt) return false;
    this.skyAt = at;
    const n = Math.ceil(SKYLINE / CHUNK), wanted = new Set<string>();
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
      if (a * a + b * b > n * n) continue;
      const key = `${cx + a},${cz + b}`;
      wanted.add(key);
      if (this.sky.has(`box:${key}`)) continue;
      const parts = skylineChunk(this.map, cx + a, cz + b);
      for (const shape of ['box', 'cylinder'] as const) {
        const mine = parts.filter((p) => p.shape === shape), first = mine[0];
        if (!first) { this.sky.set(`${shape}:${key}`, null); continue; }
        const l = new InstanceList();
        for (const p of mine) addPart(l, p, first);
        this.sky.set(`${shape}:${key}`, { data: l.pack(), x: first.x, z: first.z });
      }
    }
    for (const key of this.sky.keys()) if (!wanted.has(key.slice(key.indexOf(':') + 1))) this.sky.delete(key);
    this.pools.get('skyline')!.dirty = this.pools.get('skylineRound')!.dirty = true;
    return true;
  }

  /** Turns the traffic lights over. `time` is the clock the drivers use as well. */
  signals(time: number): void {
    this.time = time;
    if (++this.beat % 6) return;
    let changed = false;
    for (const c of this.live.values()) {
      const heads = c.lists.get('signalHead');
      if (!heads) continue;
      c.content.signals.forEach((s, k) => {
        const lens = LENS[lightAt(this.map, s.i, s.j, s.dir & 1 ? 0 : 1, time).light], at = k * STRIDE + 12;
        if (heads.data[at] !== lens) { heads.data[at] = lens; changed = true; }
      });
    }
    if (changed) this.fill('signalHead', this.pools.get('signalHead')!);
  }
  private time = 0;
  private beat = 0;

  // Things to bump into ---------------------------------------------------------------------

  private updateColliders(x: number, z: number): void {
    const wanted = new Set<string>();
    for (const [key, c] of this.live) {
      const far = Math.hypot(c.x - x, c.z - z);
      if (far > 300) continue;
      c.content.blocks.forEach(({ block }, i) => {
        const id = `${key}/k${i}`;
        wanted.add(id);
        if (this.colliders.has(id)) return;
        const s = kerbShape(block, this.origin);
        this.colliders.set(id, this.world.createCollider(RAPIER.ColliderDesc.trimesh(s.vertices, s.indices).setFriction(1)));
      });
      const s = c.solids;
      for (let i = 0; i < s.length; i += SOLID) {
        const sx = s[i]! + c.x, sz = s[i + 1]! + c.z, id = `${key}/${i}`, size = Math.hypot(s[i + 3]!, s[i + 4]!);
        const d = Math.hypot(sx - x, sz - z) - size;
        if (d > (this.colliders.has(id) ? 75 : 50)) continue;
        // Cars, trees and buildings that are switched off are not solid either.
        if (!this.solidNow(s[i + 7]!)) continue;
        wanted.add(id);
        if (this.colliders.has(id)) continue;
        const h = s[i + 5]! / 2, a = s[i + 2]! / 2;
        this.colliders.set(id, this.world.createCollider(RAPIER.ColliderDesc.cuboid(s[i + 3]!, h, s[i + 4]!)
          .setTranslation(sx - this.origin.x, h + s[i + 6]!, sz - this.origin.z).setRotation({ x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) }).setFriction(0.3).setRestitution(0.1)));
      }
    }
    for (const [id, col] of this.colliders) if (!wanted.has(id)) { this.world.removeCollider(col, false); this.colliders.delete(id); }
  }
  private solidNow(sort: number): boolean { return this.on[({ building: 'buildings', tree: 'trees', car: 'parked', furniture: 'furniture', clutter: 'clutter' } as const)[SORTS[sort]!]]; }
  private clearColliders(): void {
    for (const c of this.colliders.values()) this.world.removeCollider(c, false);
    this.colliders.clear();
    this.tick = 0;
  }

  // Ground -----------------------------------------------------------------------------------

  private ground(content: CityChunk, at: Vec): Ground {
    const b = this.buffer;
    buildGroundMesh(content.blocks, at, b);
    const mesh = this.spare.pop() ?? this.create(), g = mesh.geometry;
    const put = (name: string, from: Float32Array | Uint8Array, size: number) => {
      const attr = g.getAttribute(name) as THREE.BufferAttribute;
      attr.array.set(from.subarray(0, b.verts * size));
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, b.verts * size);
      attr.needsUpdate = true;
    };
    put('position', b.pos, 3);
    put('uv', b.uv, 2);
    put('aKind', b.kind, 1);
    const index = g.getIndex()!;
    lastFirst(b.index, b.indices, index.array);
    index.clearUpdateRanges();
    index.addUpdateRange(0, b.indices);
    index.needsUpdate = true;
    g.setDrawRange(0, b.indices);
    fit(g, b.pos, b.verts);
    mesh.visible = true;
    return mesh;
  }
  private create(): Ground {
    this.created++;
    const g = new THREE.BufferGeometry();
    const attr = (array: Float32Array | Uint8Array, size: number) => new THREE.BufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', attr(new Float32Array(GROUND_VERTS * 3), 3));
    g.setAttribute('uv', attr(new Float32Array(GROUND_VERTS * 2), 2));
    g.setAttribute('aKind', attr(new Uint8Array(GROUND_VERTS), 1));
    g.setAttribute('normal', CityWorld.up);
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(GROUND_INDEX), 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 330);
    const mesh = new THREE.Mesh(g, this.groundMat as THREE.Material);
    mesh.matrixAutoUpdate = false;
    asFloor(mesh, 2);
    this.group.add(mesh);
    return mesh;
  }
  private place(c: Live): void {
    c.ground.position.set(c.x - this.origin.x, 0, c.z - this.origin.z);
    c.ground.updateMatrix();
  }
  private static up = new THREE.BufferAttribute(new Int8Array(GROUND_VERTS * 4).map((_, i) => (i % 4 === 1 ? 127 : 0)), 4, true);
}

function addPart(l: InstanceList, p: Part, at: Vec): void {
  l.add(p.x - at.x, p.y, p.z - at.z, p.yaw, p.w, p.h, p.d, p.colour, [LOOKS[p.look], p.seed, p.shop ? (p.painted ? 2 : 1) : 0, p.shape === 'cylinder' ? 1 : 0]);
}
