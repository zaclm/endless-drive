import { AutoScale, lighter, presetFor, presetOf, PRESETS, type PresetName } from '../sim/core/presets.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import type { SceneView } from './scene.ts';

/** Call before the other graphics settings register, so the preset is at the top of the page. */
export function registerPresets(settings: SettingsRegistry): void {
  settings.register(
    { id: 'graphics.preset', group: 'Graphics', label: 'Quality', type: 'choice', default: 'high', hint: 'Sets everything below at once.', options: [
      { value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }, { value: 'ultra', label: 'Ultra' }, { value: '4k', label: '4K' }, { value: 'custom', label: 'My own mix' }] },
    // Counts up when the drawing changes so much that old choices no longer fit.
    { id: 'graphics.version', group: 'Graphics', label: 'Drawing version', type: 'data', default: '' },
    { id: 'graphics.auto', group: 'Graphics', label: 'Keep it smooth', type: 'toggle', default: true, hint: 'Lowers the resolution, and if need be the quality, when the game drops under 60 frames per second.' },
  );
}

const VERSION = '3';

/** Presets on top of the single graphics settings, and the automatic resolution. Create it after every feature has registered. */
export class Graphics {
  private auto = new AutoScale();
  private view: SceneView;
  private settings: SettingsRegistry;
  private applying = false;

  constructor(view: SceneView, settings: SettingsRegistry) {
    this.view = view;
    this.settings = settings;
    const known = (id: string) => settings.list().some((d) => d.id === id), ids = Object.keys(PRESETS.high).filter(known);
    const values = (name: PresetName) => Object.entries(PRESETS[name]).filter(([id]) => known(id));
    const now = () => presetOf((id) => (known(id) ? settings.get(id) : (PRESETS.high as Record<string, string | number | boolean>)[id]!));
    const apply = (name: PresetName) => { this.applying = true; for (const [id, value] of values(name)) settings.set(id, value); this.applying = false; };
    if (settings.str('graphics.version') !== VERSION) {
      settings.set('graphics.version', VERSION);
      apply(presetFor(view.gpu.kind));
      settings.set('graphics.preset', presetFor(view.gpu.kind));
    } else if (settings.str('graphics.preset') !== 'custom') apply(settings.str('graphics.preset') as PresetName);
    for (const id of ids) settings.bind(id, () => { if (!this.applying) settings.set('graphics.preset', now()); });
    settings.bind('graphics.preset', (v) => {
      if (v === 'custom' || v === now()) return;
      apply(v as PresetName);
      this.auto.reset();
      view.autoScale = 1;
    });
    settings.bind('graphics.auto', () => { this.auto.reset(); view.autoScale = 1; });
  }

  /** Told when the game chose a lighter preset by itself. */
  onLighter: ((name: PresetName) => void) | null = null;

  /** Once per frame with the time since the last one. */
  frame(ms: number): void {
    if (!this.settings.bool('graphics.auto')) return;
    // If the graphics card can tell how long it worked, waiting for the screen or the processor does not count.
    const gpu = this.view.gpuTime.ms;
    if (this.auto.push(gpu === null ? ms : Math.min(ms, gpu * 1.06 + 0.6))) this.view.autoScale = this.auto.factor;
    if (!this.auto.overloaded) return;
    const next = lighter(this.settings.str('graphics.preset') as PresetName | 'custom');
    if (!next) return;
    this.settings.set('graphics.preset', next);
    this.onLighter?.(next);
  }
}
