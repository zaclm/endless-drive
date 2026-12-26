/** The station model: a name, a genre, a colour and a source. */
export interface Track { name: string; /** Seconds, 0 while unknown. */ duration: number }
export type Source =
  | { type: 'stream'; /** Tried in order until one plays. */ urls: string[] }
  | { type: 'files'; tracks: Track[] };
export interface Station {
  id: string;
  name: string;
  genre: string;
  colour: string;
  source: Source;
  /** True for stations the player added. */
  added?: boolean;
}

const swiss = (name: string): string[] => [`https://stream.srg-ssr.ch/m/${name}/mp3_128`, `https://stream.srg-ssr.ch/m/${name}/aacp_96`];
const uk = (name: string): string[] => [`https://media-ssl.musicradio.com/${name}MP3`, `https://media-ssl.musicradio.com/${name}`];
const paradise = (mix: string): string[] => [`https://stream.radioparadise.com/${mix}-128`, `https://stream.radioparadise.com/${mix}-192`];
const fip = (name: string): string[] => [`https://icecast.radiofrance.fr/${name}-midfi.mp3`, `https://icecast.radiofrance.fr/${name}-hifi.aac`];

const stream = (id: string, name: string, genre: string, colour: string, urls: string[]): Station => ({ id, name, genre, colour, source: { type: 'stream', urls } });

/** Pop, rock and house first, then the rest. `npm run radio:check` shows which are on air. */
export const STARTER_STATIONS: readonly Station[] = [
  stream('swiss-pop', 'Swiss Pop', 'Pop', '#ff5fa2', swiss('rsp')),
  stream('fip-pop', 'FIP Pop', 'Pop', '#ff8a5c', fip('fippop')),
  stream('heart-80s', 'Heart 80s', 'Pop', '#c86bff', uk('Heart80s')),
  stream('rp-rock', 'Radio Paradise Rock', 'Rock', '#e8503a', paradise('rock')),
  stream('fip-rock', 'FIP Rock', 'Rock', '#d9343f', fip('fiprock')),
  stream('rockantenne-classic', 'Rock Antenne Classics', 'Rock', '#e0a03c', ['https://stream.rockantenne.de/classic-perlen/stream/mp3', 'https://stream.rockantenne.de/classic-perlen/stream/aacp']),
  stream('1fm-deephouse', '1.FM Deep House', 'House', '#31c6b7', ['https://strmreg.1.fm/deephouse_mobile_mp3', 'https://strm112.1.fm/deephouse_mobile_mp3']),
  stream('capital-dance', 'Capital Dance', 'House', '#4a8bff', uk('CapitalDance')),
  stream('fip-electro', 'FIP Electro', 'House', '#38d1ff', fip('fipelectro')),
  stream('smooth-chill', 'Smooth Chill', 'Chill', '#7bd45a', uk('Chill')),
  stream('rp-main', 'Radio Paradise', 'Chill', '#59b28c', ['https://stream.radioparadise.com/mp3-128', 'https://stream.radioparadise.com/mp3-192']),
  stream('fip-hiphop', 'FIP Hip-Hop', 'Hip-hop', '#f2c230', fip('fiphiphop')),
  stream('capital-xtra', 'Capital XTRA', 'Hip-hop', '#9a8cff', uk('CapitalXTRANational')),
  stream('swiss-jazz', 'Swiss Jazz', 'Jazz', '#c99a5b', swiss('rsj')),
  stream('fip-jazz', 'FIP Jazz', 'Jazz', '#b07a4a', fip('fipjazz')),
];

const COLOURS = ['#ff5fa2', '#e8503a', '#31c6b7', '#4a8bff', '#7bd45a', '#f2c230', '#9a8cff', '#c99a5b'];
export function colourFor(text: string): string {
  let h = 0;
  for (const ch of text) h = (Math.imul(h, 31) + ch.codePointAt(0)!) >>> 0;
  return COLOURS[h % COLOURS.length]!;
}

/** Reads the player's saved stations, dropping anything damaged. */
export function parseStations(json: string): Station[] {
  try {
    const list: unknown = JSON.parse(json);
    if (!Array.isArray(list)) return [];
    return list.flatMap((s: Partial<Station> | null) => {
      const source = s?.source;
      if (!s || typeof s.id !== 'string' || typeof s.name !== 'string' || source?.type !== 'stream' || !Array.isArray(source.urls)) return [];
      const urls = source.urls.filter((u) => typeof u === 'string' && /^https?:\/\//.test(u));
      if (!urls.length) return [];
      return [{ id: s.id, name: s.name, genre: typeof s.genre === 'string' ? s.genre : 'Radio', colour: /^#[0-9a-f]{6}$/i.test(s.colour ?? '') ? s.colour! : colourFor(s.name), source: { type: 'stream' as const, urls }, added: true }];
    });
  } catch { return []; }
}

export function parseIds(json: string): string[] {
  try {
    const list: unknown = JSON.parse(json);
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
  } catch { return []; }
}

export const AUDIO_FILE = /\.(mp3|m4a|aac|ogg|oga|opus|flac|wav)$/i;
/** "03 - Artist - Song.mp3" becomes "Artist - Song". */
export const trackName = (file: string): string =>
  file.replace(/^.*[\\/]/, '').replace(AUDIO_FILE, '').replace(/^\d{1,3}\s*[-._)]\s*/, '').replace(/_/g, ' ').trim() || file;
