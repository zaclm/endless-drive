import type { SettingsRegistry } from '../sim/core/settings.ts';
import { GARAGE } from '../sim/car/garage.ts';
import { parseTuning, TUNING_FIELDS, type CarSpec, type CarTuning } from '../sim/car/spec.ts';
import { el } from './dom.ts';

const idOf = (car: string): string => (car === GARAGE[0]!.id ? 'car.tuning' : `car.tuning.${car}`);

/** Live handling sliders. Opens next to the road so the car can be driven while changing them. */
export class TuningPanel {
  readonly root = el('aside.tuning', { hidden: true, 'aria-label': 'Car tuning' });
  private settings: SettingsRegistry;
  private spec: CarSpec;
  private defaults: CarTuning;
  private id = 'car.tuning';
  private changed: () => void;

  constructor(ui: HTMLElement, settings: SettingsRegistry, spec: CarSpec, changed: () => void) {
    // Every car remembers its own tuning. The first car keeps the name from before there were more.
    for (const c of GARAGE) settings.register({ id: idOf(c.id), group: 'Car', label: `Tuning of ${c.name}`, type: 'data', default: '{}' });
    this.settings = settings;
    this.spec = spec;
    this.defaults = { ...spec.tuning };
    this.changed = changed;
    ui.append(this.root);
    addEventListener('keydown', (e) => {
      if (e.code === 'KeyT' && !e.repeat && this.allowed() && !(e.target instanceof HTMLInputElement && e.target.type !== 'range')) this.toggle();
    });
  }

  /** Switches to another car. `spec` has its standard numbers and gets the saved changes. */
  fit(car: string, spec: CarSpec): void {
    this.id = idOf(car);
    this.spec = spec;
    this.defaults = { ...spec.tuning };
    spec.tuning = parseTuning(this.settings.str(this.id), this.defaults);
    if (!this.root.hidden) this.render();
  }

  /** False while a menu or photo mode is open. */
  allowed: () => boolean = () => true;
  get open(): boolean { return !this.root.hidden; }
  toggle(open = this.root.hidden): void {
    this.root.hidden = !open;
    if (open) this.render();
  }

  private render(): void {
    const t = this.spec.tuning;
    const save = () => {
      const diff: Partial<CarTuning> = {};
      for (const f of TUNING_FIELDS) if (t[f.key] !== this.defaults[f.key]) diff[f.key] = t[f.key];
      this.settings.set(this.id, JSON.stringify(diff));
      this.changed();
    };
    const copy = el('button', {
      onclick: async () => {
        await navigator.clipboard.writeText(`${this.id} ${this.settings.str(this.id)}`).catch(() => {});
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
