import { colourFor, type Station } from './stations.ts';

/**
 * Radio Browser, the public station directory (https://api.radio-browser.info).
 * Any server answers the same questions; `SERVER_LIST` names the ones running now.
 */
export const SERVER_LIST = 'https://all.api.radio-browser.info/json/servers';
export const KNOWN_SERVERS = ['de1.api.radio-browser.info', 'de2.api.radio-browser.info', 'fi1.api.radio-browser.info', 'nl1.api.radio-browser.info'];

export function parseServers(data: unknown): string[] {
  if (!Array.isArray(data)) return [];
  const names = data.map((s: { name?: unknown } | null) => s?.name).filter((n): n is string => typeof n === 'string' && /^[a-z0-9.-]+\.radio-browser\.info$/i.test(n));
  return [...new Set(names)];
}

export function searchUrl(server: string, text: string, by: 'name' | 'tag', limit = 40): string {
  const q = new URLSearchParams({ [by]: text.trim(), hidebroken: 'true', is_https: 'true', order: 'clickcount', reverse: 'true', limit: String(limit) });
  return `https://${server}/json/stations/search?${q}`;
}
/** Tells the directory a station was listened to, which is how it ranks them. */
export const clickUrl = (server: string, uuid: string): string => `https://${server}/json/url/${encodeURIComponent(uuid)}`;

export interface Found { station: Station; detail: string; uuid: string }

/** Keeps stations a browser can play: secure address, plain stream, common sound format. */
export function parseSearch(data: unknown): Found[] {
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  return data.flatMap((raw: Record<string, unknown> | null) => {
    const str = (k: string) => (typeof raw?.[k] === 'string' ? (raw[k] as string).trim() : '');
    const uuid = str('stationuuid'), name = str('name').replace(/\s+/g, ' ').slice(0, 60);
    const urls = [...new Set([str('url_resolved'), str('url')])].filter((u) => u.startsWith('https://'));
    const codec = str('codec').toUpperCase();
    if (!raw || !uuid || !name || !urls.length || raw.hls === 1 || raw.lastcheckok === 0 || !/MP3|AAC|OGG|OPUS|FLAC|UNKNOWN|^$/.test(codec) || seen.has(urls[0]!)) return [];
    seen.add(urls[0]!);
    const tag = str('tags').split(',')[0]?.trim() ?? '';
    const genre = tag ? tag[0]!.toUpperCase() + tag.slice(1, 24) : 'Radio';
    const bitrate = typeof raw.bitrate === 'number' && raw.bitrate > 0 ? `${raw.bitrate} kbps` : '';
    return [{
      uuid, detail: [genre, str('countrycode'), bitrate].filter(Boolean).join(' · '),
      station: { id: `rb-${uuid}`, name, genre, colour: colourFor(name), source: { type: 'stream' as const, urls }, added: true },
    }];
  });
}
