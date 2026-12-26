import type { PlaceName } from './soul.ts';

/** What kind of spot a place needs: a shop front, or the pavement of a certain kind of district, or the edge of a park or a square. */
export type Ground = 'shop' | 'shops' | 'water' | 'tall' | 'homes' | 'park' | 'plaza';
export interface PlaceInfo { name: string; about: string; ground: Ground; /** Over the door, and the colours of the sign: board and letters. */ sign?: readonly [text: string, board: string, ink: string] }

/** The places of the fifty. Where they are depends on the city; `findPlaces` in neighbourhood.ts looks for them near the start. */
export const PLACES: Readonly<Record<PlaceName, PlaceInfo>> = {
  rosa: { name: 'Little Rosa', about: 'The café with the crooked sign. Six chairs that do not match.', ground: 'shop', sign: ['Little Rosa', '#7c2f36', '#f4e7cf'] },
  chess: { name: 'The chess table', about: 'Outside the café, a game that has been waiting four years for its next move.', ground: 'shop' },
  flowers: { name: 'June\'s Flowers', about: 'Next to the café. No lilies for people under forty.', ground: 'shop', sign: ['June\'s Flowers', '#e9e4d4', '#3f6b45'] },
  bakery: { name: 'Sayed\'s Bakery', about: 'Bread from a dough that is a hundred and four years old.', ground: 'shop', sign: ['Sayed · Bread', '#f1e6cc', '#7a4a1e'] },
  raj: { name: 'Raj\'s, always open', about: 'Fuses, birthday cards, one canoe. The lock has been broken for nineteen years.', ground: 'shop', sign: ['RAJ\'S · ALWAYS OPEN', '#1f4f7a', '#ffd45e'] },
  barber: { name: 'Clarke, Barber', about: 'Hair and confessions.', ground: 'shop', sign: ['Clarke · Barber', '#20262e', '#e8e2d2'] },
  seam: { name: 'Fatima\'s workshop', about: 'Three hundred colours of thread, sorted by mood.', ground: 'shop', sign: ['F. Sayed · Alterations', '#2f4a6a', '#ecdcb2'] },
  moon: { name: 'The Moon Bar', about: 'Opens at six. Do not ask her to sing.', ground: 'shop', sign: ['The Moon Bar', '#1a1626', '#f2d27a'] },
  garage: { name: 'Campbell\'s Garage', about: 'Three working spanners, and something under a blanket.', ground: 'shop', sign: ['Campbell\'s Garage', '#c8432f', '#fff4e0'] },
  clinic: { name: 'The small clinic', about: 'A vet and a parrot. Around the corner, the night entrance of the hospital.', ground: 'shop', sign: ['Fairchild · Vet', '#dfeee8', '#2d6a5c'] },
  corner: { name: 'The corner', about: 'Where everybody passes sooner or later.', ground: 'shops' },
  wall: { name: 'The painted wall', about: 'A heron, two metres high, looking down at a river nobody can see.', ground: 'shops' },
  stop: { name: 'The bus stop of line 9', about: 'Stop twelve of forty-one.', ground: 'shops' },
  roof: { name: 'The steps under the Roof Society', about: 'Where they stand and look up before they climb up.', ground: 'shops' },
  quay: { name: 'The quay', about: 'Cranes, containers, seals.', ground: 'water' },
  fish: { name: 'Sal\'s fish stall', about: 'You will hear it before you see it.', ground: 'water' },
  jetty: { name: 'The boat sheds', about: 'Something large stands under a tarpaulin.', ground: 'water' },
  rail: { name: 'The harbour railing', about: 'Nineteen steps from the edge.', ground: 'water' },
  tower: { name: 'The doorman\'s tower', about: 'Twenty-eight years, one door.', ground: 'tall' },
  court: { name: 'The courthouse', about: 'Mr Moretti will hold the door.', ground: 'tall' },
  bank: { name: 'The bank', about: 'The clock on it is four minutes fast. Or everybody else is slow.', ground: 'tall' },
  plaza: { name: 'The square', about: 'Steps, somebody on a skateboard, and wax that nobody removes.', ground: 'plaza' },
  piano: { name: 'The piano on the square', about: 'In tune, for the ghost.', ground: 'plaza' },
  park: { name: 'The park', about: 'Rows of people who are absolutely fine.', ground: 'park' },
  pond: { name: 'The bench by the pond', about: 'Three stars.', ground: 'park' },
  school: { name: 'The old school', about: 'Its back wall stands over a spring.', ground: 'homes' },
  maple: { name: 'Maple Street', about: 'White paint and a teacher at the window.', ground: 'homes' },
  cedar: { name: 'Cedar Street', about: 'The crossing with three extra seconds.', ground: 'homes' },
  elm: { name: 'Elm Street', about: 'A very level hedge.', ground: 'homes' },
  home: { name: 'home', about: 'Not at home to visitors.', ground: 'homes' },
};
