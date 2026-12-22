import type { Radio } from '../game/radio.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import type { Found } from '../sim/radio/directory.ts';
import type { Station } from '../sim/radio/stations.ts';
import { el } from './dom.ts';
import { settingRows, type MenuPage } from './menu.ts';

/** Stations, favourites, My Music folders and the station search. */
export function radioPage(radio: Radio, settings: SettingsRegistry): MenuPage {
  return {
    title: 'Radio',
    render(body) {
      const defs = settings.groups().get('Radio')!.filter((d) => d.type !== 'data');
      const list = el('div.stations'), music = el('div.stations'), results = el('div.stations'), note = el('p.status', { role: 'status' }), musicNote = el('p.status', { role: 'status' });
      let found: Found[] = [];
      let searching = 0;

      const row = (s: Station, extra: (Node | null)[] = []) => {
        const live = radio.tuner.current === s.id && radio.tuner.status !== 'off';
        const favourite = radio.favourites.includes(s.id);
        const dead = (radio.tuner.dead.get(s.id) ?? 0) > performance.now();
        return el('div.station', { 'aria-current': live ? 'true' : 'false' },
          el('button.star', { 'aria-pressed': favourite ? 'true' : 'false', 'aria-label': `Favourite ${s.name}`, onclick: () => radio.toggleFavourite(s.id) }, favourite ? '★' : '☆'),
          el('button.tune-in', { onclick: () => radio.tune(s.id) }, dot(s.colour), el('span', {}, s.name), el('small', {}, dead ? 'Off air' : live ? { tuning: 'Tuning…', playing: 'On air', nosignal: 'No signal', off: '' }[radio.tuner.status] : s.genre)),
          ...extra);
      };
      const removeButton = (s: { id: string; name: string }) => el('button.star', { 'aria-label': `Remove ${s.name}`, onclick: () => radio.remove(s.id) }, '✕');

      const draw = () => {
        const all = radio.stations();
        list.replaceChildren(...all.filter((s) => s.source.type === 'stream').map((s) => row(s, [s.added ? removeButton(s) : null])));
        music.replaceChildren(...radio.folders.map((f) => {
          const s = all.find((x) => x.id === f.id);
          if (s) return row(s, [removeButton(f)]);
          return el('div.station', {}, el('button.tune-in', { onclick: () => void radio.unlockFolder(f.id) }, dot('#666'), el('span', {}, f.name), el('small', {}, 'Click to allow this folder again')), removeButton(f));
        }));
        results.replaceChildren(...found.map((f) => el('div.station', {},
          el('button.tune-in', { onclick: () => radio.add(f) }, dot(f.station.colour), el('span', {}, f.station.name), el('small', {}, f.detail)),
          el('button', { disabled: !!radio.station(f.station.id), onclick: () => radio.add(f) }, radio.station(f.station.id) ? 'Added' : 'Add'))));
      };

      const input = el('input', { type: 'search', id: 'station-search', placeholder: 'Name or genre, such as deep house', autocomplete: 'off' });
      const search = async (e: Event) => {
        e.preventDefault();
        if (!input.value.trim()) return;
        const mine = ++searching;
        note.textContent = 'Searching…';
        found = [];
        draw();
        try {
          const answer = await radio.search(input.value);
          if (mine !== searching) return;
          found = answer;
          note.textContent = found.length ? 'Click a station to add it and listen.' : 'Nothing found. Try a shorter word.';
        } catch {
          if (mine === searching) note.textContent = 'The station directory did not answer. Check the internet connection and try again.';
        }
        draw();
      };
      const addFolder = async () => {
        musicNote.textContent = '';
        const result = await radio.addFolder().catch(() => 'failed' as const);
        musicNote.textContent = { added: '', cancelled: '', empty: 'No music files found in that folder.', failed: 'That folder could not be opened.' }[result];
      };

      body.append(
        ...settingRows(settings, defs),
        el('h2', {}, 'My Music'), music, el('button', { onclick: () => void addFolder() }, 'Add a music folder'), musicNote,
        el('h2', {}, el('label', { for: 'station-search' }, 'Find more stations')),
        el('form.inline', { onsubmit: search }, input, el('button', { type: 'submit' }, 'Search')), note, results,
        el('h2', {}, 'Stations'), list,
      );
      draw();
      radio.onChange.push(draw);
      return () => { radio.onChange.splice(radio.onChange.indexOf(draw), 1); };
    },
  };
}

function dot(colour: string): HTMLElement {
  const d = el('i.dot');
  d.style.background = colour;
  return d;
}
