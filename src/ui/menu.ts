import type { SettingDef, SettingsRegistry } from '../sim/core/settings.ts';
import { el } from './dom.ts';

export interface MenuPage {
  title: string;
  /** Called each time the page is shown. May return a cleanup function. */
  render(body: HTMLElement): void | (() => void);
}

const ORDER = ['City', 'Car', 'Radio', 'Controls', 'Graphics', 'Display', 'Cockpit', 'Camera', 'Sound', 'Time and weather', 'Traffic', 'People', 'Neighbourhood', 'Countryside', 'Photo'];

/** Pause menu shell. Settings pages are generated from the registry; features can add custom pages. */
export class PauseMenu {
  open = false;
  onToggle: ((open: boolean) => void)[] = [];
  private root = el('div.menu', { role: 'dialog', 'aria-label': 'Pause menu', hidden: true });
  /** What it says at the top: it is also the settings page of the main menu. */
  readonly heading = el('h1', {}, 'Paused');
  readonly resume = el('button.primary', { onclick: () => this.toggle(false) }, 'Keep driving');
  readonly extras: HTMLElement;
  private tabs = el('nav.tabs', { 'aria-label': 'Menu pages' });
  private body = el('section.page');
  private pages: MenuPage[] = [];
  private current = '';
  private cleanup: (() => void) | void = undefined;
  private settings: SettingsRegistry;
  /** Something to say above the generated rows of a group. */
  readonly notes = new Map<string, () => (HTMLElement | null)[]>();

  constructor(ui: HTMLElement, settings: SettingsRegistry, more: { label: string; run: () => void }[] = []) {
    this.settings = settings;
    const { resume } = this;
    this.extras = el('div.inline', {}, ...more.map((m) => el('button', { onclick: () => { this.toggle(false); m.run(); } }, m.label)));
    this.root.append(el('div.panel', {}, el('header', {}, this.heading, el('div.inline', {}, this.extras, resume)), this.tabs, this.body));
    ui.append(this.root);
  }

  /** Custom pages come before the generated settings pages, in the order they are added. */
  addPage(page: MenuPage): void { this.pages.push(page); }

  toggle(open = !this.open): void {
    if (open === this.open) return;
    this.open = open;
    this.root.hidden = !open;
    if (open) this.show(this.current); else this.leave();
    this.onToggle.forEach((fn) => fn(open));
    if (open) this.root.querySelector<HTMLElement>('.primary')?.focus();
  }

  show(title: string): void {
    const pages = this.allPages();
    const page = pages.find((p) => p.title === title) ?? pages[0];
    if (!page) return;
    this.leave();
    this.current = page.title;
    this.tabs.replaceChildren(...pages.map((p) => el('button', {
      onclick: () => this.show(p.title), 'aria-current': p === page ? 'page' : 'false',
    }, p.title)));
    this.body.replaceChildren();
    this.cleanup = page.render(this.body);
  }

  private leave(): void {
    this.cleanup?.();
    this.cleanup = undefined;
  }

  private allPages(): MenuPage[] {
    const pages = [...this.pages];
    for (const [group, all] of this.settings.groups()) {
      const defs = all.filter((d) => d.type !== 'data');
      if (!defs.length || pages.some((p) => p.title === group)) continue;
      pages.push({
        title: group,
        render: (body) => { body.append(...(this.notes.get(group)?.() ?? []).filter((n) => n !== null), ...settingRows(this.settings, defs), resetButton(this.settings, group, () => this.show(group))); },
      });
    }
    const place = (p: MenuPage) => { const k = ORDER.indexOf(p.title); return k < 0 ? ORDER.length : k; };
    return pages.sort((a, b) => place(a) - place(b));
  }
}

function resetButton(settings: SettingsRegistry, group: string, after: () => void): HTMLElement {
  return el('button.quiet', { onclick: () => { settings.resetGroup(group); after(); } }, `Reset ${group.toLowerCase()} to defaults`);
}

export function settingRows(settings: SettingsRegistry, defs: SettingDef[]): HTMLElement[] {
  return defs.map((def) => {
    const id = `set-${def.id}`;
    const label = el('label', { for: id }, def.label, def.hint ? el('small', {}, def.hint) : null);
    const control = el('div.control');
    if (def.type === 'toggle') {
      const input = el('input', { type: 'checkbox', id, checked: settings.bool(def.id), className: 'switch' });
      input.onchange = () => settings.set(def.id, input.checked);
      control.append(input);
    } else if (def.type === 'slider') {
      const input = el('input', { type: 'range', id, min: def.min, max: def.max, step: def.step });
      const out = el('output', { for: id });
      const show = () => { out.textContent = def.format?.(settings.num(def.id)) ?? `${Number(settings.num(def.id).toFixed(3))}${def.unit ?? ''}`; };
      input.value = String(settings.num(def.id));
      input.oninput = () => { settings.set(def.id, input.valueAsNumber); show(); };
      show();
      control.append(input, out);
    } else if (def.type === 'choice') {
      const select = el('select', { id }, ...def.options.map((o) => el('option', { value: o.value }, o.label)));
      select.value = settings.str(def.id);
      select.onchange = () => settings.set(def.id, select.value);
      control.append(select);
    }
    return el('div.row', {}, label, control);
  });
}
