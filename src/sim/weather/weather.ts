/** Weather as numbers: a seeded plan of what comes next, and the slow changes in between. */
import { approach, clamp, lerp } from '../core/maths.ts';
import { hash, hash01 } from '../world/noise.ts';

export type WeatherKind = 'clear' | 'cloudy' | 'rain' | 'storm' | 'fog';
export const WEATHER_KINDS: readonly WeatherKind[] = ['clear', 'cloudy', 'rain', 'storm', 'fog'];

export interface Weather {
  /** 0..1 each. */
  cloud: number;
  rain: number;
  fog: number;
  wind: number;
  thunder: number;
}
const TARGET: Record<WeatherKind, Weather> = {
  clear: { cloud: 0.18, rain: 0, fog: 0, wind: 0.15, thunder: 0 },
  cloudy: { cloud: 0.8, rain: 0, fog: 0.08, wind: 0.35, thunder: 0 },
  rain: { cloud: 0.95, rain: 0.6, fog: 0.26, wind: 0.45, thunder: 0 },
  storm: { cloud: 1, rain: 1, fog: 0.36, wind: 1, thunder: 1 },
  fog: { cloud: 0.7, rain: 0, fog: 1, wind: 0.05, thunder: 0 },
};
/** What may follow what, so rain never falls out of a blue sky. */
const NEXT: Record<WeatherKind, readonly WeatherKind[]> = {
  clear: ['clear', 'cloudy', 'cloudy', 'fog'], cloudy: ['clear', 'rain', 'rain', 'storm', 'clear'], rain: ['cloudy', 'storm', 'cloudy', 'fog'], storm: ['rain', 'cloudy'], fog: ['clear', 'cloudy'],
};

/** The weather changes this often, in real seconds of driving, give or take a third. */
const SPELL = 260;
/** Seconds a change takes. */
const BLEND = 45;

export interface Spell { kind: WeatherKind; from: number; to: number }
/** The spell number `n` of a city's weather. The same seed always gives the same weather in the same order. */
export function spells(seed: number, until: number): Spell[] {
  const out: Spell[] = [];
  let kind: WeatherKind = hash01(seed, 61, 0) < 0.6 ? 'clear' : 'cloudy', at = 0;
  for (let n = 0; at <= until; n++) {
    const long = SPELL * (0.67 + 0.66 * hash01(seed, 62, n));
    out.push({ kind, from: at, to: at + long });
    at += long;
    const options: readonly WeatherKind[] = NEXT[kind];
    kind = options[hash(seed, 63, n) % options.length]!;
  }
  return out;
}

export const weatherOf = (kind: WeatherKind): Weather => ({ ...TARGET[kind] });

/** Everything that changes slowly. */
export interface WeatherState extends Weather {
  /** How wet the ground is. Follows the rain, dries slowly. */
  wet: number;
  kind: WeatherKind;
}
export const newWeather = (kind: WeatherKind): WeatherState => ({ ...weatherOf(kind), wet: TARGET[kind].rain > 0 ? 1 : 0, kind });

/** One step of slow change towards the wanted weather. `speed` above 1 hurries it, for changes made in the menu. */
export function stepWeather(s: WeatherState, kind: WeatherKind, dt: number, speed = 1): void {
  s.kind = kind;
  const to = TARGET[kind], k = (dt / BLEND) * speed;
  // Clouds gather before the rain starts, and rain stops before they part.
  s.cloud = approach(s.cloud, to.cloud, k * (to.cloud > s.cloud ? 1.4 : 0.8));
  s.rain = approach(s.rain, s.cloud > 0.7 ? to.rain : 0, k * 1.1);
  s.fog = approach(s.fog, to.fog, k);
  s.wind = approach(s.wind, to.wind, k);
  s.thunder = approach(s.thunder, to.thunder, k * 1.5);
  s.wet = s.rain > 0.02 ? approach(s.wet, 1, dt * (0.02 + s.rain * 0.045) * speed) : approach(s.wet, 0, (dt / 150) * speed);
}

/** Tyre grip on a wet road: noticeably longer braking and wider corners, never ice. */
export const wetGrip = (wet: number, rain: number): number => 1 - 0.2 * clamp(wet, 0, 1) - 0.08 * clamp(rain, 0, 1);

/** How far you can see, in metres, when there is this much fog in the air. */
export const visibility = (fog: number): number => (fog <= 0.001 ? 1e5 : lerp(1500, 95, clamp(fog, 0, 1) ** 0.45) / Math.max(0.02, Math.min(1, fog * 4)));

/** Lightning strikes in a stretch of time (seconds): when, how far away in metres, and in which direction. */
export interface Strike { at: number; distance: number; bearing: number; seed: number }
export function strikes(seed: number, from: number, to: number): Strike[] {
  const out: Strike[] = [], cell = 9;
  for (let n = Math.floor(from / cell) - 1; n <= Math.floor(to / cell); n++) {
    if (hash01(seed, 64, n) < 0.35) continue;
    const at = (n + hash01(seed, 65, n)) * cell;
    if (at >= from && at < to) out.push({ at, distance: 500 + 3500 * hash01(seed, 66, n), bearing: hash01(seed, 67, n) * Math.PI * 2, seed: hash(seed, 68, n) });
  }
  return out;
}
/** Brightness of a flash `t` seconds after it began: two or three flickers, gone in under half a second. */
export function flash(t: number, seed: number): number {
  if (t < 0 || t > 0.5) return 0;
  const second = 0.09 + 0.1 * hash01(seed, 1);
  const pulse = (s: number, power: number) => (t < s ? 0 : power * Math.exp(-(t - s) * 16));
  return Math.min(1, pulse(0, 0.75) + pulse(second, 1) + pulse(second + 0.11, 0.5));
}

/** Wiper blades: a stroke across and back, then a rest that gets shorter as the rain gets heavier. */
export interface Wipers {
  /** Seconds since this stroke began. */
  t: number;
  stroke: number;
  rest: number;
}
export const newWipers = (): Wipers => ({ t: 60, stroke: 1.25, rest: 0 });
export function stepWipers(w: Wipers, rain: number, on: boolean, dt: number): void {
  w.t += dt;
  if (!on || rain < 0.03 || w.t < w.stroke + w.rest) return;
  // The speed changes between strokes only, so the blades never jump.
  w.t = 0;
  w.stroke = lerp(1.3, 0.8, clamp(rain, 0, 1));
  w.rest = lerp(2.2, 0, clamp(rain * 1.5, 0, 1));
}
/** Where the blades are: 0 parked, 1 fully across. */
export const wiperAngle = (w: Wipers): number => (w.t < w.stroke ? 0.5 - 0.5 * Math.cos((w.t / w.stroke) * Math.PI * 2) : 0);
