import { approach, clamp } from '../core/maths.ts';
import type { CarSpec } from './spec.ts';

const AIR_DENSITY = 1.2;
const GRAVITY = 9.81;
const SHIFT_TIME = 0.22;

export interface DriveInput {
  throttle: number;
  brake: number;
  handbrake: number;
  /** -1 left .. 1 right */
  steer: number;
  /** A real steering wheel maps straight to wheel angle instead of being smoothed and scaled. */
  directSteer?: boolean;
}

export interface DriveState {
  /** -1 reverse, 0 neutral is never used, 1.. forward gears */
  gear: number;
  rpm: number;
  shift: number;
  /** Road wheel angle in radians, positive to the right. */
  steerAngle: number;
}

export interface DriveOutput {
  /** Newtons at the driven wheels, positive forwards. */
  engineForce: number;
  /** Newtons of braking over all wheels. */
  brakeForce: number;
  /** 0..1 how hard the engine is working, for sound. */
  load: number;
}

export const newDriveState = (spec: CarSpec): DriveState => ({ gear: 1, rpm: spec.idleRpm, shift: 0, steerAngle: 0 });

/** Torque from idle to redline as a fraction of the peak: a wide, friendly curve. */
export function torqueCurve(rpm: number, spec: CarSpec): number {
  const x = clamp((rpm - spec.idleRpm) / (spec.redlineRpm - spec.idleRpm), 0, 1.1);
  if (x > 1) return 0;
  return 0.72 + 0.28 * Math.sin(Math.PI * Math.min(1, x * 1.15 + 0.12)) - 0.12 * x * x;
}

const ratio = (spec: CarSpec, gear: number): number =>
  (gear < 0 ? spec.reverseGear : spec.gears[gear - 1]!) * spec.finalDrive;

export const rpmAt = (spec: CarSpec, gear: number, speed: number): number =>
  (Math.abs(speed) / spec.wheelRadius) * ratio(spec, gear) * (60 / (2 * Math.PI));

/** Advances gearbox, engine and brakes by one step. `speed` is metres per second, positive forwards. */
export function stepDrive(state: DriveState, input: DriveInput, spec: CarSpec, speed: number, dt: number): DriveOutput {
  const t = spec.tuning;
  const wantsReverse = input.brake > 0.05 && input.throttle < 0.05;
  if (state.gear > 0 && wantsReverse && speed < 0.4) state.gear = -1;
  else if (state.gear < 0 && input.throttle > 0.05 && speed > -0.8) state.gear = 1;

  // In reverse the brake pedal drives backwards and the throttle stops the car.
  const gas = state.gear < 0 ? input.brake : input.throttle;
  const brake = state.gear < 0 ? input.throttle : input.brake;

  state.shift = Math.max(0, state.shift - dt);
  if (state.gear > 0 && state.shift === 0) {
    const now = rpmAt(spec, state.gear, speed);
    // Relaxed driving changes up early, full throttle holds the gear.
    const up = 2400 + gas * (spec.redlineRpm - 2700);
    if (now > up && state.gear < spec.gears.length) {
      state.gear++;
      state.shift = SHIFT_TIME;
    } else if (state.gear > 1) {
      const lower = rpmAt(spec, state.gear - 1, speed);
      if (lower < up * 0.78 && (now < 1500 || gas > 0.6)) {
        state.gear--;
        state.shift = SHIFT_TIME * 0.7;
      }
    }
  }

  const wheelRpm = rpmAt(spec, state.gear, speed);
  const slipRpm = spec.idleRpm + gas * 1700; // clutch slip when pulling away
  const targetRpm = clamp(Math.max(wheelRpm, slipRpm), spec.idleRpm, spec.redlineRpm);
  state.rpm = approach(state.rpm, targetRpm, 9000 * dt);

  const cut = state.shift > 0 || wheelRpm > spec.redlineRpm ? 0 : 1;
  const torque = t.peakTorque * torqueCurve(Math.max(wheelRpm, slipRpm), spec) * gas * cut;
  const limitReverse = state.gear < 0 && speed < -11 ? 0 : 1;
  const engineForce = ((torque * ratio(spec, state.gear) * 0.88) / spec.wheelRadius) * Math.sign(state.gear) * limitReverse;

  const pedalsUp = gas < 0.02 && brake < 0.02;
  const hold = pedalsUp && Math.abs(speed) < 0.6 ? 2500 : 0; // stays put when parked
  return {
    engineForce,
    brakeForce: brake * t.brakeForce + hold + (pedalsUp ? t.rolling : 0),
    load: gas * cut,
  };
}

/** Air drag in newtons, always against the direction of travel. */
export const airDrag = (spec: CarSpec, speed: number): number =>
  0.5 * AIR_DENSITY * spec.tuning.dragArea * speed * speed;

/**
 * Largest useful steering angle at a speed: the angle that asks for a little more
 * cornering than the tyres can give. Keeps the car calm at 180 km/h and nimble at 50.
 */
export function steerLimit(spec: CarSpec, speed: number, grip = 1): number {
  const t = spec.tuning;
  const lock = (t.steerLock * Math.PI) / 180;
  const v2 = speed * speed;
  if (v2 < 1) return lock;
  const slip = 0.035; // tyres need a small angle before they bite
  const angle = Math.atan((2 * spec.halfWheelbase * t.gripFront * grip * GRAVITY * t.steerAuthority) / v2) + slip;
  return Math.min(lock, angle);
}

export function stepSteer(state: DriveState, input: DriveInput, spec: CarSpec, speed: number, dt: number, grip = 1): number {
  const limit = steerLimit(spec, speed, grip);
  const lock = (spec.tuning.steerLock * Math.PI) / 180;
  if (input.directSteer) {
    state.steerAngle = approach(state.steerAngle, clamp(input.steer * lock, -limit, limit), 6 * dt);
  } else {
    const target = input.steer * limit;
    const centring = Math.abs(target) < Math.abs(state.steerAngle) ? 1.7 : 1;
    state.steerAngle = approach(state.steerAngle, target, Math.max(limit, 0.06) * spec.tuning.steerSpeed * centring * dt);
  }
  return state.steerAngle;
}
