import { approach } from '../sim/core/maths.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import type { DriveInput } from '../sim/car/drive.ts';
import {
  ACTIONS, AxisWatch, DEFAULT_BINDINGS, padProfile, parseBindings, readBinding, shapeSteer,
  type ActionId, type Bindings, type PadProfile, type PadState,
} from '../sim/input/bindings.ts';

const HELD: readonly ActionId[] = ['steerLeft', 'steerRight', 'throttle', 'brake', 'handbrake', 'horn'];

/** Reads keyboard, controller and wheel into one set of car controls. */
export class Input {
  readonly drive: DriveInput = { throttle: 0, brake: 0, handbrake: 0, steer: 0, directSteer: false };
  bindings: Bindings;
  /** Set while the input page listens for a new key. Receives the next key code instead of the game. */
  captureKey: ((code: string) => void) | null = null;
  /** True while a menu is open: only the pause action works. */
  blocked = false;
  look = { x: 0, y: 0 };
  horn = false;
  private keys = new Set<string>();
  private pressed: ActionId[] = [];
  private padWas = new Set<ActionId>();
  private watch = new AxisWatch();
  private activePad = '';
  private lastPads: PadState[] = [];
  private handlers = new Map<ActionId, () => void>();
  private lastRumble = 0;
  private settings: SettingsRegistry;

  constructor(settings: SettingsRegistry) {
    this.settings = settings;
    const group = 'Controls';
    settings.register(
      {
        id: 'input.device', group, label: 'Steer with', type: 'choice', default: 'auto',
        options: [
          { value: 'auto', label: 'Whatever I touch' }, { value: 'keyboard', label: 'Keyboard' },
          { value: 'controller', label: 'Controller' }, { value: 'wheel', label: 'Steering wheel' },
        ],
      },
      { id: 'input.sensitivity', group, label: 'Steering sensitivity', type: 'slider', default: 1, min: 0.3, max: 2, step: 0.05, unit: '×' },
      { id: 'input.deadZone', group, label: 'Controller dead zone', type: 'slider', default: 0.1, min: 0, max: 0.4, step: 0.01, hint: 'Raise it if the car drifts with the stick untouched.' },
      { id: 'input.wheelDeadZone', group, label: 'Wheel dead zone', type: 'slider', default: 0.01, min: 0, max: 0.2, step: 0.005 },
      { id: 'input.vibration', group, label: 'Controller vibration', type: 'toggle', default: true },
      { id: 'input.vibrationStrength', group, label: 'Vibration strength', type: 'slider', default: 0.6, min: 0, max: 1, step: 0.05 },
      { id: 'input.bindings', group, label: 'Bindings', type: 'data', default: JSON.stringify(DEFAULT_BINDINGS) },
    );
    this.bindings = parseBindings(settings.str('input.bindings'));

    addEventListener('keydown', (e) => {
      if (this.captureKey) {
        e.preventDefault();
        const done = this.captureKey;
        this.captureKey = null;
        done(e.code);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Letters belong to a text box while it has focus, but Esc still leaves the menu.
      if (isTyping(e.target)) {
        if (e.code !== 'Escape') return;
        (e.target as HTMLElement).blur();
      }
      if (!this.blocked && /^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      for (const { id } of ACTIONS) {
        if (!HELD.includes(id) && this.bindings.keyboard[id]?.includes(e.code)) this.pressed.push(id);
      }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  on(action: ActionId, fn: () => void): void { this.handlers.set(action, fn); }

  saveBindings(): void { this.settings.set('input.bindings', JSON.stringify(this.bindings)); }
  resetBindings(): void {
    this.bindings = structuredClone(DEFAULT_BINDINGS);
    this.saveBindings();
  }

  pads(): PadState[] {
    const list = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    const out: PadState[] = [];
    for (const p of list) {
      if (p?.connected) out.push({ id: p.id, mapping: p.mapping, axes: [...p.axes], buttons: p.buttons.map((b) => b.value) });
    }
    return out;
  }

  /** The pad in use and which set of bindings it gets. */
  current(pads = this.lastPads): { pad: PadState; profile: PadProfile } | null {
    const mode = this.settings.str('input.device');
    if (mode === 'keyboard' || !pads.length) return null;
    const fits = mode === 'auto' ? pads : pads.filter((p) => padProfile(p) === mode);
    const pool = fits.length ? fits : pads;
    const pad = pool.find((p) => p.id === this.activePad) ?? pool[0]!;
    return { pad, profile: mode === 'auto' ? padProfile(pad) : (mode as PadProfile) };
  }

  update(dt: number): void {
    const pads = this.pads();
    this.watch.see(pads);
    this.trackActive(pads);
    const using = this.current(pads);
    const mode = this.settings.str('input.device');
    const keysOn = mode === 'auto' || mode === 'keyboard' || !using;

    const key = (id: ActionId) => (keysOn && this.bindings.keyboard[id]?.some((c) => this.keys.has(c)) ? 1 : 0);
    const pad = (id: ActionId) => (using ? readBinding(this.bindings[using.profile][id], pads, using.pad, this.watch) : 0);

    if (using) {
      for (const { id } of ACTIONS) {
        if (HELD.includes(id)) continue;
        const down = pad(id) > 0.5;
        if (down && !this.padWas.has(id)) this.pressed.push(id);
        if (down) this.padWas.add(id); else this.padWas.delete(id);
      }
    }
    for (const id of this.pressed.splice(0)) if (!this.blocked || id === 'pause') this.handlers.get(id)?.();

    const d = this.drive;
    if (this.blocked) { Object.assign(d, { throttle: 0, brake: 0, handbrake: 0, steer: 0 }); this.look = { x: 0, y: 0 }; this.horn = false; return; }

    const isWheel = using?.profile === 'wheel';
    const padSteer = using ? shapeSteer(pad('steerRight') - pad('steerLeft'), {
      deadZone: this.settings.num(isWheel ? 'input.wheelDeadZone' : 'input.deadZone'),
      sensitivity: this.settings.num('input.sensitivity'),
      curve: isWheel ? 1 : 1.5,
    }) : 0;
    const keySteer = key('steerRight') - key('steerLeft');
    d.steer = keySteer !== 0 ? keySteer * Math.min(1, this.settings.num('input.sensitivity')) : padSteer;
    d.directSteer = isWheel && keySteer === 0;
    d.throttle = pedal(d.throttle, key('throttle'), pad('throttle'), dt);
    d.brake = pedal(d.brake, key('brake'), pad('brake'), dt);
    d.handbrake = Math.max(key('handbrake'), pad('handbrake'));
    this.horn = Math.max(key('horn'), pad('horn')) > 0.5;

    const rx = using?.profile === 'controller' ? using.pad.axes[2] ?? 0 : 0;
    const ry = using?.profile === 'controller' ? using.pad.axes[3] ?? 0 : 0;
    this.look = { x: Math.abs(rx) > 0.2 ? rx : 0, y: Math.abs(ry) > 0.2 ? ry : 0 };
  }

  /** Shakes the controller. `rough` is tyre slip, `bump` a knock, both 0..1. */
  rumble(rough: number, bump: number, now: number): void {
    if (!this.settings.bool('input.vibration') || now - this.lastRumble < 90 || (rough < 0.05 && bump < 0.05)) return;
    const id = this.current()?.pad.id;
    const pad = id ? navigator.getGamepads().find((p) => p?.id === id) : null;
    if (!pad?.vibrationActuator) return;
    this.lastRumble = now;
    const k = this.settings.num('input.vibrationStrength');
    pad.vibrationActuator.playEffect('dual-rumble', {
      duration: 110, strongMagnitude: Math.min(1, bump * k), weakMagnitude: Math.min(1, (rough * 0.6 + bump) * k),
    }).catch(() => {});
  }

  /** In automatic mode the pad that moved last is the one in use. */
  private trackActive(pads: PadState[]): void {
    for (const p of pads) {
      const old = this.lastPads.find((o) => o.id === p.id);
      if (!old) { if (!this.activePad) this.activePad = p.id; continue; }
      if (p.buttons.some((v, i) => Math.abs(v - (old.buttons[i] ?? 0)) > 0.3)
        || p.axes.some((v, i) => Math.abs(v - (old.axes[i] ?? 0)) > 0.12)) this.activePad = p.id;
    }
    this.lastPads = pads;
  }
}

/** Keys are on or off, so they ramp; analogue pedals pass straight through. */
function pedal(value: number, key: number, analogue: number, dt: number): number {
  if (analogue > 0.02) return analogue;
  return approach(value, key, dt * (key ? 3.5 : 7));
}

const isTyping = (t: EventTarget | null): boolean =>
  t instanceof HTMLInputElement ? !['checkbox', 'range', 'button'].includes(t.type) : t instanceof HTMLTextAreaElement;
