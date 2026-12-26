import { normaliseSeed } from '../sim/world/noise.ts';
import { el } from './dom.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import { settingRows, type MenuPage } from './menu.ts';

/** Shows this city's code, and goes to a typed or a random one. */
export function cityPage(current: () => string, go: (seed: string) => void, random: () => string, settings: SettingsRegistry, highway: () => void): MenuPage {
  return {
    title: 'City',
    render(body) {
      const code = el('output.seed', {}, current());
      const input = el('input', { type: 'text', id: 'seed-input', maxLength: 24, placeholder: 'Type a code or any word', autocomplete: 'off', spellcheck: false });
      const show = () => { code.textContent = current(); input.value = ''; };
      const copy = el('button', {
        onclick: async () => {
          await navigator.clipboard.writeText(current()).catch(() => {});
          copy.textContent = 'Copied';
          setTimeout(() => { copy.textContent = 'Copy code'; }, 1500);
        },
      }, 'Copy code');
      const form = el('form.inline', {
        onsubmit: (e: Event) => {
          e.preventDefault();
          const seed = normaliseSeed(input.value);
          if (seed) { go(seed); show(); }
        },
      }, input, el('button', { type: 'submit' }, 'Drive there'));
      body.append(
        el('h2', {}, 'This city'), el('div.inline', {}, code, copy),
        el('p.status', {}, 'The same code always builds the same city. Keep it if you like this one.'),
        el('h2', {}, el('label', { for: 'seed-input' }, 'Go to a city')), form,
        el('h2', {}, 'Somewhere new'), el('button', { onclick: () => { go(random()); show(); } }, 'Surprise me'),
        el('h2', {}, 'Highway'), el('p.status', {}, 'The long road out to the next city, past fields, forest, hills or the sea.'), el('button', { onclick: highway }, 'Take me to the highway'),
        el('h2', {}, 'What stands in it'), ...settingRows(settings, (settings.groups().get('City') ?? []).filter((d) => d.type !== 'data')),
      );
    },
  };
}
