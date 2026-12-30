import type { GpuKind } from './gpu.ts';
import type { SettingValue } from './settings.ts';

/** What each graphics preset sets. All of them set the same things. */
export const PRESETS = {
  low: { 'graphics.resolution': '0', 'graphics.scale': 0.75, 'graphics.antialias': '1', 'graphics.drawDistance': 700, 'graphics.detail': 0.6, 'graphics.surface': '0', 'graphics.shadows': true, 'graphics.shadowSize': '1024', 'graphics.contact': '0', 'graphics.bloom': true, 'graphics.motion': 0, 'weather.reflections': false, 'graphics.water': '0', 'graphics.air': '0', 'graphics.rim': 1, 'graphics.bounce': 0, 'graphics.clouds': '0' },
  medium: { 'graphics.resolution': '0', 'graphics.scale': 0.85, 'graphics.antialias': '1', 'graphics.drawDistance': 900, 'graphics.detail': 0.8, 'graphics.surface': '1', 'graphics.shadows': true, 'graphics.shadowSize': '1024', 'graphics.contact': '1', 'graphics.bloom': true, 'graphics.motion': 0.5, 'weather.reflections': true, 'graphics.water': '1', 'graphics.air': '0', 'graphics.rim': 1, 'graphics.bounce': 1, 'graphics.clouds': '1' },
  high: { 'graphics.resolution': '0', 'graphics.scale': 1, 'graphics.antialias': 'film', 'graphics.drawDistance': 900, 'graphics.detail': 1, 'graphics.surface': '3', 'graphics.shadows': true, 'graphics.shadowSize': '2048', 'graphics.contact': '2', 'graphics.bloom': true, 'graphics.motion': 0.5, 'weather.reflections': true, 'graphics.water': '2', 'graphics.air': '1', 'graphics.rim': 1, 'graphics.bounce': 1, 'graphics.clouds': '1' },
  ultra: { 'graphics.resolution': '0', 'graphics.scale': 1.25, 'graphics.antialias': 'film', 'graphics.drawDistance': 1300, 'graphics.detail': 1.5, 'graphics.surface': '3', 'graphics.shadows': true, 'graphics.shadowSize': '4096', 'graphics.contact': '2', 'graphics.bloom': true, 'graphics.motion': 0.5, 'weather.reflections': true, 'graphics.water': '2', 'graphics.air': '2', 'graphics.rim': 1, 'graphics.bounce': 1, 'graphics.clouds': '1' },
  '4k': { 'graphics.resolution': '2160', 'graphics.scale': 1, 'graphics.antialias': 'film', 'graphics.drawDistance': 1300, 'graphics.detail': 1.5, 'graphics.surface': '3', 'graphics.shadows': true, 'graphics.shadowSize': '4096', 'graphics.contact': '2', 'graphics.bloom': true, 'graphics.motion': 0.5, 'weather.reflections': true, 'graphics.water': '2', 'graphics.air': '2', 'graphics.rim': 1, 'graphics.bounce': 1, 'graphics.clouds': '1' },
} as const satisfies Record<string, Record<string, SettingValue>>;
export type PresetName = keyof typeof PRESETS;

/** Which preset the current values belong to, or 'custom'. */
export function presetOf(get: (id: string) => SettingValue): PresetName | 'custom' {
  for (const [name, values] of Object.entries(PRESETS)) if (Object.entries(values).every(([id, v]) => get(id) === v)) return name as PresetName;
  return 'custom';
}

/** Where to start on a graphics card nobody has chosen a preset for. */
export const presetFor = (kind: GpuKind): PresetName => (kind === 'builtin' || kind === 'software' ? 'low' : 'high');
export const lighter = (p: PresetName | 'custom'): PresetName | null => (p === '4k' ? 'ultra' : p === 'ultra' ? 'high' : p === 'high' || p === 'custom' ? 'medium' : p === 'medium' ? 'low' : null);

const WINDOW = 1.5, SLOW = 18.6, FINE = 17.4, LEAST = 0.6;

/**
 * Lowers the resolution a little while the game runs slower than 60 pictures a second, and
 * raises it again when there is room. Gives up when that does not help, because then the
 * graphics card is not what is slow.
 */
export class AutoScale {
  /** Multiplied with the chosen render scale. */
  factor = 1;
  private time = 0;
  private frames = 0;
  private before = 0;
  private useless = 0;
  private rest = 3;
  private calm = 0;
  /** How often in a row it was still too slow at the lowest resolution. */
  private tired = 0;
  private frozen = 0;
  /** Even the lowest resolution does not help: a lighter preset is due. */
  get overloaded(): boolean { return this.tired >= 4; }

  /** Feeds one frame. Returns true when the factor changed. */
  push(ms: number): boolean {
    if (this.rest > 0) { this.rest -= Math.min(ms, 1000) / 1000; return false; }
    // One long picture is a hitch or a hidden tab and says nothing about the graphics card. Five in a row are a slide show.
    if (ms > 120) {
      if (++this.frozen < 5) return false;
      this.frozen = 0;
      this.tired = 4;
      return this.set(LEAST, 1);
    }
    this.frozen = 0;
    this.time += ms / 1000;
    this.frames++;
    if (this.time < WINDOW) return false;
    const mean = (this.time * 1000) / this.frames;
    this.time = this.frames = 0;
    if (mean > SLOW) {
      this.calm = 0;
      // Every step down has helped so far. Going back up now would only make it worse.
      if (this.factor <= LEAST) { this.tired++; return false; }
      if (this.before && mean > this.before * 0.96) this.useless++; else this.useless = 0;
      if (this.useless >= 2) return this.set(1, 60);
      this.before = mean;
      return this.set(Math.max(LEAST, this.factor - 0.1), 0.5);
    }
    this.before = this.useless = this.tired = 0;
    if (mean > FINE || this.factor === 1) { this.calm = 0; return false; }
    if (++this.calm < 8) return false;
    this.calm = 0;
    return this.set(Math.min(1, this.factor + 0.05), 0.5);
  }
  reset(): void { this.tired = this.frozen = this.before = this.useless = 0; this.set(1, 3); }
  private set(factor: number, rest: number): boolean {
    const changed = Math.abs(factor - this.factor) > 1e-6;
    this.factor = Math.round(factor * 100) / 100;
    this.rest = rest;
    if (rest > 10) this.before = this.useless = 0;
    return changed;
  }
}
