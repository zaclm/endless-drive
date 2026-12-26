import { carById, GARAGE } from '../sim/car/garage.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import { el } from './dom.ts';

export interface MainMenuActions {
  drive(): void;
  newCity(): void;
  lastCity(): void;
  /** Among the fifty people with a story. */
  neighbourhood(): void;
  /** Straight out onto the open highway. */
  highway(): void;
  settings(): void;
  /** Only where the game is a program that can be closed. */
  quit?(): void;
  /** Code of the city around the car, and of the one from the last visit, if any. */
  city(): string;
  last(): string;
}

/** The first thing you see: the car on its street, and a few choices. */
export class MainMenu {
  open = false;
  private root = el('div.title', { hidden: true, role: 'dialog', 'aria-label': 'Main menu' });
  private settings: SettingsRegistry;
  private actions: MainMenuActions;
  private go: HTMLButtonElement;
  private back: HTMLButtonElement;
  private car = el('b');
  private about = el('span');
  private where = el('p.status');

  constructor(ui: HTMLElement, settings: SettingsRegistry, actions: MainMenuActions) {
    this.settings = settings;
    this.actions = actions;
    settings.register({ id: 'menu.start', group: 'Display', label: 'Main menu when the game starts', type: 'toggle', default: true });
    const step = (d: number) => {
      const k = GARAGE.findIndex((c) => c.id === settings.str('car.model'));
      settings.set('car.model', GARAGE[(k + d + GARAGE.length) % GARAGE.length]!.id);
    };
    this.go = el('button.primary', { onclick: () => actions.drive() }, 'Drive');
    this.back = el('button', { onclick: () => { actions.lastCity(); this.refresh(); } });
    this.root.append(
      el('h1', {}, 'Endless Drive'),
      el('nav', {}, this.go, el('button', { onclick: () => actions.neighbourhood(), title: 'Fifty people with a life of their own. Stop and talk, or just listen.' }, 'The Neighbourhood'), el('button', { onclick: () => actions.highway() }, 'Drive on the highway'), this.back,
        el('button', { onclick: () => { actions.newCity(); this.refresh(); } }, 'Another city'),
        el('button', { onclick: () => actions.settings() }, 'Settings'),
        actions.quit ? el('button', { onclick: () => actions.quit!() }, 'Quit') : null),
      el('div.pick', {}, el('button', { onclick: () => step(-1), 'aria-label': 'Previous car' }, '‹'), el('div', { 'aria-live': 'polite' }, this.car, this.about), el('button', { onclick: () => step(1), 'aria-label': 'Next car' }, '›')),
      this.where,
    );
    ui.append(this.root);
    settings.bind('car.model', () => { const c = carById(settings.str('car.model')); this.car.textContent = c.name; this.about.textContent = c.about; });
  }

  /** Something the player should know before driving off. */
  note(what: HTMLElement | null): void { if (what) this.root.append(what); }

  get wanted(): boolean { return this.settings.bool('menu.start'); }

  /** Out of the way while the settings are open on top. */
  cover(on: boolean): void { this.root.hidden = on || !this.open; if (!this.root.hidden) { this.refresh(); this.go.focus(); } }

  toggle(open: boolean): void {
    this.open = open;
    this.root.hidden = !open;
    if (!open) return;
    this.refresh();
    this.go.focus();
  }
  private refresh(): void {
    const last = this.actions.last(), here = this.actions.city();
    this.back.hidden = !last || last === here;
    this.back.textContent = `Back to ${last}`;
    this.where.textContent = `City ${here}`;
  }
}
