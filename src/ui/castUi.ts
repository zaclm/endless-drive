import type { CastWorld } from '../game/castWorld.ts';
import { CAST, CIRCLES, soul } from '../sim/cast/cast.ts';
import { PLACES } from '../sim/cast/places.ts';
import { Talk } from '../sim/cast/talk.ts';
import { whereabouts, type Actor } from '../sim/cast/town.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import { clockText } from '../sim/weather/sky.ts';
import { el } from './dom.ts';
import { settingRows, type MenuPage } from './menu.ts';

const first = (a: Actor) => a.soul.name.split(' ')[0]!;

/** What people say, on the screen: names over heads, talks you overhear, and the talk with you. */
export class CastUi {
  talk: Talk | null = null;
  /** Who you are talking to, or could be. */
  with: Actor | null = null;
  private world: CastWorld;
  private settings: SettingsRegistry;
  private tags = el('div.tags', { 'aria-hidden': 'true' });
  private lines = el('div.overheard', { 'aria-live': 'polite' });
  private ask = el('button.ask', { hidden: true, onclick: () => this.press() });
  private card = el('section.talk', { hidden: true, 'aria-label': 'Talk' });
  private pool = new Map<number, HTMLElement>();
  private mark = 0;
  private shown = '';
  /** Name of the talk key as the player has set it. */
  key: () => string = () => 'T';

  constructor(ui: HTMLElement, world: CastWorld, settings: SettingsRegistry) {
    this.world = world;
    this.settings = settings;
    ui.append(this.tags, this.lines, this.ask, this.card);
    addEventListener('keydown', (e) => {
      const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
      if (n && this.talk && !e.repeat && !this.blocked()) this.choose(Number(n[1]) - 1);
    });
  }
  /** True while a menu lies over the game. */
  blocked: () => boolean = () => false;

  /** The talk button: start, or take the marked reply. True if it did something. */
  press(): boolean {
    const { town } = this.world;
    if (!town) return false;
    if (this.talk) { this.choose(this.mark); return true; }
    const a = town.beside();
    if (!a) return false;
    town.attend(a);
    this.with = a;
    this.talk = new Talk(a.soul, this.world.memory, { rain: town.rain, dark: town.dark });
    this.mark = 0;
    this.render();
    return true;
  }
  /** Moves the mark, for a controller. False when there is no talk. */
  move(by: number): boolean {
    if (!this.talk) return false;
    const n = this.talk.replies.length || 1;
    this.mark = (this.mark + by + n) % n;
    this.render();
    return true;
  }
  choose(k: number): void {
    const { talk } = this, { town } = this.world;
    if (!talk || !town || !this.with) return;
    if (talk.over) return this.leave();
    if (!talk.replies[k]) return;
    talk.choose(k);
    this.mark = 0;
    this.render();
    if (talk.over) { const said = talk; setTimeout(() => { if (this.talk === said) this.leave(); }, 2600); }
  }
  leave(): void {
    if (this.with) { this.with.says = null; this.world.town?.release(this.with); }
    this.talk = this.with = null;
    this.card.hidden = true;
  }
  private render(): void {
    const { talk } = this;
    if (!talk) return;
    const { who } = talk;
    this.card.hidden = false;
    this.card.replaceChildren(
      el('header', {}, el('b', {}, who.name), el('span', {}, who.work)),
      el('p', {}, talk.text),
      el('div.replies', {}, ...talk.replies.map((r, k) => el('button', { onclick: () => this.choose(k), 'data-mark': k === this.mark, tabIndex: -1 }, el('kbd', {}, String(k + 1)), r.kind === 'word' ? `“${r.label}”` : r.label))),
    );
    // They speak with their hands as long as it takes to read.
    this.with!.says = { text: talk.text, until: this.world.town!.time + 1 + talk.text.length * 0.045 };
  }

  /** Once per picture. `project` turns a place in the world into one on the screen, or null when it is out of view. */
  update(project: (x: number, y: number, z: number) => { x: number; y: number } | null, hidden: boolean): void {
    const { town, memory } = this.world, { settings } = this;
    this.tags.hidden = this.lines.hidden = hidden || !town;
    if (!town || hidden) { this.ask.hidden = true; this.card.hidden = true; if (!town && this.talk) this.talk = this.with = null; return; }
    if (this.talk && this.with) {
      this.card.hidden = false;
      // Drive on whenever you like; they are used to people in cars.
      if (town.distance(this.with) > 15 || !this.with.out) this.leave();
    }
    const near = this.talk ? null : town.beside(), label = near ? `Talk to ${memory.met[near.soul.id] ? first(near) : 'them'}` : '';
    this.ask.hidden = !near;
    if (near && this.shownAsk !== label) { this.shownAsk = label; this.ask.replaceChildren(el('kbd', {}, this.key()), label); }
    // Names float over people you know, and over whoever is speaking.
    const names = settings.bool('cast.names'), used = new Set<number>();
    for (const a of town.actors) {
      const d = town.distance(a);
      if (d > 34 || a === this.with || !(a.says || a === near || (names && memory.met[a.soul.id]))) continue;
      const at = project(a.x, 2.02 * (a.soul.size ?? 1) - 0.42 * a.sit, a.z);
      if (!at) continue;
      used.add(a.k);
      let tag = this.pool.get(a.k);
      if (!tag) { this.pool.set(a.k, (tag = el('span'))); this.tags.append(tag); }
      const name = memory.met[a.soul.id] || a.says ? first(a) : '';
      if (tag.textContent !== name) tag.textContent = name;
      tag.hidden = false;
      tag.classList.toggle('near', a === near);
      tag.classList.toggle('speaks', a.says !== null);
      tag.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -100%)`;
      tag.style.opacity = String(Math.min(1, (34 - d) / 8));
    }
    for (const [k, tag] of this.pool) if (!used.has(k)) tag.hidden = true;
    // Words in the air, close enough to be heard.
    const heard = settings.bool('cast.lines') && !this.talk ? town.actors.filter((a) => a.says && a.with !== 'player' && town.distance(a) < 26).sort((a, b) => town.distance(a) - town.distance(b)).slice(0, 2) : [];
    const text = heard.map((a) => `${a.k}:${a.says!.text}`).join('|');
    if (text !== this.shown) { this.shown = text; this.lines.replaceChildren(...heard.map((a) => el('p', {}, el('b', {}, first(a)), a.says!.text))); }
  }
  private shownAsk = '';
}

/** Who you have met, in your own notebook. */
export function castPage(world: CastWorld, settings: SettingsRegistry, hour: () => number, enter: () => void): MenuPage {
  return {
    title: 'Neighbourhood',
    render(body) {
      const { memory } = world, rows = () => settingRows(settings, (settings.groups().get('Neighbourhood') ?? []).filter((d) => d.type !== 'data' && d.id !== 'cast.on'));
      body.append(el('h2', {}, 'The Neighbourhood'), el('p.status', {}, 'Fifty people who live around the start of every city. Stop beside one of them and talk, or just listen. They get on with their lives either way.'));
      if (!world.on) body.append(el('button.primary', { onclick: enter }, 'Go there'));
      for (const c of CIRCLES) {
        const known = c.people.filter((s) => memory.met[s.id]);
        if (!known.length) continue;
        body.append(el('h2', {}, c.name), ...known.map((s) => {
          const m = memory.met[s.id]!, [, place, doing] = whereabouts(s.day, hour());
          return el('details.person', {}, el('summary', {}, el('b', {}, s.name), el('span', {}, s.work), el('small', {}, doing === 'in' ? 'At home now' : `Now: ${PLACES[place].name}`)),
            ...s.tells.slice(0, m.told).map((t) => el('p', {}, `“${t}”`)),
            ...m.about.map((id) => el('p.aside', {}, `On ${soul(id).name.split(' ')[0]}: “${s.about[id]}”`)),
            el('small', {}, s.day.filter((d) => d[2] !== 'in').map((d) => `${clockText(d[0])} ${PLACES[d[1]].name}`).join(' · ')));
        }));
      }
      if (!CAST.some((s) => memory.met[s.id])) body.append(el('p.status', {}, 'You have not met anybody yet. Little Rosa is a good place to begin.'));
      body.append(el('h2', {}, 'How it works'), ...rows());
      if (Object.keys(memory.met).length) {
        const forget = el('button.quiet', { onclick: () => { if (forget.dataset.sure) { memory.clear(); body.replaceChildren(); this.render(body); } else { forget.dataset.sure = '1'; forget.textContent = 'Sure? They will all be strangers again.'; } } }, 'Meet everybody anew');
        body.append(forget);
      }
    },
  };
}
