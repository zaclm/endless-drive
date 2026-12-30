import type { Part } from './city.ts';

/** Light that falls out of a shop window onto the pavement. Metres, and colours ready for lighting. */
export interface ShopLight { x: number; z: number; reach: number; height: number; colour: readonly [number, number, number] }

const APART = 6.5, OUT = 1.4;
/** Lamps in shops: warm white, amber, neutral, and now and then something cooler. */
const TINTS = [[1, 0.82, 0.58], [1, 0.72, 0.42], [1, 0.9, 0.74], [0.86, 0.95, 1]] as const;

/** One light for every few metres of shop front, all round the house, but not where a neighbour stands in the way. */
export function shopLights(parts: readonly Part[]): ShopLight[] {
  const out: ShopLight[] = [], ground = parts.filter((p) => p.y < 1 && p.h > 2 && p.detail < 2);
  const inside = (x: number, z: number, but: Part) => ground.some((p) => {
    if (p === but) return false;
    const dx = x - p.x, dz = z - p.z, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    return Math.abs(dx * c - dz * s) < p.w / 2 + 0.2 && Math.abs(dx * s + dz * c) < p.d / 2 + 0.2;
  });
  for (const p of ground) {
    if (!p.shop) continue;
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    for (let side = 0; side < 4; side++) {
      const along = side % 2 ? p.d : p.w, deep = (side % 2 ? p.w : p.d) / 2 + OUT, n = Math.max(1, Math.round(along / APART));
      for (let k = 0; k < n; k++) {
        const a = ((k + 0.5) / n - 0.5) * along, u = side === 0 ? a : side === 1 ? deep : side === 2 ? -a : -deep, v = side === 0 ? deep : side === 1 ? a : side === 2 ? -deep : -a;
        const x = p.x + u * c + v * s, z = p.z - u * s + v * c, luck = (Math.sin((p.seed * 57.3 + side * 7.1 + k) * 12.9898) * 43758.5453) % 1, pick = luck - Math.floor(luck);
        // One window in eight stays dark, like the ones in the picture of the front.
        if (pick > 0.88 || inside(x, z, p)) continue;
        const bright = 0.7 + 0.5 * ((pick * 7.7) % 1), t = TINTS[Math.floor(((pick * 3.3) % 1) * TINTS.length)]!;
        out.push({ x, z, reach: 9, height: 2.3, colour: [t[0] * bright, t[1] * bright, t[2] * bright] });
      }
    }
  }
  return out;
}
