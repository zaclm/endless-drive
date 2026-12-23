import type { SettingValue } from './settings.ts';

/** What each graphics preset sets. All of them set the same things. */
export const PRESETS = {
  low: { 'graphics.scale': 0.7, 'graphics.antialias': '0', 'graphics.drawDistance': 700, 'graphics.detail': 0.6, 'graphics.shadows': true, 'graphics.shadowSize': '1024', 'graphics.bloom': false, 'weather.reflections': false },
  medium: { 'graphics.scale': 0.85, 'graphics.antialias': '2', 'graphics.drawDistance': 900, 'graphics.detail': 0.8, 'graphics.shadows': true, 'graphics.shadowSize': '1024', 'graphics.bloom': true, 'weather.reflections': true },
  high: { 'graphics.scale': 1, 'graphics.antialias': '4', 'graphics.drawDistance': 900, 'graphics.detail': 1, 'graphics.shadows': true, 'graphics.shadowSize': '2048', 'graphics.bloom': true, 'weather.reflections': true },
  ultra: { 'graphics.scale': 1.25, 'graphics.antialias': '4', 'graphics.drawDistance': 1300, 'graphics.detail': 1.5, 'graphics.shadows': true, 'graphics.shadowSize': '4096', 'graphics.bloom': true, 'weather.reflections': true },
} as const satisfies Record<string, Record<string, SettingValue>>;
export type PresetName = keyof typeof PRESETS;

/** Which preset the current values belong to, or 'custom'. */
export function presetOf(get: (id: string) => SettingValue): PresetName | 'custom' {
  for (const [name, values] of Object.entries(PRESETS)) if (Object.entries(values).every(([id, v]) => get(id) === v)) return name as PresetName;
  return 'custom';
}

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

  /** Feeds one frame. Returns true when the factor changed. */
  push(ms: number): boolean {
    // One-off hitches and hidden tabs say nothing about the graphics card.
    if (ms > 120) return false;
    if (this.rest > 0) { this.rest -= ms / 1000; return false; }
    this.time += ms / 1000;
    this.frames++;
    if (this.time < WINDOW) return false;
    const mean = (this.time * 1000) / this.frames;
    this.time = this.frames = 0;
    if (mean > SLOW) {
      this.calm = 0;
      if (this.before && mean > this.before * 0.96) this.useless++; else this.useless = 0;
      if (this.useless >= 2) return this.set(1, 60);
      if (this.factor <= LEAST) { this.before = mean; return false; }
      this.before = mean;
      return this.set(Math.max(LEAST, this.factor - 0.1), 0.5);
    }
    this.before = this.useless = 0;
    if (mean > FINE || this.factor === 1) { this.calm = 0; return false; }
    if (++this.calm < 8) return false;
    this.calm = 0;
    return this.set(Math.min(1, this.factor + 0.05), 0.5);
  }
  reset(): void { this.set(1, 3); }
  private set(factor: number, rest: number): boolean {
    const changed = Math.abs(factor - this.factor) > 1e-6;
    this.factor = Math.round(factor * 100) / 100;
    this.rest = rest;
    if (rest > 10) this.before = this.useless = 0;
    return changed;
  }
}
