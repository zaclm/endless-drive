import { clamp } from '../core/maths.ts';
import type { DriveInput } from './drive.ts';

/** Slowest speed cruise control can hold: 30 km/h. */
export const CRUISE_MIN = 30 / 3.6;

/** Holds a speed on long drives. The brake or the handbrake ends it, the accelerator overrules it for a moment. */
export class Cruise {
  /** Metres per second, or null when off. */
  target: number | null = null;
  private push = 0;

  toggle(speed: number): void {
    this.target = this.target === null && speed >= CRUISE_MIN ? speed : null;
    this.push = 0;
  }
  off(): void { this.target = null; }

  /** What the car should do with these pedals. */
  steer(input: DriveInput, speed: number, dt: number): DriveInput {
    if (this.target === null) return input;
    if (input.brake > 0.1 || input.handbrake > 0.1 || speed < CRUISE_MIN * 0.6) {
      this.target = null;
      return input;
    }
    const error = this.target - speed;
    // The slow part of the push learns how much gas this speed and this hill need.
    this.push = clamp(this.push + error * 0.12 * dt, 0, 1);
    const gas = clamp(this.push + error * 0.35, 0, 1);
    if (input.throttle > gas) return input;
    return { ...input, throttle: gas, brake: error < -0.4 ? clamp((-error - 0.4) * 0.12, 0, 0.12) : 0 };
  }
}

/** Indicators: they flash, and go out by themselves once a turn is finished. */
export class Indicators {
  side: -1 | 0 | 1 = 0;
  private time = 0;
  private turned = false;

  toggle(side: -1 | 1): void {
    this.side = this.side === side ? 0 : side;
    this.time = 0;
    this.turned = false;
  }
  off(): void { this.side = 0; }
  /** `steer` is -1 left .. 1 right. */
  step(steer: number, dt: number): void {
    if (!this.side) return;
    this.time += dt;
    if (steer * this.side > 0.35) this.turned = true;
    else if (this.turned && steer * this.side < 0.08) this.side = 0;
  }
  get lit(): boolean { return this.side !== 0 && this.time % 0.72 < 0.36; }
}
