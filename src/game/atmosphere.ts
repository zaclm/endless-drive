import * as THREE from 'three';
import { approach, clamp, lerp } from '../sim/core/maths.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import { advanceHour, clockText, skyAt, windowsLit, type SkyState } from '../sim/weather/sky.ts';
import { flash, newWeather, newWipers, spells, stepWeather, stepWipers, strikes, visibility, wetGrip, WEATHER_KINDS, type Strike, type WeatherKind, type WeatherState } from '../sim/weather/weather.ts';
import { airUniforms } from './air.ts';
import type { SceneView } from './scene.ts';

const GROUP = 'Time and weather';
const LABELS: Record<WeatherKind, string> = { clear: 'Clear', cloudy: 'Cloudy', rain: 'Rain', storm: 'Storm', fog: 'Fog' };

/** Keeps the clock and the weather going and hands the result to lights, sky, road and tyres. */
export class Atmosphere {
  hour = 16.5;
  weather: WeatherState = newWeather('clear');
  readonly wipers = newWipers();
  /** Water on the windscreen. */
  glass = 0;
  /** Brightness of the lightning right now, 0..1. */
  flash = 0;
  /** Called for every lightning strike, for the thunder that follows. */
  onStrike: ((s: Strike) => void)[] = [];
  sky: SkyState = skyAt(16.5);
  private seed = 0;
  /** Seconds driven in this city. */
  private elapsed = 0;
  private strike: Strike | null = null;
  private settings: SettingsRegistry;
  private drift = { x: 0, z: 0 };
  /** Changes made in the menu come quickly; the weather's own changes are slow. */
  private hurry = 1;
  private saving = false;
  /** The clock was moved in the menu: light from walls has to be found anew at once. */
  private setByHand = false;
  private light = new THREE.Color();
  private tint = new THREE.Color();
  private rainLight = new THREE.Color();

  constructor(settings: SettingsRegistry) {
    this.settings = settings;
    settings.register(
      { id: 'time.hour', group: GROUP, label: 'Time of day', type: 'slider', default: 16.5, min: 0, max: 23.75, step: 0.25, format: clockText },
      { id: 'time.flow', group: GROUP, label: 'Time passes', type: 'toggle', default: true, hint: 'Switch off to stay at this hour, for example always night.' },
      { id: 'time.day', group: GROUP, label: 'Length of a day', type: 'slider', default: 48, min: 6, max: 240, step: 2, unit: ' min' },
      { id: 'weather.mode', group: GROUP, label: 'Weather', type: 'choice', default: 'auto', hint: 'Pick one to keep it that way.', options: [{ value: 'auto', label: 'Changes by itself' }, ...WEATHER_KINDS.map((value) => ({ value, label: LABELS[value] }))] },
      { id: 'weather.rainAmount', group: GROUP, label: 'Raindrops', type: 'slider', default: 1, min: 0, max: 1, step: 0.1, unit: '×' },
      { id: 'weather.fogAmount', group: GROUP, label: 'Fog', type: 'slider', default: 1, min: 0, max: 1, step: 0.1, unit: '×' },
      { id: 'weather.reflections', group: GROUP, label: 'Reflections on wet roads', type: 'toggle', default: true, hint: 'Costs some speed while it is wet.' },
      { id: 'weather.glass', group: GROUP, label: 'Drops on the windscreen', type: 'toggle', default: true, hint: 'Seen from the cockpit.' },
      { id: 'weather.wipers', group: GROUP, label: 'Wipers', type: 'toggle', default: true },
      { id: 'weather.thunder', group: GROUP, label: 'Lightning and thunder', type: 'toggle', default: true },
      { id: 'weather.grip', group: GROUP, label: 'Slippery when wet', type: 'toggle', default: true },
      { id: 'city.lights', group: 'City', label: 'City lights at night', type: 'toggle', default: true },
    );
    settings.bind('time.hour', (v) => { if (!this.saving) { this.hour = v as number; this.setByHand = true; } });
    let first = true;
    settings.bind('weather.mode', (v) => { if (v !== 'auto') { if (first) this.weather = newWeather(v as WeatherKind); else this.hurry = 9; } first = false; });
  }

  /** A new city begins with its own weather. */
  enter(seed: number): void {
    this.seed = seed;
    this.elapsed = 0;
    const mode = this.settings.str('weather.mode');
    this.weather = newWeather(mode === 'auto' ? spells(seed, 0)[0]!.kind : mode as WeatherKind);
    this.glass = this.weather.rain > 0 ? 1 : 0;
  }

  get wanted(): WeatherKind {
    const mode = this.settings.str('weather.mode');
    return mode === 'auto' ? spells(this.seed, this.elapsed).at(-1)!.kind : mode as WeatherKind;
  }
  get grip(): number { return this.settings.bool('weather.grip') ? wetGrip(this.weather.wet, this.weather.rain) : 1; }

  /** One fixed step of the simulation. */
  step(dt: number): void {
    const { settings, weather: w } = this;
    if (settings.bool('time.flow')) {
      const before = Math.floor(this.hour * 4);
      this.hour = advanceHour(this.hour, dt, settings.num('time.day'));
      // The slider follows the clock, and the next session starts at the hour this one ended.
      if (Math.floor(this.hour * 4) !== before) { this.saving = true; settings.set('time.hour', Math.floor(this.hour * 4) / 4); this.saving = false; }
    }
    const from = this.elapsed;
    this.elapsed += dt;
    this.change(dt);
    stepWipers(this.wipers, w.rain, settings.bool('weather.wipers'), dt);
    this.glass = w.rain > 0.02 ? approach(this.glass, 1, dt * 0.5) : approach(this.glass, 0, dt / 25);
    if (w.thunder > 0.5 && settings.bool('weather.thunder')) for (const s of strikes(this.seed, from, this.elapsed)) { this.strike = s; for (const fn of this.onStrike) fn(s); }
    this.flash = this.strike ? flash(this.elapsed - this.strike.at, this.strike.seed) * lerp(1, 0.45, clamp(this.strike.distance / 4000, 0, 1)) : 0;
    this.drift.x += dt * (0.0006 + w.wind * 0.0022);
    this.drift.z += dt * (0.0003 + w.wind * 0.0012);
  }
  private change(dt: number): void {
    stepWeather(this.weather, this.wanted, dt, this.hurry);
    if (this.hurry > 1) this.hurry = Math.max(1, this.hurry - dt * 0.9);
  }
  /** While the menu is open the world stands still, but weather picked there still arrives. */
  preview(dt: number): void { if (this.hurry > 1) this.change(dt); }

  /** Sets lights, haze and sky for this picture. */
  apply(view: SceneView, origin: { x: number; z: number }, dt: number): void {
    const { settings, weather: w } = this, u = airUniforms, d = view.sky.uniforms;
    if (this.setByHand) { this.setByHand = false; view.bounce.anew(); }
    const fog = w.fog * settings.num('weather.fogAmount');
    // The light moves in small steps: shadows stay still in between instead of crawling.
    const s = (this.sky = skyAt(Math.round(this.hour * 200) / 200, w.cloud, clamp(fog, 0, 1)));
    const night = settings.bool('city.lights') ? s.night : 0;
    this.light.setRGB(...s.light);
    view.sky.set(s, w.cloud, fog, this.light);
    const up = s.sun[1] > -0.03 ? s.sun : s.moon;
    view.sunward.set(...up);
    // A light on the horizon would throw endless shadows; keep it a little above.
    view.sunward.y = Math.max(view.sunward.y, 0.1);
    view.sunward.normalize();
    view.sun.color.copy(this.light);
    view.sun.intensity = s.lightPower;
    view.ambient.color.setRGB(...s.ambientSky);
    view.ambient.groundColor.setRGB(...s.ambientGround);
    // By day the sky lights the shade, but most of what one sees there came back from walls and streets (bounceLight.ts).
    const back = Math.min(view.bounce.strength, 1), clear2 = (1 - s.night) * (1 - w.cloud * 0.7);
    view.ambient.intensity = 1.6 + 0.6 * (1 - s.night) - 0.85 * clear2 * back + this.flash * 3.5 * (0.3 + s.night);
    const lit = this.flash * 0.22;
    view.fog.color.setRGB(s.horizon[0] + lit * 0.85, s.horizon[1] + lit * 0.92, s.horizon[2] + lit);
    view.fog.near = visibility(fog);
    view.post.exposure = lerp(1.62, 1.15, s.night);
    view.sun.intensity = s.lightPower * (1.45 + 0.5 * back * (1 - s.night));
    const power = s.lightPower * Math.max(0, view.sunward.y * 0.5 + 0.3);
    u.uBounce.value.setRGB(...s.ambientGround).multiplyScalar(0.9).add(this.tint.setRGB(...s.ambientSky).multiplyScalar(0.3)).add(this.tint.copy(this.light).multiplyScalar(power * 0.5));
    u.uWallLight.value.setRGB(...s.ambientSky).multiplyScalar(0.55).add(this.tint.setRGB(...s.horizon).multiplyScalar(0.35));
    u.uWallSun.value.copy(this.light).multiplyScalar(s.lightPower * 0.3);

    // Even clear air holds a little dust, more of it while the sun is low.
    const { shafts } = view, low = 1 - clamp(view.sunward.y / 0.55, 0, 1);
    shafts.density = 0.0006 + 0.0014 * low * (1 - w.cloud * 0.6) + 0.011 * fog + 0.003 * w.rain;
    shafts.height = lerp(38, 16, clamp(fog, 0, 1));
    shafts.sun.copy(this.light).multiplyScalar(s.lightPower * 1.45 * (1 - 0.55 * clamp(fog, 0, 1)));
    // The haze already has the light of the sky, so only a little is added.
    shafts.sky.setRGB(...s.horizon).multiplyScalar(0.06);

    u.uNight.value = night;
    u.uLit.value = windowsLit(this.hour);
    u.uWet.value = w.wet;
    u.uRain.value = w.rain;
    u.uGust.value = w.wind;
    u.uGlow.value.setRGB(...s.glow);
    u.uSunDir.value.set(...s.sun);
    u.uOrigin.value.set(wrap(origin.x), wrap(origin.z));
    d.uDrift.value.set(this.drift.x % 1000, this.drift.z % 1000);
    view.sky.clouds.set(w.cloud, this.drift, view.sunward);
    d.uFlash.value = this.flash;
    if (this.strike) d.uBolt.value.set(this.strike.bearing, this.strike.distance < 3000 ? 1 : 0, (this.strike.seed % 997) / 997, 0);
    view.wet = settings.bool('weather.reflections') ? w.wet : 0;
    view.scene.environment = view.sky.reflections(dt);
    view.scene.environmentIntensity = 0.55;
  }

  get rainAmount(): number { return this.weather.rain * this.settings.num('weather.rainAmount'); }
  get wind(): { x: number; z: number } { return { x: this.weather.wind * 3.2, z: this.weather.wind * 1.6 }; }
  /** How bright raindrops look in open air. */
  get dropLight(): THREE.Color {
    const { ambientSky: a, horizon: h } = this.sky, f = this.flash * 1.5;
    return this.rainLight.setRGB(a[0] * 0.45 + h[0] * 0.5 + f, a[1] * 0.45 + h[1] * 0.5 + f, a[2] * 0.45 + h[2] * 0.5 + f);
  }
  get showGlass(): boolean { return this.settings.bool('weather.glass'); }
}
const wrap = (v: number): number => ((v % 1024) + 1024) % 1024;
