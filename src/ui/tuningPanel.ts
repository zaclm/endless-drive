import type { SettingsRegistry } from '../sim/core/settings.ts';
import { parseTuning, TUNING_FIELDS, type CarSpec, type CarTuning } from '../sim/car/spec.ts';
import { el } from './dom.ts';

/** Live handling sliders. Opens next to the road so the car can be driven while changing them. */
export class TuningPanel {
  readonly root = el('aside.tuning', { hidden: true, 'aria-label': 'Car tuning' });
  private settings: SettingsRegistry;
  private spec: CarSpec;
  private defaults: CarTuning;
  private changed: () => void;

  constructor(ui: HTMLElement, settings: SettingsRegistry, spec: CarSpec, changed: () => void) {
    this.settings = settings;
    this.spec = spec;
    this.defaults = { ...spec.tuning };
    this.changed = changed;
    settings.register({ id: 'car.tuning', group: 'Car', label: 'Tuning', type: 'data', default: '{}' });
    spec.tuning = parseTuning(settings.str('car.tuning'), this.defaults);
    ui.append(this.root);
    addEventListener('keydown', (e) => {
      if (e.code === 'KeyT' && !e.repeat && !(e.target instanceof HTMLInputElement && e.target.type !== 'range')) this.toggle();
    });
  }

  toggle(open = this.root.hidden): void {
    this.root.hidden = !open;
    if (open) this.render();
  }

  private render(): void {
    const t = this.spec.tuning;
    const save = () => {
      const diff: Partial<CarTuning> = {};
      for (const f of TUNING_FIELDS) if (t[f.key] !== this.defaults[f.key]) diff[f.key] = t[f.key];
      this.settings.set('car.tuning', JSON.stringify(diff));
      this.changed();
    };
    const copy = el('button', {
      onclick: async () => {
        await navigator.clipboard.writeText(this.settings.str('car.tuning')).catch(() => {});
        copy.textContent = 'Copied';
      },
    }, 'Copy my changes');
    this.root.replaceChildren(
      el('header', {}, el('h2', {}, 'Car tuning'), el('button', { onclick: () => this.toggle(false), 'aria-label': 'Close tuning' }, '✕')),
      ...TUNING_FIELDS.map((f) => {
        const out = el('output', {}, `${t[f.key]}${f.unit ?? ''}`);
        const input = el('input', { type: 'range', min: f.min, max: f.max, step: f.step, 'aria-label': f.label });
        input.value = String(t[f.key]);
        input.oninput = () => { t[f.key] = input.valueAsNumber; out.textContent = `${t[f.key]}${f.unit ?? ''}`; save(); };
        // Give the arrow keys back to steering once the slider is released.
        input.onchange = () => input.blur();
        return el('div.tune', { title: f.hint }, el('span', {}, f.label), out, input);
      }),
      el('footer', {}, copy, el('button', { onclick: () => { Object.assign(t, this.defaults); save(); this.render(); } }, 'Back to standard')),
    );
  }
}
