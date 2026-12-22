export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Frame-rate independent smoothing factor: how far to move towards a target in `dt` at `rate` per second. */
export const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
export const approach = (value: number, target: number, maxStep: number): number =>
  value < target ? Math.min(target, value + maxStep) : Math.max(target, value - maxStep);
export const wrapAngle = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
