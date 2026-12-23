/** Which kind of place each spot is. Slow noise over plan coordinates, so areas are several blocks wide. */
import type { Character } from './country.ts';
import { hash01, noise2 } from './noise.ts';

export type District = 'downtown' | 'midrise' | 'residential' | 'industrial' | 'waterfront' | 'country';
/** The kinds of city district. Open country is not one of them. */
export const DISTRICTS: readonly District[] = ['downtown', 'midrise', 'residential', 'industrial', 'waterfront'];

export interface Place {
  district: District;
  /** 0 at the edge of the suburbs, 1 in the very middle of downtown. */
  density: number;
}

/** `shift` makes a spot more (or less) central than the noise says; the character of a city moves the borders between districts. */
export function placeAt(seed: number, u: number, v: number, shift = 0, character: Character = 'classic'): Place {
  const core = shift + noise2(seed ^ 0x1d3f, u / 1500, v / 1500) + 0.22 * noise2(seed ^ 0x2e41, u / 420, v / 420);
  const work = noise2(seed ^ 0x3b57, u / 1150, v / 1150);
  const water = noise2(seed ^ 0x4c6b, u / 1300, v / 1300);
  const density = Math.min(1, Math.max(0, (core + 0.12) / 0.6));
  if (water > (character === 'harbour' ? 0.12 : character === 'sunny' ? 0.22 : 0.3) && core < 0.3) return { district: 'waterfront', density };
  if (core > 0.2) return { district: 'downtown', density };
  if (core > 0.02) return { district: 'midrise', density };
  return { district: work > (character === 'harbour' || character === 'brick' ? -0.02 : character === 'sunny' ? 0.18 : 0.06) ? 'industrial' : 'residential', density };
}

export const STREET_NAMES: readonly string[] = [
  'MAPLE', 'CEDAR', 'OAK', 'PINE', 'ELM', 'WALNUT', 'WILLOW', 'BIRCH', 'LAUREL', 'ASPEN', 'HARBOR', 'MARKET', 'UNION', 'GRAND', 'LINCOLN', 'MADISON',
  'FRANKLIN', 'MONROE', 'JEFFERSON', 'HUDSON', 'MERCER', 'SPRING', 'CANAL', 'BROOME', 'ORCHARD', 'PEARL', 'WATER', 'FRONT', 'BRIDGE', 'MILL', 'RIVER', 'LAKE',
  'HILL', 'PARK', 'SUNSET', 'MOON', 'STAR', 'AURORA', 'VALENCIA', 'MISSION', 'CASTRO', 'FOLSOM', 'BRYANT', 'HARRISON', 'COLUMBUS', 'PACIFIC', 'ATLANTIC', 'OCEAN',
  'BAY', 'BEACH', 'SHORE', 'PALM', 'VINE', 'ROSE', 'IRIS', 'VIOLET', 'AMBER', 'SILVER', 'COPPER', 'IRON', 'FOUNDRY', 'STATION', 'DEPOT', 'GARDEN',
];
export const streetName = (seed: number, axis: 0 | 1, line: number): number => Math.floor(hash01(seed, 31, axis, line) * STREET_NAMES.length);
