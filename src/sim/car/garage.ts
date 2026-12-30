import { SEDAN, type CarSpec } from './spec.ts';

/** What the drawing needs to know about a car besides its model (art/autos.py, art/cockpits.py). */
export interface CarLook {
  /** Height of the headlights and how far ahead they are, in metres from the ground under the middle of the car. */
  lamps: [y: number, z: number];
  shade: 'sedan' | 'suv';
  /** The camera on the bonnet. */
  hood: [y: number, z: number];
  /** Inside: dashboard, seats, second colour of the seats, roof lining, seams, trim. */
  colours: { dash: number; soft: number; second: number; lining: number; thread: number; accent: number };
}
export interface EngineSound {
  /** Ignitions per turn of the engine: 2 is a four-cylinder. */
  fires: number;
  /** Main note of one ignition in hertz, and how rough, uneven and knocking it is. */
  note: number; rasp: number; uneven: number; knock: number;
  /** Lowest and highest cut of the sound: low is muffled. */
  dull: number; bright: number;
  gain: number;
  horn: [number, number];
}
export interface GarageCar { id: string; name: string; about: string; spec: CarSpec; look: CarLook; sound: EngineSound; paint: number; dial: number }

const tune = (base: CarSpec, over: Partial<Omit<CarSpec, 'tuning'>>, tuning: Partial<CarSpec['tuning']>): CarSpec => ({ ...base, ...over, tuning: { ...base.tuning, ...tuning } });

const SPORT = tune(SEDAN, {
  mass: 1380, halfWheelbase: 1.32, halfTrack: 0.83, wheelRadius: 0.34, gears: [3.4, 2.3, 1.7, 1.32, 1.06, 0.87, 0.72], finalDrive: 3.7, idleRpm: 950, redlineRpm: 8200,
  frontDrive: 0.3, shell: { halfWidth: 0.85, halfHeight: 0.27, halfLength: 2.05, lift: 0.05 }, rest: 0.29,
}, { peakTorque: 480, brakeForce: 19500, dragArea: 0.66, rolling: 300, gripFront: 1.36, gripRear: 1.42, steerLock: 34, steerSpeed: 5.6, suspensionStiffness: 46, suspensionDamping: 3.6, centreOfMass: -0.2, bodyRoll: 0.6, downforce: 1.6 });

const TAXI = tune(SEDAN, {
  mass: 1480, halfWheelbase: 1.4, halfTrack: 0.74, wheelRadius: 0.32, gears: [3.9, 2.3, 1.45, 1], reverseGear: 3.7, finalDrive: 3.5, idleRpm: 720, redlineRpm: 4600,
  frontDrive: 0, rest: 0.36,
}, { peakTorque: 205, brakeForce: 11500, dragArea: 0.76, rolling: 300, gripFront: 0.94, gripRear: 1.02, steerLock: 42, steerSpeed: 3.4, yawDamping: 2.8, suspensionStiffness: 20, suspensionDamping: 1.8, bodyRoll: 2, downforce: 0.5 });

const OFFROAD = tune(SEDAN, {
  mass: 2050, halfWheelbase: 1.38, halfTrack: 0.8, wheelRadius: 0.4, gears: [4.1, 2.5, 1.65, 1.2, 0.95, 0.78], reverseGear: 3.8, finalDrive: 4, idleRpm: 780, redlineRpm: 5400,
  shell: { halfWidth: 0.83, halfHeight: 0.42, halfLength: 2, lift: 0.32 }, rest: 0.44,
}, { peakTorque: 380, brakeForce: 18500, dragArea: 1.02, rolling: 420, gripFront: 1.0, gripRear: 1.1, steerLock: 38, steerSpeed: 3.8, yawDamping: 3, suspensionStiffness: 23, suspensionDamping: 2.3, centreOfMass: -0.16, bodyRoll: 1.7, downforce: 0.4 });

/** All cars the player can drive. Add an entry to add a car: nothing else needs to change. */
export const GARAGE: readonly GarageCar[] = [
  {
    id: 'sedan', name: 'Sedan', about: 'Quick, calm and good at everything.', spec: SEDAN, paint: 0x9c1f24, dial: 260,
    sound: { fires: 2, note: 68, rasp: 0.5, uneven: 0.24, knock: 0, dull: 260, bright: 900, gain: 1, horn: [420, 520] },
    look: { lamps: [0.68, 2.0], shade: 'sedan', hood: [1.22, 1.1], colours: { dash: 0x1d2024, soft: 0x4c2f1d, second: 0x24262a, lining: 0xb7b3aa, thread: 0xb8946c, accent: 0xb8bcc2 } },
  },
  {
    id: 'sport', name: 'Sports car', about: 'Low, loud and very fast. Tail happy if you ask for it.', spec: SPORT, paint: 0xe0a312, dial: 340,
    sound: { fires: 4, note: 92, rasp: 0.85, uneven: 0.1, knock: 0, dull: 420, bright: 2100, gain: 1.15, horn: [500, 630] },
    look: { lamps: [0.66, 1.8], shade: 'sedan', hood: [1.1, 1.1], colours: { dash: 0x16171a, soft: 0x1a1b1f, second: 0x5a1511, lining: 0x383a3f, thread: 0xa82c22, accent: 0xb8bcc2 } },
  },
  {
    id: 'taxi', name: 'Old taxi', about: 'A soft diesel that has seen every street. Nothing hurries it.', spec: TAXI, paint: 0xe0a01c, dial: 200,
    sound: { fires: 2, note: 52, rasp: 0.35, uneven: 0.4, knock: 0.9, dull: 300, bright: 950, gain: 1.1, horn: [330, 415] },
    look: { lamps: [0.88, 2.08], shade: 'sedan', hood: [1.24, 1.15], colours: { dash: 0x2c2019, soft: 0x6e4c2c, second: 0x8a6a42, lining: 0xc9bd9f, thread: 0xb89c6e, accent: 0xc9b48a } },
  },
  {
    id: 'offroad', name: '4x4', about: 'High, heavy and happy off the road. Made for the hills.', spec: OFFROAD, paint: 0x3f5a46, dial: 220,
    sound: { fires: 3, note: 58, rasp: 0.45, uneven: 0.2, knock: 0.3, dull: 280, bright: 850, gain: 1.1, horn: [370, 440] },
    look: { lamps: [1.06, 2.03], shade: 'suv', hood: [1.52, 1.15], colours: { dash: 0x1c1e1d, soft: 0x86552e, second: 0xb39a72, lining: 0xc4c0b2, thread: 0xe0cfa8, accent: 0x9aa08f } },
  },
];
export const carById = (id: string): GarageCar => GARAGE.find((c) => c.id === id) ?? GARAGE[0]!;

/** Paint the player can choose. The first one is what the car comes in. */
export const PAINTS: readonly { value: string; label: string; colour?: number }[] = [
  { value: 'own', label: 'As delivered' }, { value: 'red', label: 'Red', colour: 0x9c1f24 }, { value: 'orange', label: 'Orange', colour: 0xc65a12 }, { value: 'yellow', label: 'Yellow', colour: 0xe0a312 },
  { value: 'green', label: 'Green', colour: 0x24503a }, { value: 'blue', label: 'Blue', colour: 0x1c3f78 }, { value: 'white', label: 'White', colour: 0xe8e8e4 }, { value: 'silver', label: 'Silver', colour: 0x9aa1a8 }, { value: 'black', label: 'Black', colour: 0x101215 },
];

/** Height of the body's centre over the road when the car stands still. */
export const rideHeight = (spec: CarSpec): number => 0.12 + standing(spec) + spec.wheelRadius;
/** How far the wheels hang below their mounts when standing. */
export const standing = (spec: CarSpec): number => spec.rest - 9.36 / (4 * spec.tuning.suspensionStiffness);
