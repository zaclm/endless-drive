/** What the fifty remember about the player. Plain data that is kept between visits. */
export interface Met { /** Meetings so far. */ times: number; /** How much of their story they have told. */ told: number; /** About whom they have said something. */ about: string[]; /** When they last told a piece, in minutes of driving. */ last: number }

export class Memory {
  met: Record<string, Met> = {};
  /** Words passed on: 1 said, 2 and the one they came from has spoken about it. */
  words: Record<string, 1 | 2> = {};
  /** Talks overheard, the latest at the end. */
  heard: string[] = [];
  /** Minutes spent in the town, over all visits. */
  minutes = 0;
  /** Called after every change worth keeping. */
  onChange: () => void = () => {};

  constructor(text = '') {
    try {
      const d = JSON.parse(text || '{}') as Partial<Memory>;
      for (const [id, m] of Object.entries(d.met ?? {})) if (m && typeof m.times === 'number') this.met[id] = { times: m.times, told: Math.max(0, Math.min(4, Number(m.told) || 0)), about: Array.isArray(m.about) ? m.about.filter((x) => typeof x === 'string') : [], last: Number(m.last) || -99 };
      for (const [id, n] of Object.entries(d.words ?? {})) if (n === 1 || n === 2) this.words[id] = n;
      if (Array.isArray(d.heard)) this.heard = d.heard.filter((x) => typeof x === 'string');
      this.minutes = Number(d.minutes) || 0;
    } catch { /* Written by hand or cut off: they simply start as strangers. */ }
  }
  save(): string { const { met, words, heard, minutes } = this; return JSON.stringify({ met, words, heard, minutes: Math.round(minutes * 10) / 10 }); }
  hear(id: string): void { this.heard = [...this.heard.filter((x) => x !== id), id]; this.onChange(); }
  /** They forget the player. */
  clear(): void { this.met = {}; this.words = {}; this.heard = []; this.onChange(); }
}
