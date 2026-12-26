import { clamp } from '../core/maths.ts';

/** Every action is read as 0..1, whether it comes from a key, a button, a stick or a pedal. */
export const ACTIONS = [
  { id: 'steerLeft', label: 'Steer left' },
  { id: 'steerRight', label: 'Steer right' },
  { id: 'throttle', label: 'Accelerate' },
  { id: 'brake', label: 'Brake / reverse' },
  { id: 'handbrake', label: 'Handbrake' },
  { id: 'camera', label: 'Change camera' },
  { id: 'headlights', label: 'Headlights' },
  { id: 'cruise', label: 'Cruise control' },
  { id: 'horn', label: 'Horn' },
  { id: 'blinkLeft', label: 'Indicate left' },
  { id: 'blinkRight', label: 'Indicate right' },
  { id: 'talk', label: 'Talk to somebody' },
  { id: 'photo', label: 'Photo mode' },
  { id: 'reset', label: 'Back onto the road' },
  { id: 'radioNext', label: 'Next station' },
  { id: 'radioPrev', label: 'Previous station' },
  { id: 'radioUp', label: 'Radio louder' },
  { id: 'radioDown', label: 'Radio quieter' },
  { id: 'radioFavourite', label: 'Favourite this station' },
  { id: 'radioPower', label: 'Radio on or off' },
  { id: 'pause', label: 'Pause menu' },
] as const;
export type ActionId = (typeof ACTIONS)[number]['id'];

export type PadBinding =
  | { kind: 'button'; index: number; pad?: string }
  /** `rest` is the raw value when untouched, `full` when fully pressed. Handles inverted and combined pedals. */
  | { kind: 'axis'; index: number; rest: number; full: number; pad?: string };

export type KeyBindings = Partial<Record<ActionId, string[]>>;
export type PadBindings = Partial<Record<ActionId, PadBinding>>;
export interface Bindings { keyboard: KeyBindings; controller: PadBindings; wheel: PadBindings }
export type PadProfile = 'controller' | 'wheel';

/** The part of the browser's Gamepad object the rules need. */
export interface PadState { id: string; mapping: string; axes: readonly number[]; buttons: readonly number[] }

const axis = (index: number, full: number, rest = 0): PadBinding => ({ kind: 'axis', index, rest, full });
const button = (index: number): PadBinding => ({ kind: 'button', index });

export const DEFAULT_BINDINGS: Bindings = {
  keyboard: {
    steerLeft: ['KeyA', 'ArrowLeft'], steerRight: ['KeyD', 'ArrowRight'],
    throttle: ['KeyW', 'ArrowUp'], brake: ['KeyS', 'ArrowDown'], handbrake: ['Space'],
    camera: ['KeyC'], headlights: ['KeyL'], reset: ['KeyR'], pause: ['Escape'],
    radioNext: ['KeyE'], radioPrev: ['KeyQ'], radioUp: ['Equal', 'NumpadAdd'], radioDown: ['Minus', 'NumpadSubtract'],
    radioFavourite: ['KeyF'], radioPower: ['KeyM'],
    cruise: ['KeyX'], horn: ['KeyH'], blinkLeft: ['Comma'], blinkRight: ['Period'], photo: ['KeyP'], talk: ['KeyT'],
  },
  // Standard gamepad layout: 7 = RT, 6 = LT, 0 = A, 3 = Y, 2 = X, 8 = View, 9 = Menu, 4 = LB, 5 = RB, 1 = B, 10 and 11 = sticks pressed, 12 to 15 = D-pad
  controller: {
    steerLeft: axis(0, -1), steerRight: axis(0, 1), throttle: button(7), brake: button(6),
    handbrake: button(0), camera: button(3), headlights: button(2), reset: button(8), pause: button(9),
    radioNext: button(15), radioPrev: button(14), radioUp: button(12), radioDown: button(13), radioFavourite: button(5), radioPower: button(4),
    // Cruise control does nothing in a standing car, so the same button talks.
    cruise: button(1), talk: button(1), horn: button(10), photo: button(11),
  },
  // Common Logitech layout. Wheels differ, so the input page can rebind every axis.
  wheel: {
    steerLeft: axis(0, -1), steerRight: axis(0, 1), throttle: axis(2, -1, 1), brake: axis(5, -1, 1),
    handbrake: button(0), camera: button(3), headlights: button(2), reset: button(8), pause: button(9),
    // Paddles change station.
    radioNext: button(4), radioPrev: button(5), cruise: button(1), talk: button(1),
  },
};

export const padProfile = (pad: PadState): PadProfile => (pad.mapping === 'standard' ? 'controller' : 'wheel');

/**
 * Browsers report an axis as exactly 0 until it is first moved. A pedal that rests
 * at 1 would then read as half pressed, so an axis counts as resting until it wakes up.
 */
export class AxisWatch {
  private awake = new Set<string>();
  see(pads: readonly PadState[]): void {
    for (const pad of pads) pad.axes.forEach((v, i) => { if (v !== 0) this.awake.add(`${pad.id}#${i}`); });
  }
  isAwake(pad: PadState, index: number): boolean { return this.awake.has(`${pad.id}#${index}`); }
}

export function readBinding(b: PadBinding | undefined, pads: readonly PadState[], main: PadState, watch?: AxisWatch): number {
  if (!b) return 0;
  const pad = b.pad ? pads.find((p) => p.id === b.pad) : main;
  if (!pad) return 0;
  if (b.kind === 'button') return clamp(pad.buttons[b.index] ?? 0, 0, 1);
  const raw = pad.axes[b.index];
  if (raw === undefined || b.full === b.rest) return 0;
  if (b.rest !== 0 && raw === 0 && watch && !watch.isAwake(pad, b.index)) return 0;
  return clamp((raw - b.rest) / (b.full - b.rest), 0, 1) || 0; // no negative zero
}

export interface SteerShape { deadZone: number; sensitivity: number; curve: number }

/** Dead zone, then curve, then sensitivity. Full stick always reaches full steering when sensitivity is 1 or more. */
export function shapeSteer(raw: number, s: SteerShape): number {
  const size = Math.abs(raw);
  if (size <= s.deadZone) return 0;
  const live = (size - s.deadZone) / (1 - s.deadZone);
  return Math.sign(raw) * clamp(live ** s.curve * s.sensitivity, 0, 1);
}

/** Remapping: compares the pads with how they looked when listening began and returns what the player moved. */
export function detectBinding(before: readonly PadState[], now: readonly PadState[]): PadBinding | null {
  let best: PadBinding | null = null;
  let bestMove = 0.55;
  for (const pad of now) {
    const old = before.find((p) => p.id === pad.id);
    if (!old) continue;
    for (let i = 0; i < pad.buttons.length; i++) {
      if (pad.buttons[i]! > 0.6 && (old.buttons[i] ?? 0) < 0.3) return { kind: 'button', index: i, pad: pad.id };
    }
    for (let i = 0; i < pad.axes.length; i++) {
      const move = Math.abs(pad.axes[i]! - (old.axes[i] ?? 0));
      if (move <= bestMove) continue;
      bestMove = move;
      const full = pad.axes[i]! > (old.axes[i] ?? 0) ? 1 : -1;
      // An axis that started near an end is a pedal resting there; otherwise it is centred.
      const rest = Math.abs(old.axes[i] ?? 0) > 0.6 ? -full : 0;
      best = { kind: 'axis', index: i, rest, full, pad: pad.id };
    }
  }
  return best;
}

/** Reads saved bindings, falling back to the default for anything missing or malformed. */
export function parseBindings(json: string): Bindings {
  const out = structuredClone(DEFAULT_BINDINGS);
  try {
    const saved = JSON.parse(json) as Partial<Bindings> | null;
    for (const { id } of ACTIONS) {
      const keys = saved?.keyboard?.[id];
      if (Array.isArray(keys) && keys.every((k) => typeof k === 'string')) out.keyboard[id] = keys;
      for (const profile of ['controller', 'wheel'] as const) {
        const b = saved?.[profile]?.[id];
        if (b && Number.isInteger(b.index) && (b.kind === 'button'
          || (b.kind === 'axis' && Number.isFinite(b.rest) && Number.isFinite(b.full)))) out[profile][id] = b;
      }
    }
  } catch { /* keep the defaults */ }
  return out;
}
