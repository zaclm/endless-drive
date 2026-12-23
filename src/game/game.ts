import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { SEDAN, type CarSpec } from '../sim/car/spec.ts';
import type { DriveInput } from '../sim/car/drive.ts';
import { FixedClock, FrameStats } from '../sim/core/clock.ts';
import { SettingsRegistry } from '../sim/core/settings.ts';
import { startPoint } from '../sim/world/city.ts';
import { lightAt } from '../sim/traffic/signals.ts';
import { wiperAngle } from '../sim/weather/weather.ts';
import { normaliseSeed, seedFromText } from '../sim/world/noise.ts';
import { cityPage } from '../ui/cityPage.ts';
import { controlsPage } from '../ui/controlsPage.ts';
import { el } from '../ui/dom.ts';
import { FpsCounter } from '../ui/fps.ts';
import { Hud } from '../ui/hud.ts';
import { PauseMenu } from '../ui/menu.ts';
import { radioPage } from '../ui/radioPage.ts';
import { TuningPanel } from '../ui/tuningPanel.ts';
import { CameraRig } from './cameras.ts';
import { AudioMix, CarAudio } from './carAudio.ts';
import { CarModel } from './carModel.ts';
import { airUniforms } from './air.ts';
import { Atmosphere } from './atmosphere.ts';
import { CityWorld } from './cityWorld.ts';
import { Input } from './input.ts';
import { Radio } from './radio.ts';
import { RainStreaks } from './rain.ts';
import { RoadWorld } from './roadWorld.ts';
import { SceneView } from './scene.ts';
import { TestPad } from './testPad.ts';
import { TrafficWorld } from './trafficWorld.ts';
import { PeopleWorld } from './peopleWorld.ts';
import { WeatherAudio } from './weatherAudio.ts';
import { createPhysics, STEP, Vehicle } from './vehicle.ts';

/** The world is redrawn around a new centre once the car is this far out, so positions stay precise for hours. */
const SHIFT_AT = 2000;

export class Game {
  static async create(canvas: HTMLCanvasElement, ui: HTMLElement): Promise<Game> {
    const { world, ground } = await createPhysics();
    return new Game(canvas, ui, world, ground);
  }

  readonly settings = new SettingsRegistry(safeStorage());
  readonly view: SceneView;
  readonly menu: PauseMenu;
  readonly input: Input;
  readonly car: Vehicle;
  readonly model: CarModel;
  readonly cameras: CameraRig;
  readonly audio: AudioMix;
  readonly carAudio: CarAudio;
  readonly air: Atmosphere;
  readonly rain: RainStreaks;
  readonly weatherAudio: WeatherAudio;
  readonly radio: Radio;
  readonly tuning: TuningPanel;
  readonly stats = new FrameStats();
  readonly hud: Hud;
  /** Tests can take the wheel by setting this. */
  autopilot: ((game: Game) => Partial<DriveInput>) | null = null;
  frames = 0;
  /** Null on the test pad (?map=pad). */
  readonly roads: RoadWorld | null = null;
  readonly city: CityWorld | null = null;
  readonly traffic: TrafficWorld | null = null;
  readonly people: PeopleWorld | null = null;
  seed = '';
  shifts = 0;
  private pad: TestPad | null = null;
  private clock = new FixedClock(STEP);
  private fps: FpsCounter;
  private last = 0;
  private bump = 0;
  private dashLine = '';
  private prev = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  private next = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  private drawn = { p: new THREE.Vector3(), q: new THREE.Quaternion() };

  private constructor(canvas: HTMLCanvasElement, ui: HTMLElement, world: RAPIER.World, floor: RAPIER.Collider) {
    this.world = world;
    this.floor = floor;
    this.view = new SceneView(canvas, this.settings);
    this.fps = new FpsCounter(ui, this.settings);
    this.hud = new Hud(ui, this.settings);
    this.input = new Input(this.settings);
    this.cameras = new CameraRig(canvas, this.settings);
    this.audio = new AudioMix(this.settings);
    this.carAudio = new CarAudio(this.audio);
    this.weatherAudio = new WeatherAudio(this.audio, this.settings);
    this.radio = new Radio(this.settings, this.audio);
    this.air = new Atmosphere(this.settings);
    this.air.onStrike.push((s) => this.weatherAudio.thunder(s));
    this.rain = new RainStreaks(this.view.scene);

    const spec: CarSpec = structuredClone(SEDAN);
    this.tuning = new TuningPanel(ui, this.settings, spec, () => this.car.applyTuning());
    this.car = new Vehicle(this.world, spec);
    this.model = new CarModel(this.view.scene);
    this.settings.register({ id: 'car.headlights', group: 'Car', label: 'Headlights', type: 'toggle', default: true });
    this.settings.bind('car.headlights', (v) => { this.model.headlightsOn = v as boolean; });
    this.settings.bind('camera.mode', (v) => this.model.setCockpit(v === 'cockpit'));

    const query = new URLSearchParams(location.search);
    if (query.get('map') === 'pad') this.pad = new TestPad(this.view.scene, this.world, RAPIER);
    else {
      this.roads = new RoadWorld(this.view.scene, this.settings, 0, this.view.renderer.capabilities.getMaxAnisotropy());
      this.city = new CityWorld(this.view.scene, this.settings, this.world, this.view.renderer.capabilities.getMaxAnisotropy());
      this.roads.city = this.city;
      this.traffic = new TrafficWorld(this.view.scene, this.settings, this.world);
      this.people = new PeopleWorld(this.view.scene, this.settings);
      this.view.lamps = this.city.lamps;
      this.settings.register({ id: 'country.on', group: 'Countryside', label: 'Open country between cities', type: 'toggle', default: true, hint: 'Off: one city without end. Switching takes you back to the start of the city if you are far out.' });
      this.goToCity(normaliseSeed(query.get('seed') ?? '') || randomSeed());
      this.settings.bind('country.on', () => this.switchCountry());
    }

    this.menu = new PauseMenu(ui, this.settings);
    if (this.roads) this.menu.addPage(cityPage(() => this.seed, (s) => this.goToCity(s), randomSeed));
    this.menu.addPage(radioPage(this.radio, this.settings));
    this.menu.addPage(controlsPage(this.input, this.settings));
    this.menu.onToggle.push((open) => { this.input.blocked = open; });
    this.input.on('pause', () => this.menu.toggle());
    this.input.on('camera', () => this.cameras.next());
    this.input.on('headlights', () => this.settings.set('car.headlights', !this.settings.bool('car.headlights')));
    this.input.on('reset', () => this.resetCar());
    this.input.on('radioNext', () => this.radio.turn(1));
    this.input.on('radioPrev', () => this.radio.turn(-1));
    this.input.on('radioUp', () => this.radio.changeVolume(0.05));
    this.input.on('radioDown', () => this.radio.changeVolume(-0.05));
    this.input.on('radioFavourite', () => this.radio.toggleFavourite());
    this.input.on('radioPower', () => this.radio.togglePower());
    const showRadio = () => {
      const d = this.radio.display();
      this.hud.showRadio(d);
      this.dashLine = d.line && d.status !== 'off' ? `${d.name} · ${d.line}` : d.name;
    };
    this.radio.onChange.push(showRadio);
    showRadio();
    this.settle();
    this.showHint(ui);
  }
  readonly world: RAPIER.World;
  private floor: RAPIER.Collider;

  get paused(): boolean { return this.menu.open; }

  start(): void {
    this.warmUp();
    this.last = performance.now();
    this.view.renderer.setAnimationLoop((now) => this.frame(now));
  }

  /** Draws one picture with everything in it, so the first rain or the first look inside does not stutter. */
  private warmUp(): void {
    const { air, model } = this, before = { ...air.weather }, glass = air.glass, view = this.cameras.mode;
    Object.assign(air.weather, { rain: 1, wet: 1 });
    air.glass = 1;
    this.cameras.mode = 'cockpit';
    model.showAll();
    this.draw(0, 0);
    this.cameras.mode = view;
    this.cameras.snap();
    model.setCockpit(view === 'cockpit');
    Object.assign(air.weather, before);
    air.glass = glass;
  }

  resetCar(): void {
    const p = this.car.body.translation();
    if (this.car.upright > 0.7 && Math.abs(this.car.speed) < 1) this.pad?.reset();
    this.car.place(p.x, p.z, undefined, this.ground(p.x, p.z) + 0.75);
    this.settle();
  }

  /** Countryside on or off. Inside the first city the streets are the same either way, so the car can stay where it is. */
  private switchCountry(): void {
    const on = this.settings.bool('country.on'), { roads } = this;
    if (!roads || (roads.map.country !== null) === on) return;
    const w = this.where;
    if (Math.hypot(w.x, w.z) > 2300) return this.goToCity(this.seed);
    roads.reset(seedFromText(this.seed), w.x, w.z, on);
    this.traffic?.reset(roads.map);
    this.people?.reset(roads.map);
    this.city?.update(w.x, w.z, Infinity);
  }

  /** Builds the city with this code and puts the car on one of its avenues. */
  goToCity(seed: string): void {
    if (!this.roads) return;
    this.seed = seed;
    this.air.enter(seedFromText(seed));
    this.roads.reset(seedFromText(seed), 0, 0, this.settings.bool('country.on'));
    this.traffic?.reset(this.roads.map);
    this.people?.reset(this.roads.map);
    const start = startPoint(this.roads.map);
    this.roads.shift(start.x, start.z);
    this.roads.update(start.x, start.z, Infinity);
    this.city?.update(start.x, start.z, Infinity);
    this.car.place(0, 0, start.yaw);
    this.settle();
  }

  /** What the traffic light shows for north-south traffic at a junction, for tests. */
  lightFor(i: number, j: number): string { return this.roads && this.traffic ? lightAt(this.roads.map, i, j, 0, this.traffic.time).light : 'green'; }

  /** The car's position in the world, whatever the drawing origin is. */
  get where(): { x: number; z: number } {
    const p = this.car.body.translation();
    return { x: p.x + (this.roads?.origin.x ?? 0), z: p.z + (this.roads?.origin.z ?? 0) };
  }

  /** Forget the last positions after the car was put somewhere, so nothing smears across. */
  private settle(): void {
    this.read(this.next);
    this.read(this.prev);
    this.cameras.snap();
  }

  private streamWorld(): void {
    const roads = this.roads;
    if (!roads) return;
    const p = this.car.body.translation();
    if (Math.hypot(p.x, p.z) > SHIFT_AT) {
      const { x, z } = p;
      roads.shift(roads.origin.x + x, roads.origin.z + z);
      this.car.shift(-x, -z);
      this.traffic?.shift(roads.origin);
      // Both drawing positions move by the same amount, so the picture does not change at all.
      for (const s of [this.prev, this.next]) { s.p.x -= x; s.p.z -= z; }
      this.shifts++;
    }
    const w = this.where;
    // One heavy job per step at most: either a new chunk or a refill of what is drawn.
    const built = roads.update(w.x, w.z);
    this.city?.update(w.x, w.z, built ? 0 : 1);
    const flat = this.city?.flatFloor ?? true;
    if (this.floor.isEnabled() !== flat) this.floor.setEnabled(flat);
  }

  /** One fixed simulation step. */
  step(): void {
    const own = this.input.drive;
    const input = this.autopilot ? { ...own, directSteer: false, ...this.autopilot(this) } : own;
    this.air.step(STEP);
    this.car.grip = this.air.grip;
    this.car.update(input);
    this.bump = Math.max(this.bump, this.car.bump);
    this.driveOthers();
    this.world.step();
    this.traffic?.touch(this.car.collider);
    this.prev.p.copy(this.next.p);
    this.prev.q.copy(this.next.q);
    this.read(this.next);
    this.streamWorld();
  }

  private driveOthers(): void {
    if (!this.traffic || !this.roads) return;
    const at = this.where, f = this.car.forward(), v = this.car.body.linvel(), { viewer } = this;
    viewer.x = at.x; viewer.z = at.z; viewer.dx = f.x; viewer.dz = f.z; viewer.vx = v.x; viewer.vz = v.z;
    this.traffic.step(STEP, viewer, this.air.hour, this.air.weather.wet, this.roads.origin);
    this.people?.step(STEP, viewer, this.air.hour, this.air.weather.rain, this.traffic.time, this.traffic.on ? this.traffic.sim : null);
    this.city?.signals(this.traffic.time);
  }
  private viewer = { x: 0, z: 0, dx: 0, dz: 1, vx: 0, vz: 0 };

  /** Runs the simulation without drawing, for tests: many minutes of driving in seconds. */
  advance(seconds: number): void {
    for (let i = Math.round(seconds / STEP); i > 0; i--) this.step();
  }

  private read(to: { p: THREE.Vector3; q: THREE.Quaternion }): void {
    to.p.copy(this.car.body.translation() as THREE.Vector3);
    to.q.copy(this.car.body.rotation() as THREE.Quaternion);
  }

  private frame(now: number): void {
    // The browser stamps the first frame before a slow start-up has finished, so time could seem to run backwards.
    const ms = Math.max(0, now - this.last);
    this.last = now;
    this.stats.push(ms);
    const dt = Math.min(ms / 1000, 0.1);
    this.input.update(dt);
    if (!this.paused) {
      const steps = this.clock.tick(ms / 1000);
      for (let i = 0; i < steps; i++) this.step();
    } else this.air.preview(dt);
    this.draw(this.paused ? 0 : dt, now);
    this.fps.update(now, this.stats);
    this.frames++;
  }

  private draw(dt: number, now: number): void {
    const a = this.clock.alpha;
    const { p, q } = this.drawn;
    p.lerpVectors(this.prev.p, this.next.p, a);
    q.slerpQuaternions(this.prev.q, this.next.q, a);
    const { car } = this;
    const drive = this.input.drive;
    this.model.update(car, p, q, dt, car.drive.gear > 0 ? drive.brake : drive.throttle);
    this.pad?.update();
    this.cameras.update(this.view.camera, p, q, car.speed, this.input.look, dt);
    // On a hillside the camera stays above the grass.
    const eye = this.view.camera.position;
    if (this.roads?.map.country) eye.y = Math.max(eye.y, this.ground(eye.x, eye.z) + 0.45);
    this.lookAround();
    airUniforms.uTime.value = now / 1000 % 3600;
    this.view.follow(p, this.roads?.origin ?? ZERO);
    this.drawWeather(dt, now);
    const origin = this.roads?.origin ?? ZERO;
    this.traffic?.draw(a, p.x + origin.x, p.z + origin.z, origin, this.air.sky.night);
    this.people?.draw(a, p.x + origin.x, p.z + origin.z, origin);
    const rpm01 = car.drive.rpm / car.spec.redlineRpm;
    this.hud.update(car.speed, car.drive.gear, rpm01);
    this.model.dash.draw(this.hud.speedText(car.speed), this.hud.unit, Hud.gearName(car.drive.gear, car.speed), this.dashLine);
    this.carAudio.update(car.drive.rpm, car.load, car.speed, car.skid, this.bump, this.paused);
    if (!this.paused) this.input.rumble(car.skid, Math.min(1, Math.max(0, this.bump - 1) / 5), now);
    this.bump = 0;
    this.view.render(now);
  }

  /** Height of the land under a point in drawing coordinates. */
  private ground(x: number, z: number): number { return this.roads ? this.roads.map.heightAt(x + this.roads.origin.x, z + this.roads.origin.z) : 0; }
  /** 0 in a city, 1 in open country. */
  open = 0;
  private lookAround(): void {
    if (!this.roads) return;
    const { map } = this.roads, w = this.where;
    if (map.country) { const { u, v } = map.unwarp(w.x, w.z); this.open = map.country.wild(u, v); } else this.open = 0;
    this.view.openUp(this.open, this.open ? Math.max(0, this.ground(this.drawn.p.x, this.drawn.p.z)) : 0);
  }

  private carSpeed = new THREE.Vector3();
  private drawWeather(dt: number, now: number): void {
    const { air, view, model, car } = this, inside = this.cameras.mode === 'cockpit', w = air.weather;
    air.apply(view, this.roads?.origin ?? ZERO, dt);
    model.dark = air.sky.night;
    model.windscreen.uniforms.uScene.value = view.post.small;
    model.windscreen.uniforms.uSize.value.copy(view.size);
    model.windscreen.update(air.wipers, air.showGlass ? air.glass : 0, inside);
    this.rain.beam(model.beamAt, model.beamDir, model.headlightsOn ? 0.75 * air.sky.night : 0);
    this.rain.update(dt, air.rainAmount, air.wind, view.camera, this.carSpeed.copy(car.body.linvel() as THREE.Vector3), air.dropLight);
    this.weatherAudio.update(w.rain, w.wet, w.wind, wiperAngle(air.wipers), car.speed, inside, dt, now, this.paused);
  }

  private showHint(ui: HTMLElement): void {
    const hint = el('div.hint', {}, 'W A S D or arrows to drive · Space handbrake · C camera · Q and E change station · Esc menu');
    ui.append(hint);
    setTimeout(() => { hint.style.opacity = '0'; }, 9000);
    setTimeout(() => hint.remove(), 10500);
  }
}

const ZERO = { x: 0, z: 0 };

/** The one place chance enters: which city to visit. Letters that look alike are left out. */
function randomSeed(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return [...crypto.getRandomValues(new Uint8Array(6))].map((b) => letters[b % letters.length]).join('');
}

function safeStorage(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}
