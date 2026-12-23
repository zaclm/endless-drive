import { AutoScale, presetOf, PRESETS, type PresetName } from '../sim/core/presets.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import type { SceneView } from './scene.ts';

/** Call before the other graphics settings register, so the preset is at the top of the page. */
export function registerPresets(settings: SettingsRegistry): void {
  settings.register(
    { id: 'graphics.preset', group: 'Graphics', label: 'Quality', type: 'choice', default: 'high', hint: 'Sets everything below at once.', options: [
      { value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }, { value: 'ultra', label: 'Ultra' }, { value: 'custom', label: 'My own mix' }] },
    { id: 'graphics.auto', group: 'Graphics', label: 'Keep it smooth', type: 'toggle', default: true, hint: 'Lowers the resolution a little when the game drops under 60 frames per second.' },
  );
}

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
    for (const id of ids) settings.bind(id, () => { if (!this.applying) settings.set('graphics.preset', now()); });
    settings.bind('graphics.preset', (v) => {
      if (v === 'custom' || v === now()) return;
      this.applying = true;
      for (const [id, value] of values(v as PresetName)) settings.set(id, value);
      this.applying = false;
      this.auto.reset();
      view.autoScale = 1;
    });
    settings.bind('graphics.auto', () => { this.auto.reset(); view.autoScale = 1; });
  }

  /** Once per frame with the time since the last one. */
  frame(ms: number): void {
    if (this.settings.bool('graphics.auto') && this.auto.push(ms)) this.view.autoScale = this.auto.factor;
  }
}
