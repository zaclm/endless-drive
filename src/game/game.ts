import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { carById, PAINTS, GARAGE, rideHeight, type GarageCar } from '../sim/car/garage.ts';
import { Cruise, Indicators } from '../sim/car/helpers.ts';
import type { DriveInput } from '../sim/car/drive.ts';
import { FixedClock, FrameStats } from '../sim/core/clock.ts';
import { lighter } from '../sim/core/presets.ts';
import { SettingsRegistry } from '../sim/core/settings.ts';
import { KERB } from '../sim/world/blocks.ts';
import { startPoint } from '../sim/world/city.ts';
import { CITY_NAMES } from '../sim/world/country.ts';
import { highwayStart, inWater, nearestRoad, wayToHighway, type Spot } from '../sim/world/wayfinder.ts';
import { lightAt } from '../sim/traffic/signals.ts';
import { clockText } from '../sim/weather/sky.ts';
import { wiperAngle } from '../sim/weather/weather.ts';
import { normaliseSeed, seedFromText } from '../sim/world/noise.ts';
import { cityPage } from '../ui/cityPage.ts';
import { controlsPage } from '../ui/controlsPage.ts';
import { el } from '../ui/dom.ts';
import { FpsCounter } from '../ui/fps.ts';
import { desktop, registerDesktop } from '../ui/desktop.ts';
import { gpuAdvice } from '../ui/gpuNotice.ts';
import { garagePage } from '../ui/garagePage.ts';
import { Hud } from '../ui/hud.ts';
import { MainMenu } from '../ui/mainMenu.ts';
import { PauseMenu } from '../ui/menu.ts';
import { radioPage } from '../ui/radioPage.ts';
import { TuningPanel } from '../ui/tuningPanel.ts';
import { CastUi, castPage } from '../ui/castUi.ts';
import { CastWorld } from './castWorld.ts';
import { CameraRig } from './cameras.ts';
import { AudioMix, CarAudio } from './carAudio.ts';
import { CarModel } from './carModel.ts';
import { airUniforms } from './air.ts';
import { Atmosphere } from './atmosphere.ts';
import { CityWorld } from './cityWorld.ts';
import { DIAL_LIGHTS, type CockpitState, type DialLight } from './cockpit.ts';
import { Graphics, registerPresets } from './graphics.ts';
import { Input } from './input.ts';
import { InstancePool, pools } from './instancePool.ts';
import { PhotoMode } from './photoMode.ts';
import { Radio } from './radio.ts';
import { RainStreaks } from './rain.ts';
import { RoadWorld } from './roadWorld.ts';
import { SceneView } from './scene.ts';
import { layoutOf, loadModels, loadPeople, loadProps, loadTrees } from './models.ts';
import { loadSurfaces } from './surfaces.ts';
import { TestPad } from './testPad.ts';
import { TrafficWorld } from './trafficWorld.ts';
import { PeopleWorld } from './peopleWorld.ts';
import { WeatherAudio } from './weatherAudio.ts';
import { createPhysics, STEP, Vehicle } from './vehicle.ts';

/** The world is redrawn around a new centre once the car is this far out, so positions stay precise for hours. */
const SHIFT_AT = 2000;

export class Game {
  static async create(canvas: HTMLCanvasElement, ui: HTMLElement, progress: (share: number) => void = () => {}): Promise<Game> {
    const [{ world, ground }] = await Promise.all([createPhysics(), loadModels((share) => progress(share * 0.3)), loadTrees(), loadPeople(), loadProps()]), game = new Game(canvas, ui, world, ground);
    await loadSurfaces(game.view.renderer, (share) => progress(0.3 + share * 0.7));
    return game;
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
  readonly graphics: Graphics;
  readonly photo: PhotoMode;
  readonly title: MainMenu;
  readonly cruise = new Cruise();
  readonly indicators = new Indicators();
  /** Tests can take the wheel by setting this. */
  autopilot: ((game: Game) => Partial<DriveInput>) | null = null;
  frames = 0;
  /** Null on the test pad (?map=pad). */
  readonly roads: RoadWorld | null = null;
  readonly city: CityWorld | null = null;
  readonly traffic: TrafficWorld | null = null;
  readonly people: PeopleWorld | null = null;
  /** The fifty with a name: a mode of its own. */
  readonly cast: CastWorld | null = null;
  readonly castUi: CastUi | null = null;
  seed = '';
  shifts = 0;
  private pad: TestPad | null = null;
  private clock = new FixedClock(STEP);
  private fps: FpsCounter;
  private last = 0;
  private bump = 0;
  private ui: HTMLElement;
  private garage: GarageCar;
  private titleTime = 0;
  private blinkWas = false;
  private dash: CockpitState = { speed: 0, rpm: 0, speedText: '0', unit: 'km/h', gear: 'P', clock: '', cruise: '', station: '', line: '', colour: '#fff', radioOn: false, left: false, right: false, lights: true, steer: 0, throttle: 0, brake: 0 };
  private prev = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  private next = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  private drawn = { p: new THREE.Vector3(), q: new THREE.Quaternion() };

  private constructor(canvas: HTMLCanvasElement, ui: HTMLElement, world: RAPIER.World, floor: RAPIER.Collider) {
    this.world = world;
    this.floor = floor;
    this.ui = ui;
    ui.append(this.veil);
    registerPresets(this.settings);
    this.settings.register(
      { id: 'car.model', group: 'Car', label: 'Car', type: 'choice', default: GARAGE[0]!.id, options: GARAGE.map((c) => ({ value: c.id, label: c.name })) },
      { id: 'car.paint', group: 'Car', label: 'Paint', type: 'choice', default: 'own', options: PAINTS.map(({ value, label }) => ({ value, label })) },
      { id: 'car.headlights', group: 'Car', label: 'Headlights', type: 'toggle', default: true },
      { id: 'car.cruise', group: 'Car', label: 'Cruise control', type: 'toggle', default: true, hint: 'Holds your speed at the press of a key. The brake switches it off.' },
      { id: 'car.blinkers', group: 'Car', label: 'Indicators', type: 'toggle', default: true },
      { id: 'cockpit.detail', group: 'Cockpit', label: 'Detailed interior', type: 'toggle', default: true, hint: 'Off: a plain dashboard with a small screen.' },
      { id: 'cockpit.light', group: 'Cockpit', label: 'Instrument light', type: 'choice', default: 'amber', options: Object.keys(DIAL_LIGHTS).map((value) => ({ value, label: value[0]!.toUpperCase() + value.slice(1) })) },
    );
    this.garage = carById(this.settings.str('car.model'));
    this.view = new SceneView(canvas, this.settings);
    this.fps = new FpsCounter(ui, this.settings);
    this.hud = new Hud(ui, this.settings);
    this.input = new Input(this.settings);
    this.cameras = new CameraRig(canvas, this.settings);
    this.audio = new AudioMix(this.settings);
    this.carAudio = new CarAudio(this.audio, this.settings, this.garage);
    this.weatherAudio = new WeatherAudio(this.audio, this.settings);
    this.radio = new Radio(this.settings, this.audio);
    this.air = new Atmosphere(this.settings);
    this.air.onStrike.push((s) => this.weatherAudio.thunder(s));
    this.rain = new RainStreaks(this.view.scene);

    const spec = structuredClone(this.garage.spec);
    this.tuning = new TuningPanel(ui, this.settings, spec, () => this.car.applyTuning());
    // Among the fifty the same key is for talking; the panel is in the menu under Car all the same.
    this.tuning.allowed = () => !this.input.blocked && (this.tuning.open || !this.cast?.on || !this.input.bindings.keyboard.talk?.includes('KeyT'));
    this.tuning.fit(this.garage.id, spec);
    this.car = new Vehicle(this.world, spec);
    this.model = new CarModel(this.view.scene, this.garage);
    this.placeCameras();
    this.settings.bind('car.model', (v) => this.takeCar(v as string));
    this.settings.bind('car.paint', () => this.paint());
    this.settings.bind('car.cruise', (v) => { if (!v) this.cruise.off(); });
    this.settings.bind('car.blinkers', (v) => { if (!v) this.indicators.off(); });
    this.settings.bind('cockpit.detail', (v) => this.model.cockpit.detail(v as boolean));
    this.settings.bind('cockpit.light', (v) => { this.model.cockpit.light = v as DialLight; });
    this.settings.bind('car.headlights', (v) => { this.model.headlightsOn = v as boolean; });
    this.settings.bind('camera.mode', (v) => this.model.setCockpit(v === 'cockpit'));

    this.settings.register({ id: 'city.last', group: 'City', label: 'Last city', type: 'data', default: '' });
    const lastCity = this.settings.str('city.last');
    const query = new URLSearchParams(location.search);
    if (query.get('map') === 'pad') this.pad = new TestPad(this.view.scene, this.world, RAPIER);
    else {
      this.roads = new RoadWorld(this.view.scene, this.settings, 0);
      this.city = new CityWorld(this.view.scene, this.settings, this.world, this.view.renderer.capabilities.getMaxAnisotropy());
      this.roads.city = this.city;
      this.traffic = new TrafficWorld(this.view.scene, this.settings, this.world);
      this.people = new PeopleWorld(this.view.scene, this.settings);
      this.cast = new CastWorld(this.view.scene, this.settings);
      this.view.lamps = this.city.lamps;
      this.view.water = (camera) => this.city!.waterAhead(camera);
      this.settings.register({ id: 'country.on', group: 'Countryside', label: 'Open country between cities', type: 'toggle', default: true, hint: 'Off: one city without end. Switching takes you back to the start of the city if you are far out.' });
      this.goToCity(normaliseSeed(query.get('seed') ?? '') || randomSeed());
      this.settings.bind('country.on', () => this.switchCountry());
      this.castUi = new CastUi(ui, this.cast, this.settings);
      this.castUi.blocked = () => this.input.blocked;
      this.castUi.key = () => (this.input.current()?.profile === 'controller' ? 'B' : (this.input.bindings.keyboard.talk?.[0] ?? 'KeyT').replace(/^(Key|Digit)/, ''));
      this.settings.bind('cast.on', () => this.gather());
    }

    this.photo = new PhotoMode(ui, canvas, this.view, this.settings);
    this.photo.ground = (x, z) => this.ground(x, z);
    this.photo.onToggle.push((open) => {
      ui.classList.toggle('shooting', open);
      if (open) this.model.setCockpit(false); else { this.model.setCockpit(this.cameras.mode === 'cockpit'); this.cameras.snap(); }
      this.syncInput();
    });
    this.menu = new PauseMenu(ui, this.settings, [{ label: 'Photo mode', run: () => this.photo.toggle(true) }, ...(this.roads ? [{ label: 'To the highway', run: () => this.goToHighway() }, { label: 'Main menu', run: () => this.showTitle() }] : []), ...(desktop ? [{ label: 'Quit game', run: () => desktop!.quit() }] : [])]);
    this.title = new MainMenu(ui, this.settings, {
      drive: () => { this.settings.set('cast.on', false); this.startDriving(); },
      neighbourhood: () => this.goToNeighbourhood(),
      newCity: () => this.goToCity(randomSeed()),
      highway: () => { this.settings.set('cast.on', false); this.goToHighway(); this.startDriving(); },
      lastCity: () => this.goToCity(lastCity),
      settings: () => this.menu.toggle(true),
      ...(desktop && { quit: () => desktop!.quit() }),
      city: () => this.seed,
      last: () => lastCity,
    });
    const { gpu } = this.view;
    this.menu.notes.set('Graphics', () => [el('p.status', {}, `Drawn by: ${gpu.name}`), gpuAdvice(gpu.kind, gpu.name)]);
    this.title.note(gpuAdvice(gpu.kind, gpu.name));
    if (this.roads) this.menu.addPage(cityPage(() => this.seed, (s) => this.goToCity(s), randomSeed, this.settings, () => { this.goToHighway(); this.startDriving(); this.menu.toggle(false); }));
    this.menu.addPage(garagePage(this.settings, () => { this.startDriving(); this.menu.toggle(false); this.tuning.toggle(true); }));
    this.menu.addPage(radioPage(this.radio, this.settings));
    if (this.cast) this.menu.addPage(castPage(this.cast, this.settings, () => this.air.hour, () => { this.goToNeighbourhood(); this.menu.toggle(false); }));
    this.menu.addPage(controlsPage(this.input, this.settings));
    this.menu.onToggle.push((open) => {
      const title = this.title.open;
      this.menu.heading.textContent = title ? 'Settings' : 'Paused';
      this.menu.resume.textContent = title ? 'Done' : 'Keep driving';
      this.menu.extras.hidden = title;
      this.title.cover(open);
      this.syncInput();
    });
    this.input.on('pause', () => { if (this.photo.open) this.photo.toggle(false); else this.menu.toggle(); });
    this.input.on('photo', () => this.photo.toggle(true));
    this.input.on('talk', () => this.castUi?.press());
    this.input.on('cruise', () => { if (this.settings.bool('car.cruise')) this.cruise.toggle(this.car.speed); });
    this.input.on('blinkLeft', () => { if (this.settings.bool('car.blinkers')) this.indicators.toggle(-1); });
    this.input.on('blinkRight', () => { if (this.settings.bool('car.blinkers')) this.indicators.toggle(1); });
    this.input.on('camera', () => this.cameras.next());
    this.input.on('headlights', () => this.settings.set('car.headlights', !this.settings.bool('car.headlights')));
    this.input.on('reset', () => this.resetCar());
    this.input.on('radioNext', () => this.radio.turn(1));
    this.input.on('radioPrev', () => this.radio.turn(-1));
    this.input.on('radioUp', () => { if (!this.castUi?.move(-1)) this.radio.changeVolume(0.05); });
    this.input.on('radioDown', () => { if (!this.castUi?.move(1)) this.radio.changeVolume(-0.05); });
    this.input.on('radioFavourite', () => this.radio.toggleFavourite());
    this.input.on('radioPower', () => this.radio.togglePower());
    const showRadio = () => {
      const d = this.radio.display();
      this.hud.showRadio(d);
      Object.assign(this.dash, { station: d.name, line: d.line, colour: d.colour, radioOn: d.status !== 'off' });
    };
    this.radio.onChange.push(showRadio);
    showRadio();
    registerDesktop(this.settings);
    this.graphics = new Graphics(this.view, this.settings);
    this.graphics.onLighter = (name) => this.say(`The graphics were too heavy, so quality is now ${name}. You can change it under Esc, Graphics.`);
    this.view.onLost.push((lost) => { if (lost) this.say('The graphics card stopped for a moment. The picture will be back shortly.'); else {
      this.settings.set('graphics.preset', lighter(this.settings.str('graphics.preset') as 'high') ?? 'low');
      // The surface pictures only lived on the graphics card. They are read again, from the browser's store.
      loadSurfaces(this.view.renderer, () => {}).catch((e) => console.warn('Surfaces could not be loaded again', e));
    } });
    this.settle();
    if (this.roads && this.title.wanted) this.showTitle(); else this.startDriving();
  }

  /** The menu with the car on its street behind it. The city goes on around it. */
  private showTitle(): void {
    this.tuning.toggle(false);
    this.cruise.off();
    this.title.toggle(true);
    this.titleTime = 0;
    this.ui.classList.add('titled');
    this.model.setCockpit(false);
    this.syncInput();
  }
  private startDriving(): void {
    if (this.roads) this.settings.set('city.last', this.seed);
    if (this.title.open) {
      this.title.toggle(false);
      this.ui.classList.remove('titled');
      this.model.setCockpit(this.cameras.mode === 'cockpit');
      this.cameras.snap();
      this.syncInput();
    }
    this.showHint(this.ui);
  }
  private syncInput(): void { this.input.blocked = this.menu.open || this.photo.open || this.title.open; }

  /** Changes to another car on the spot, also in the middle of a drive. */
  private takeCar(id: string): void {
    const next = carById(id);
    if (next === this.garage) return;
    this.garage = next;
    const spec = structuredClone(next.spec), rise = rideHeight(spec) - rideHeight(this.car.spec);
    this.tuning.fit(next.id, spec);
    this.car.become(spec, rise);
    for (const s of [this.prev, this.next]) s.p.y += rise;
    this.model.build(next);
    this.paint();
    this.carAudio.fit(next);
    this.placeCameras();
  }
  private paint(): void { this.model.colour = PAINTS.find((p) => p.value === this.settings.str('car.paint'))?.colour ?? this.garage.paint; }
  private placeCameras(): void {
    const { look, spec } = this.garage, ride = rideHeight(spec);
    this.cameras.hood.set(0, look.hood[0] - ride, look.hood[1]);
    const [x, y, z] = layoutOf(this.garage.id).eye;
    this.cameras.eye.set(x, y - ride, z);
  }
  readonly world: RAPIER.World;
  private floor: RAPIER.Collider;

  get paused(): boolean { return this.menu.open || this.photo.open; }

  /** Gets every shader ready before the first picture, without freezing the page. */
  async prepare(progress: (share: number) => void): Promise<void> {
    const { view, air } = this, { renderer, scene, camera, post } = view;
    air.apply(view, this.roads?.origin ?? ZERO, 0);
    this.model.showAll();
    renderer.setRenderTarget(post.target);
    let turning = true;
    const from = performance.now(), tick = () => { if (!turning) return; progress(1 - Math.exp(-(performance.now() - from) / 6000)); setTimeout(tick, 100); };
    tick();
    try { await renderer.compileAsync(scene, camera); } finally { turning = false; renderer.setRenderTarget(null); }
    this.warmUp();
    InstancePool.warm = true;
    for (const p of pools) p.hideEmpty();
    progress(1);
  }

  start(): void {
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
    const p = this.car.body.translation(), again = this.sinceReset < 4;
    this.sinceReset = 0;
    if (this.roads) {
      // Off the road, or stuck in spite of the last try: over to the nearest lane. Otherwise only back on its wheels.
      const w = this.where, spot = this.roadBeside(w);
      if (again || Math.hypot(spot.x - w.x, spot.z - w.z) > 9) return this.moveTo(spot);
    }
    if (this.car.upright > 0.7 && Math.abs(this.car.speed) < 1) this.pad?.reset();
    this.car.place(p.x, p.z, undefined, this.ground(p.x, p.z) + 0.75);
    this.settle();
  }

  private sinceReset = Infinity;
  private soaked = 0;
  private stepCount = 0;

  /** The nearest free place in a lane. */
  private roadBeside(w: { x: number; z: number }): Spot {
    const others = (this.traffic?.on && this.traffic.sim?.cars) || [];
    return nearestRoad(this.roads!.map, w.x, w.z, this.car.yaw, (p) => !others.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 9));
  }
  /** Puts the car somewhere else, standing still, with the world around it ready. */
  private moveTo(spot: Spot, far = false): void {
    const { roads, city, view } = this;
    if (!roads) return;
    this.cruise.off();
    if (far) { roads.shift(spot.x, spot.z); this.traffic?.jump(); this.people?.jump(); this.cast?.town?.settle(); }
    roads.update(spot.x, spot.z, Infinity);
    city?.update(spot.x, spot.z, Infinity);
    this.car.place(spot.x - roads.origin.x, spot.z - roads.origin.z, spot.yaw, spot.y + 0.75);
    this.floor.setEnabled(city?.flatFloor ?? true);
    this.settle();
    this.soaked = 0;
    if (far) view.refresh(); else view.post.cut();
    // The picture opens up again out of the dark, so the jump does not jolt.
    this.veil.classList.remove('lift');
    void this.veil.offsetWidth;
    this.veil.classList.add('lift');
  }
  private veil = el('div.veil');

  /** The mode with the fifty: a parking spot across from the café, and everybody where they are at this hour. */
  goToNeighbourhood(): void {
    if (!this.roads || !this.cast) return;
    this.settings.set('cast.on', true);
    const { rosa } = this.cast.places ?? {};
    if (rosa) this.moveTo(nearestRoad(this.roads.map, rosa.x, rosa.z, this.car.yaw, (p) => Math.hypot(p.x - rosa.x, p.z - rosa.z) > 4), true);
    this.startDriving();
    this.say(`Little Rosa is right here. Stop beside somebody and press ${this.castUi!.key()} to talk, or just listen.`);
  }
  /** Lets the fifty into this city, or sends them away. */
  private gather(): void {
    const { cast, roads } = this;
    if (!cast || !roads) return;
    const on = this.settings.bool('cast.on');
    cast.reset(on ? roads.map : null);
    if (this.people?.sim) this.people.sim.standing = [];
    if (on) cast.load().catch((e) => { console.error('The fifty could not be loaded', e); this.settings.set('cast.on', false); this.say('The people of the Neighbourhood could not be loaded.'); });
  }

  /** Out on the open highway beyond the edge of the city, heading away from it. */
  goToHighway(): void {
    if (!this.roads) return;
    const w = this.where;
    this.moveTo(highwayStart(this.roads.map, w.x, w.z), true);
  }

  /** Harbours, ponds and the sea are no trap: after a moment in the water the car stands on the road again. */
  private watchWater(dt: number): void {
    if (!this.roads) return;
    const w = this.where, low = this.car.body.translation().y < 1.6;
    this.soaked = inWater(this.roads.map, w.x, w.z, low && this.city ? this.city.water.near(w.x, w.z) : []) ? this.soaked + dt : 0;
    if (this.soaked < 0.3) return;
    this.moveTo(this.roadBeside(w));
    this.say('Out of the water and back on the road.');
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
    this.gather();
    this.city?.update(w.x, w.z, Infinity);
  }

  /** Builds the city with this code and puts the car on one of its avenues. */
  goToCity(seed: string): void {
    if (!this.roads) return;
    this.seed = seed;
    if (this.title && !this.title.open) this.settings.set('city.last', seed);
    this.cruise.off();
    this.air.enter(seedFromText(seed));
    this.roads.reset(seedFromText(seed), 0, 0, this.settings.bool('country.on'));
    this.traffic?.reset(this.roads.map);
    this.people?.reset(this.roads.map);
    this.gather();
    const start = startPoint(this.roads.map);
    this.roads.shift(start.x, start.z);
    this.roads.update(start.x, start.z, Infinity);
    this.city?.update(start.x, start.z, Infinity);
    this.car.place(0, 0, start.yaw);
    this.settle();
    this.view.refresh();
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
      this.view.shifted(x, z);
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
    const wish = this.autopilot ? { ...own, directSteer: false, ...this.autopilot(this) } : this.title.open ? PARKED : own;
    const input = this.cruise.steer(wish, this.car.speed, STEP);
    this.indicators.step(input.steer, STEP);
    this.pedals = input;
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
    this.sinceReset += STEP;
    if (++this.stepCount % 6 === 0) this.watchWater(STEP * 6);
  }

  private driveOthers(): void {
    if (!this.traffic || !this.roads) return;
    const at = this.where, f = this.car.forward(), v = this.car.body.linvel(), { viewer } = this;
    viewer.x = at.x; viewer.z = at.z; viewer.dx = f.x; viewer.dz = f.z; viewer.vx = v.x; viewer.vz = v.z;
    this.traffic.step(STEP, viewer, this.air.hour, this.air.weather.wet, this.roads.origin);
    this.people?.step(STEP, viewer, this.air.hour, this.air.weather.rain, this.traffic.time, this.traffic.on ? this.traffic.sim : null);
    if (this.cast?.town) {
      this.cast.step(STEP, viewer, this.air.hour, this.air.weather.rain, this.air.sky.night > 0.5, this.gaze());
      if (this.input.horn && !this.honked) this.cast.town.honk();
      this.honked = this.input.horn;
      // Passers-by walk around them.
      if (this.people?.sim && this.stepCount % 15 === 0) this.people.sim.standing = this.cast.town.actors.filter((a) => a.out);
    }
    this.city?.signals(this.traffic.time);
  }
  /** What the car was last told to do, after cruise control. */
  private pedals: DriveInput = PARKED;
  private viewer = { x: 0, z: 0, dx: 0, dz: 1, vx: 0, vz: 0 };
  private honked = false;
  /** Which way the camera looks, on the flat. */
  private gaze(): { dx: number; dz: number } {
    const e = this.view.camera.matrixWorld.elements, dx = -e[8]!, dz = -e[10]!, len = Math.hypot(dx, dz) || 1;
    return { dx: dx / len, dz: dz / len };
  }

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
    this.graphics.frame(ms);
    const dt = Math.min(ms / 1000, 0.1);
    this.input.update(dt);
    if (!this.paused) {
      const steps = this.clock.tick(ms / 1000);
      for (let i = 0; i < steps; i++) this.step();
    } else this.air.preview(dt);
    this.draw(this.paused ? 0 : dt, now, dt);
    this.fps.update(now, this.stats, this.view.gpuTime.ms);
    this.frames++;
  }

  private draw(dt: number, now: number, realDt = dt): void {
    const a = this.clock.alpha;
    const { p, q } = this.drawn;
    p.lerpVectors(this.prev.p, this.next.p, a);
    q.slerpQuaternions(this.prev.q, this.next.q, a);
    const { car } = this;
    const drive = this.pedals, { indicators, model } = this, outside = this.photo.open || this.title.open;
    model.blink.left = indicators.lit && indicators.side < 0;
    model.blink.right = indicators.lit && indicators.side > 0;
    this.model.update(car, p, q, dt, car.drive.gear > 0 ? drive.brake : drive.throttle);
    this.pad?.update();
    if (this.photo.open) this.photo.update(p, this.input.current(this.input.pads())?.pad ?? null, realDt);
    else if (this.title.open) this.titleCamera(p, realDt);
    else {
      this.cameras.focus = this.facing(a);
      this.cameras.update(this.view.camera, p, q, car.speed, this.input.look, dt);
    }
    // On a hillside the camera stays above the grass.
    const eye = this.view.camera.position;
    if (this.roads?.map.country) eye.y = Math.max(eye.y, this.ground(eye.x, eye.z) + 0.45);
    this.lookAround();
    airUniforms.uTime.value = now / 1000 % 3600;
    this.view.follow(p, this.roads?.origin ?? ZERO);
    const inside = this.cameras.mode === 'cockpit' && !outside;
    this.audio.sit(inside);
    this.drawWeather(dt, now, inside);
    const origin = this.roads?.origin ?? ZERO;
    this.traffic?.draw(a, p.x + origin.x, p.z + origin.z, origin, this.air.sky.night);
    this.people?.draw(a, p.x + origin.x, p.z + origin.z, origin, this.cameras.inTheWay);
    this.cast?.draw(a, p.x + origin.x, p.z + origin.z, origin, this.air.sky.night, this.cameras.inTheWay);
    // The names hang where people stand in this picture, not in the last one.
    if (this.cast?.on) this.view.camera.updateMatrixWorld();
    this.castUi?.update((x, y, z) => this.onScreen(x - origin.x, y, z - origin.z), this.title.open || this.photo.open || this.menu.open);
    this.showNumbers();
    if (indicators.lit !== this.blinkWas) { this.blinkWas = indicators.lit; if (!this.paused) this.carAudio.click(this.blinkWas); }
    this.carAudio.horn(this.input.horn && !this.paused);
    this.carAudio.update(car.drive.rpm, car.load, car.speed, car.skid, this.bump, this.paused);
    if (!this.paused) this.input.rumble(car.skid, Math.min(1, Math.max(0, this.bump - 1) / 5), now);
    this.bump = 0;
    model.settle(true);
    this.view.carMatrix.compose(p, q, ONE);
    if (this.city?.changed) { this.city.changed = false; this.view.city.dirty = true; }
    this.view.render(now, dt);
  }

  /** Everything the driver can read: on the screen and on the dashboard. */
  private showNumbers(): void {
    const { car, hud, dash, model, cruise, pedals } = this, { cockpit } = model, unit = hud.unit, text = hud.speedText(car.speed);
    const set = cruise.target === null ? '' : hud.speedText(cruise.target), clock = clockText(this.air.hour);
    hud.update(car.speed, car.drive.gear, car.drive.rpm / car.spec.redlineRpm);
    hud.extras(clock, model.blink.left, model.blink.right, set && `⏱ ${set}`, this.cameras.mode === 'cockpit');
    if (this.roads && this.frames % 12 === 0) this.showWay();
    if (this.cameras.mode !== 'cockpit') return;
    dash.speed = (Math.abs(car.speed) * (unit === 'mph' ? 2.23694 : 3.6)) / cockpit.top(unit);
    dash.rpm = car.drive.rpm / cockpit.topRpm;
    dash.speedText = text;
    dash.unit = unit;
    dash.gear = Hud.gearName(car.drive.gear, car.speed);
    dash.clock = clock;
    dash.cruise = set && `SET ${set}`;
    dash.left = model.blink.left;
    dash.right = model.blink.right;
    dash.lights = model.headlightsOn;
    dash.steer = car.drive.steerAngle;
    dash.throttle = pedals.throttle;
    dash.brake = pedals.brake;
    cockpit.update(dash, this.air.sky.night);
  }

  /** The face of whoever you are talking to, in drawing coordinates. */
  private facing(a: number): { x: number; y: number; z: number } | null {
    const who = this.castUi?.talk && this.settings.bool('cast.camera') ? this.castUi.with : null;
    if (!who || !this.roads) return null;
    const { origin } = this.roads, x = who.lastX + (who.x - who.lastX) * a, z = who.lastZ + (who.z - who.lastZ) * a;
    return { x: x - origin.x, y: this.roads.map.heightAt(x, z) + KERB + 1.58 * (who.soul.size ?? 1) - 0.44 * who.sit, z: z - origin.z };
  }
  private spot = new THREE.Vector3();
  /** A point in drawing coordinates, as pixels of the page. Null behind the camera or outside the picture. */
  private onScreen(x: number, y: number, z: number): { x: number; y: number } | null {
    const v = this.spot.set(x, y, z).project(this.view.camera), { clientWidth: w, clientHeight: h } = this.view.renderer.domElement;
    return v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05 ? null : { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
  }

  /** Where the highway is, or where it leads. */
  private showWay(): void {
    if (!this.hud.wantsWay) return;
    const w = this.where, f = this.car.forward(), rosa = this.settings.bool('cast.way') ? this.cast?.places?.rosa : null;
    if (rosa && this.open < 0.5) {
      const dx = rosa.x - w.x, dz = rosa.z - w.z;
      return this.hud.showWay('Little Rosa', Math.hypot(dx, dz), Math.atan2(-(f.z * dx - f.x * dz), f.x * dx + f.z * dz));
    }
    const way = wayToHighway(this.roads!.map, w.x, w.z, this.car.yaw);
    // Clockwise from straight ahead, as seen from above.
    const turn = Math.atan2(-(f.z * (way.x - w.x) - f.x * (way.z - w.z)), f.x * (way.x - w.x) + f.z * (way.z - w.z));
    if (way.far > 0) this.hud.showWay('Highway', way.far, turn);
    else this.hud.showWay(way.to ? CITY_NAMES[way.to.city.name]! : 'Highway', way.to?.far ?? 0, null);
  }

  /** Behind the main menu the camera drifts slowly from side to side in front of the car. */
  private titleCamera(p: THREE.Vector3, dt: number): void {
    const { camera } = this.view, f = this.car.forward();
    this.titleTime += dt;
    const a = Math.atan2(f.x, f.z) - 0.62 + 0.3 * Math.sin(this.titleTime * 0.07), d = 6.6;
    camera.position.set(p.x + Math.sin(a) * d, p.y + 0.55, p.z + Math.cos(a) * d);
    camera.up.set(0, 1, 0);
    camera.lookAt(p.x, p.y + 0.35, p.z);
    if (camera.fov !== 48) { camera.fov = 48; camera.updateProjectionMatrix(); }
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
  private drawWeather(dt: number, now: number, inside: boolean): void {
    const { air, view, model, car } = this, w = air.weather;
    air.apply(view, this.roads?.origin ?? ZERO, dt);
    model.dark = air.sky.night;
    model.windscreen.uniforms.uScene.value = view.post.small;
    model.windscreen.uniforms.uSize.value.set(view.post.target.width, view.post.target.height);
    model.windscreen.update(air.wipers, air.showGlass ? air.glass : 0, inside);
    this.rain.beam(model.beamAt, model.beamDir, model.headlightsOn ? 0.75 * air.sky.night : 0);
    this.rain.update(dt, air.rainAmount, air.wind, view.camera, this.carSpeed.copy(car.body.linvel() as THREE.Vector3), air.dropLight);
    this.weatherAudio.update(w.rain, w.wet, w.wind, wiperAngle(air.wipers), car.speed, inside, dt, now, this.paused);
  }

  private showHint(ui: HTMLElement): void { this.say('W A S D or arrows to drive · Space handbrake · C camera · R back to the road · X cruise control · Q and E change station · P photo · Esc menu', ui); }
  /** A line of text that goes away by itself. */
  private say(text: string, ui = this.ui): void {
    const hint = el('div.hint', { role: 'status' }, text);
    // Two messages at once stand above each other.
    let list = ui.querySelector(':scope > .hints');
    if (!list) ui.append(list = el('div.hints', {}));
    list.append(hint);
    setTimeout(() => { hint.style.opacity = '0'; }, 9000);
    setTimeout(() => hint.remove(), 10500);
  }
}

const ZERO = { x: 0, z: 0 }, ONE = new THREE.Vector3(1, 1, 1);
const PARKED: DriveInput = { throttle: 0, brake: 0, handbrake: 1, steer: 0 };

/** The one place chance enters: which city to visit. Letters that look alike are left out. */
function randomSeed(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return [...crypto.getRandomValues(new Uint8Array(6))].map((b) => letters[b % letters.length]).join('');
}

function safeStorage(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}
