/** What the sky looks like at each hour. Plain numbers in, plain numbers out. */
import { clamp, lerp } from '../core/maths.ts';

export type Rgb = [number, number, number];
export type Dir3 = [x: number, y: number, z: number];

export interface SkyState {
  /** Unit vectors towards the sun and the moon. */
  sun: Dir3;
  moon: Dir3;
  /** Linear colours, ready for lighting. */
  zenith: Rgb;
  horizon: Rgb;
  /** The bright band around the sun when it is low. */
  glow: Rgb;
  /** Light from the sun or, at night, the moon. */
  light: Rgb;
  lightPower: number;
  ambientSky: Rgb;
  ambientGround: Rgb;
  /** 0 in daylight, 1 when street lights and windows are on. */
  night: number;
  /** 0..1, how clearly the stars show. */
  stars: number;
}

/** Hours of light and dark are equal; the sun climbs to about 62 degrees, as in the south, so it reaches down into the streets. */
const TILT = 1.3;
export function sunDirection(hour: number): Dir3 {
  const a = ((hour - 6) / 24) * Math.PI * 2;
  const up = Math.sin(a), along = Math.cos(a);
  const v: Dir3 = [along * 0.86 + 0.18, up * Math.sin(TILT), up * Math.cos(TILT) + 0.2];
  // Keep sunrise and sunset exactly at 6 and 18 hours: only the horizontal part leans.
  const n = Math.hypot(...v);
  return [v[0] / n, v[1] / n, v[2] / n];
}

/** Sky colours by height of the sun (sine of its elevation). */
interface Key { at: number; zenith: Rgb; horizon: Rgb; glow: Rgb; light: Rgb; power: number; sky: Rgb; ground: Rgb }
const KEYS: Key[] = [
  { at: -0.34, zenith: [0.0035, 0.0055, 0.014], horizon: [0.016, 0.018, 0.032], glow: [0, 0, 0], light: [0.45, 0.58, 1], power: 0.3, sky: [0.062, 0.082, 0.14], ground: [0.036, 0.037, 0.042] },
  { at: -0.16, zenith: [0.008, 0.014, 0.04], horizon: [0.045, 0.042, 0.075], glow: [0.06, 0.025, 0.02], light: [0.45, 0.58, 1], power: 0.12, sky: [0.088, 0.112, 0.205], ground: [0.05, 0.048, 0.056] },
  { at: -0.03, zenith: [0.045, 0.075, 0.18], horizon: [0.26, 0.17, 0.24], glow: [1.05, 0.33, 0.07], light: [1, 0.42, 0.2], power: 0.0, sky: [0.28, 0.3, 0.46], ground: [0.16, 0.12, 0.12] },
  { at: 0.06, zenith: [0.085, 0.165, 0.42], horizon: [0.62, 0.33, 0.25], glow: [2.2, 0.76, 0.16], light: [1, 0.42, 0.15], power: 2.9, sky: [0.44, 0.45, 0.68], ground: [0.33, 0.22, 0.15] },
  { at: 0.2, zenith: [0.085, 0.205, 0.58], horizon: [0.62, 0.5, 0.45], glow: [1.6, 0.74, 0.23], light: [1, 0.59, 0.28], power: 4.0, sky: [0.62, 0.67, 0.92], ground: [0.46, 0.35, 0.25] },
  { at: 0.36, zenith: [0.075, 0.205, 0.63], horizon: [0.48, 0.56, 0.7], glow: [0.72, 0.45, 0.2], light: [1, 0.76, 0.5], power: 4.0, sky: [0.75, 0.82, 1.03], ground: [0.47, 0.39, 0.3] },
  { at: 0.5, zenith: [0.065, 0.2, 0.66], horizon: [0.4, 0.59, 0.86], glow: [0.34, 0.27, 0.16], light: [1, 0.88, 0.7], power: 4.0, sky: [0.8, 0.89, 1.08], ground: [0.49, 0.43, 0.34] },
  { at: 0.9, zenith: [0.055, 0.185, 0.65], horizon: [0.38, 0.59, 0.88], glow: [0.2, 0.18, 0.13], light: [1, 0.93, 0.8], power: 4.1, sky: [0.82, 0.91, 1.08], ground: [0.51, 0.45, 0.36] },
];
const mix3 = (a: Rgb, b: Rgb, t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** The clear sky at an hour, with clouds and murk laid over it (all 0..1). */
export function skyAt(hour: number, cloud = 0, murk = 0): SkyState {
  const sun = sunDirection(hour), h = sun[1];
  let k = 0;
  while (k < KEYS.length - 2 && h > KEYS[k + 1]!.at) k++;
  const a = KEYS[k]!, b = KEYS[k + 1]!, t = clamp((h - a.at) / (b.at - a.at), 0, 1);
  const zenith = mix3(a.zenith, b.zenith, t), horizon = mix3(a.horizon, b.horizon, t), glow = mix3(a.glow, b.glow, t);
  const grey = (c: Rgb, dim: number, by: number): Rgb => { const l = (c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15) * dim; return mix3(c, [l * 0.94, l, l * 1.07], by); };
  const night = 1 - smooth(-0.07, 0.09, h - cloud * 0.05 - murk * 0.03);
  // City light makes clouds at night glow a little instead of turning black.
  const lift = night * (cloud * 0.012 + murk * 0.022);
  const moonUp = h < 0;
  const moon: Dir3 = [-sun[0], Math.max(0.12, -sun[1]), -sun[2]], m = Math.hypot(...moon);
  return {
    sun, moon: [moon[0] / m, moon[1] / m, moon[2] / m],
    zenith: grey(zenith, 1.25, cloud * 0.92).map((v) => v + lift) as Rgb,
    horizon: grey(horizon, 0.82 - murk * 0.12, cloud * 0.85).map((v, i) => v + lift * [2, 1.55, 1.25][i]!) as Rgb,
    glow: mix3(glow, [0, 0, 0], clamp(cloud * 0.9 + murk * 0.4, 0, 1)),
    light: mix3(a.light, b.light, moonUp ? 0 : t),
    lightPower: lerp(a.power, b.power, t) * (1 - 0.93 * smooth(0.25, 0.95, cloud)) * (1 - murk * 0.6),
    ambientSky: grey(mix3(a.sky, b.sky, t), 1.08, cloud * 0.8), ambientGround: grey(mix3(a.ground, b.ground, t), 1.1, cloud * 0.8),
    night, stars: smooth(0.05, 0.28, -h) * (1 - smooth(0.1, 0.7, cloud)) * (1 - murk),
  };
}

/** Moves the clock on. `dayMinutes` is how many real minutes a whole day takes. */
export const advanceHour = (hour: number, seconds: number, dayMinutes: number): number => (hour + (seconds / (dayMinutes * 60)) * 24) % 24;
export const clockText = (hour: number): string => {
  const m = Math.floor((((hour % 24) + 24) % 24) * 60 + 1e-6);
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** Share of windows with a light on: most in the evening, few in the small hours. */
export function windowsLit(hour: number): number {
  const late = smooth(22, 26.5, hour < 12 ? hour + 24 : hour), early = smooth(4.5, 6.5, hour < 12 ? hour : 0);
  return lerp(lerp(1, 0.3, late), 0.8, early);
}
