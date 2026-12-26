/** What a person with a story is made of. Plain data; see design/people/README.md for how it was meant. */

/** How they are built, in the words of art/figures.py. */
export interface Figure {
  sex: 'm' | 'f'; w?: number; belly?: number; old?: number; seed?: number;
  hair?: string; beard?: string; hat?: string; glasses?: string; top: string; legs?: string; shoes?: string; extra?: readonly string[];
}
/** Colours by part. Anything left out gets a plain one. */
export interface Ink { skin: number; hair: number; coat: number; trousers?: number; shirt?: number; shoe?: number; bag?: number; hat?: number; trim?: number; iris?: number }
/** What somebody does at a place. */
export type Doing = 'stand' | 'sit' | 'work' | 'lean' | 'look' | 'stroll' | 'in';
/** From this hour on: where they are and what they do there. `in` means behind a door, out of sight. */
export type Hour = readonly [from: number, place: PlaceName, doing: Doing];
export type PlaceName =
  | 'rosa' | 'flowers' | 'chess' | 'bakery' | 'raj' | 'barber' | 'moon' | 'garage' | 'clinic' | 'seam'
  | 'quay' | 'fish' | 'jetty' | 'rail' | 'tower' | 'court' | 'bank' | 'plaza' | 'piano' | 'stop'
  | 'park' | 'pond' | 'school' | 'wall' | 'corner' | 'maple' | 'cedar' | 'elm' | 'roof' | 'home';

export interface Soul {
  id: string; name: string; age: number; work: string;
  figure: Figure; ink: Ink; /** Shares: worn denim, and the cloth of the coat (0 plain, 1 striped, 2 checked). */ wear?: readonly [denim: number, cloth: number]; /** Against the usual height. */ size?: number;
  /** 0..1: how warm to strangers, how talkative, how easily startled. */
  temper: readonly [warm: number, talk: number, nerve: number];
  /** Where they come from, what they want, what they keep to themselves, and how they move and speak. */
  past: string; wants: string; hides: string; manner: string;
  day: readonly Hour[];
  /** What they are to each other. */
  ties: Readonly<Record<string, string>>;
  /** First words to the player, words for a face they know, and their story in their own words, told a piece at a time. */
  hello: string; again: readonly string[]; tells: readonly string[];
  /** What they say about others, and about the way somebody drives, the weather and the hour. */
  about: Readonly<Record<string, string>>;
  honk: string; fast: string; rain: string; night: string; bye: string;
}
