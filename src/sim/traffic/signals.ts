/** Traffic light cycles. Worked out from the time alone, so every light in the world is always right. */
import { hash } from '../world/noise.ts';
import type { Axis, RoadMap } from '../world/roads.ts';

export type Light = 'red' | 'yellow' | 'green';
const CLEAR = 2;
/** Faster roads need a longer warning. */
const YELLOW = { street: 3, avenue: 4, highway: 5 } as const;
const GREEN = { street: 13, avenue: 20, highway: 28 } as const;

/** What the lights show for traffic along an axis at a junction, and for how long still. */
export function lightAt(map: RoadMap, i: number, j: number, axis: Axis, time: number): { light: Light; left: number } {
  const a = map.lineClass(0, i), b = map.lineClass(1, j), g0 = GREEN[a], g1 = GREEN[b], half = g0 + YELLOW[a] + CLEAR, cycle = half + g1 + YELLOW[b] + CLEAR;
  const t = (((time + (hash(map.seed, 71, i, j) % 1000) * 0.001 * cycle) % cycle) + cycle) % cycle;
  const mine = axis === 0 ? t : (t - half + cycle) % cycle, green = axis === 0 ? g0 : g1, yellow = YELLOW[axis === 0 ? a : b];
  if (mine < green) return { light: 'green', left: green - mine };
  if (mine < green + yellow) return { light: 'yellow', left: green + yellow - mine };
  return { light: 'red', left: cycle - mine };
}
/** Lens numbers used by the models: 2 red, 3 yellow, 4 green. */
export const LENS: Record<Light, number> = { red: 2, yellow: 3, green: 4 };
