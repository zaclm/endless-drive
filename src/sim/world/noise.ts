/** Integer hash of a seed and up to three whole numbers. Uses 32-bit maths only, so it ports exactly. */
export function hash(seed: number, a: number, b = 0, c = 0): number {
  let h = (seed ^ 0x9e3779b9) | 0;
  for (const v of [a, b, c]) {
    h = Math.imul(h ^ (v | 0), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return h >>> 0;
}
export const hash01 = (seed: number, a: number, b = 0, c = 0): number => hash(seed, a, b, c) / 4294967296;

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Smooth gradient noise, about -0.7..0.7, one bump per unit. */
export function noise2(seed: number, x: number, y: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const g = (ix: number, iy: number, dx: number, dy: number): number => {
    const a = hash01(seed, ix, iy) * Math.PI * 2;
    return Math.cos(a) * dx + Math.sin(a) * dy;
  };
  const u = fade(fx), v = fade(fy);
  const top = g(x0, y0, fx, fy) * (1 - u) + g(x0 + 1, y0, fx - 1, fy) * u;
  const bottom = g(x0, y0 + 1, fx, fy - 1) * (1 - u) + g(x0 + 1, y0 + 1, fx - 1, fy - 1) * u;
  return top * (1 - v) + bottom * v;
}

/** Turns any text into a seed number, so a city can be called "K7QF2M" or "zac". */
export function seedFromText(text: string): number {
  let h = 0x811c9dc5;
  for (const ch of normaliseSeed(text)) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193);
  return hash(h, 1);
}
export const normaliseSeed = (text: string): string => text.trim().toUpperCase().slice(0, 24);
