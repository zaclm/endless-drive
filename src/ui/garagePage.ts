import { GARAGE } from '../sim/car/garage.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import { el } from './dom.ts';
import { settingRows, type MenuPage } from './menu.ts';

/** Choose a car; it changes under you while you drive. The other car settings are below. */
export function garagePage(settings: SettingsRegistry, tune: () => void): MenuPage {
  return {
    title: 'Car',
    render(body) {
      const cards = el('div.cards', { role: 'group', 'aria-label': 'Choose a car' });
      const draw = () => cards.replaceChildren(...GARAGE.map((c) => el('button.card', {
        onclick: () => settings.set('car.model', c.id), 'aria-pressed': settings.str('car.model') === c.id ? 'true' : 'false',
      }, el('b', {}, c.name), el('span', {}, c.about))));
      const stop = settings.bind('car.model', draw);
      const defs = settings.groups().get('Car')!.filter((d) => d.type !== 'data' && d.id !== 'car.model');
      body.append(cards, ...settingRows(settings, defs), el('button.quiet', { onclick: tune }, 'Tune how this car drives (T)'),
        el('p.credit', {}, 'Car models by Daniel Zhabotinsky (sketchfab.com/DanielZhabotinsky), licence CC BY 4.0, changed for this game.'));
      return stop;
    },
  };
}
