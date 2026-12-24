import type { FrameStats } from '../sim/core/clock.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import { el } from './dom.ts';

export class FpsCounter {
  private node = el('div.fps');
  private next = 0;

  constructor(ui: HTMLElement, settings: SettingsRegistry) {
    settings.register({ id: 'hud.fps', group: 'Display', label: 'FPS counter', type: 'toggle', default: true });
    ui.append(this.node);
    settings.bind('hud.fps', (v) => { this.node.hidden = !v; });
  }

  /** `gpu`: milliseconds the graphics card needs for a picture, if it tells. */
  update(now: number, stats: FrameStats, gpu: number | null = null): void {
    if (now < this.next || this.node.hidden) return;
    this.next = now + 500;
    this.node.textContent = `${Math.round(stats.fps)} fps · worst ${stats.worstMs.toFixed(0)} ms${gpu === null ? '' : ` · card ${gpu.toFixed(1)} ms`}`;
  }
}
