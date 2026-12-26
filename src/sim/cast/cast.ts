import { CAFE } from './cafe.ts';
import { DOWNTOWN } from './downtown.ts';
import { HARBOUR } from './harbour.ts';
import { HOMES } from './homes.ts';
import { NIGHTS } from './nights.ts';
import type { Soul } from './soul.ts';

/** The five circles they move in. */
export const CIRCLES: readonly { id: string; name: string; about: string; people: readonly Soul[] }[] = [
  { id: 'cafe', name: 'The café corner', about: 'Little Rosa and everybody who drinks their coffee there.', people: CAFE },
  { id: 'harbour', name: 'The harbour', about: 'Boats, cranes, fish, one seal, and nine years of silence.', people: HARBOUR },
  { id: 'downtown', name: 'Downtown', about: 'The people of the towers and the square, and what they do when nobody looks.', people: DOWNTOWN },
  { id: 'homes', name: 'Maple, Cedar and Elm', about: 'Neighbours, families, a hedge.', people: HOMES },
  { id: 'nights', name: 'The late hours', about: 'Those who are awake at four, and one who arrived today.', people: NIGHTS },
];
/** All fifty, always in this order. */
export const CAST: readonly Soul[] = CIRCLES.flatMap((c) => c.people);
export const soul = (id: string): Soul => CAST.find((s) => s.id === id)!;
