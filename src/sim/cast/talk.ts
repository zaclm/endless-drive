/** A talk between the player and one of the fifty: what they say, and what can be said back. */
import { soul } from './cast.ts';
import { WORDS, type Word } from './chats.ts';
import type { Memory, Met } from './memory.ts';
import type { Soul } from './soul.ts';

export type Reply = { kind: 'tell' | 'bye'; label: string } | { kind: 'about'; label: string; id: string } | { kind: 'word'; label: string; word: Word };
/** Minutes before they go on with their story. Good stories take more than one visit. */
export const PAUSE = 1.5;

export class Talk {
  readonly who: Soul;
  text = '';
  replies: Reply[] = [];
  over = false;
  /** Spoken by the player a moment ago. */
  said = '';
  private memory: Memory;
  private met: Met;
  private toldNow = false;

  constructor(who: Soul, memory: Memory, at: { rain: number; dark: boolean }) {
    this.who = who;
    this.memory = memory;
    const known = memory.met[who.id];
    this.met = memory.met[who.id] = known ?? { times: 0, told: 0, about: [], last: -99 };
    const n = this.met.times++, back = WORDS.find((w) => w.from === who.id && memory.words[w.id] === 1);
    if (back) { memory.words[back.id] = 2; this.text = back.back; }
    else if (!known) this.text = who.hello;
    // The weather and the hour are worth a word, but not every time.
    else if (at.rain > 0.3 && n % 2 === 1) this.text = who.rain;
    else if (at.dark && n % 3 === 1) this.text = who.night;
    else this.text = who.again[(n - 1) % who.again.length]!;
    this.offer();
    memory.onChange();
  }

  /** Has the player heard enough from somebody to mention this? */
  static ready(w: Word, memory: Memory): boolean { return !memory.words[w.id] && (memory.met[w.from]?.told ?? 0) >= w.needs; }

  private offer(): void {
    const { who, met, memory } = this, out: Reply[] = [];
    for (const w of WORDS) if (w.to === who.id && Talk.ready(w, memory)) out.push({ kind: 'word', word: w, label: w.say });
    if (met.told < who.tells.length && !this.toldNow && memory.minutes - met.last >= PAUSE) out.push({ kind: 'tell', label: ['What do you do here?', 'Tell me more.', 'And then?', 'What is on your mind?'][met.told]! });
    const next = Object.keys(who.about).find((id) => !met.about.includes(id)) ?? Object.keys(who.about)[met.times % Object.keys(who.about).length]!;
    if (!this.asked.has(next)) out.push({ kind: 'about', id: next, label: `${memory.met[next] ? 'How is' : 'Who is'} ${soul(next).name.split(' ')[0]}?` });
    out.push({ kind: 'bye', label: 'See you.' });
    this.replies = out;
  }
  private asked = new Set<string>();

  choose(k: number): void {
    const r = this.replies[k];
    if (!r || this.over) return;
    const { who, met, memory } = this;
    this.said = r.label;
    if (r.kind === 'bye') { this.text = who.bye; this.replies = []; this.over = true; }
    else {
      if (r.kind === 'tell') { this.text = who.tells[met.told++]!; met.last = memory.minutes; this.toldNow = true; }
      else if (r.kind === 'word') { this.text = r.word.answer; memory.words[r.word.id] = 1; }
      else if (r.kind === 'about') { this.text = who.about[r.id]!; this.asked.add(r.id); if (!met.about.includes(r.id)) met.about.push(r.id); }
      this.offer();
    }
    memory.onChange();
  }
}
