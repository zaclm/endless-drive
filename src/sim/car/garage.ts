import { SEDAN, type CarSpec } from './spec.ts';

/** z along the car, half width, bottom, top, and how much the top narrows. Metres, measured from the ground. */
export type Section = [z: number, w: number, bottom: number, top: number, taper?: number];
/** Width, height, depth, then where its middle is. */
export type Block = [w: number, h: number, d: number, x: number, y: number, z: number];

/** How a car looks, as numbers. The drawing code has no idea which car it is building. */
export interface CarLook {
  body: Section[]; bodyRound: number;
  glass: Section[]; glassRound: number;
  roof: Section[];
  /** Tyre width, rim size against the tyre, spokes. */
  tyre: number; rim: number; spokes: number; steel?: boolean;
  /** Lamps on the left side; the right side mirrors them. */
  head: Block; tail: Block; blinkFront: Block; blinkRear: Block;
  chrome?: Block[]; trim?: Block[]; painted?: Block[];
  mirrorAt: [x: number, y: number, z: number];
  plate: [y: number, z: number];
  extras?: ('taxiSign' | 'spareWheel' | 'rack')[];
  shade: 'sedan' | 'suv';
  /** The cabin is the same shape in every car, moved up or down, forwards or back. */
  cabin: [up: number, ahead: number];
  hood: [y: number, z: number];
  colours: { trim: number; soft: number; accent: number; wood?: boolean };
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
    look: {
      body: [[-2.33, 0.68, 0.36, 0.8], [-2.27, 0.82, 0.28, 0.92], [-1.95, 0.89, 0.21, 0.97], [-1.1, 0.915, 0.18, 0.98], [0.7, 0.915, 0.18, 0.95], [1.15, 0.91, 0.18, 0.92], [1.8, 0.89, 0.2, 0.83], [2.18, 0.82, 0.24, 0.72], [2.3, 0.68, 0.3, 0.62]], bodyRound: 5.5,
      glass: [[-1.72, 0.66, 0.9, 0.96, 0.95], [-1.0, 0.76, 0.86, 1.36, 0.82], [-0.55, 0.78, 0.86, 1.42, 0.8], [0.05, 0.78, 0.86, 1.41, 0.8], [0.4, 0.77, 0.86, 1.32, 0.82], [1.12, 0.7, 0.86, 0.92, 0.95]], glassRound: 7,
      roof: [[-1.05, 0.56, 1.32, 1.36], [-0.9, 0.62, 1.34, 1.42], [-0.3, 0.63, 1.38, 1.45], [0.18, 0.61, 1.35, 1.42], [0.32, 0.55, 1.33, 1.37]],
      tyre: 0.23, rim: 0.65, spokes: 5,
      head: [0.34, 0.1, 0.12, 0.552, 0.565, 2.235], tail: [0.4, 0.12, 0.08, 0.6, 0.79, -2.29], blinkFront: [0.1, 0.08, 0.14, 0.75, 0.565, 2.17], blinkRear: [0.1, 0.1, 0.1, 0.72, 0.68, -2.27],
      trim: [[0.66, 0.1, 0.06, 0, 0.45, 2.285], [1.5, 0.1, 0.1, 0, 0.3, 2.2], [1.4, 0.12, 0.1, 0, 0.36, -2.28]],
      mirrorAt: [0.954, 0.99, 0.62], plate: [0.62, -2.345], shade: 'sedan', cabin: [0, 0], hood: [1.213, 0.75],
      colours: { trim: 0x23262b, soft: 0x3a322c, accent: 0xb8bcc2 },
    },
  },
  {
    id: 'sport', name: 'Sports car', about: 'Low, loud and very fast. Tail happy if you ask for it.', spec: SPORT, paint: 0xe0a312, dial: 340,
    sound: { fires: 4, note: 92, rasp: 0.85, uneven: 0.1, knock: 0, dull: 420, bright: 2100, gain: 1.15, horn: [500, 630] },
    look: {
      body: [[-2.2, 0.78, 0.38, 0.8], [-2.12, 0.9, 0.26, 0.9], [-1.7, 0.96, 0.17, 0.92], [-1.2, 0.965, 0.15, 0.9], [-0.6, 0.94, 0.14, 0.84], [0.5, 0.93, 0.14, 0.81], [1.1, 0.945, 0.14, 0.81], [1.5, 0.945, 0.15, 0.78], [1.95, 0.9, 0.17, 0.66], [2.2, 0.78, 0.2, 0.5], [2.28, 0.62, 0.24, 0.42]], bodyRound: 4.6,
      glass: [[-1.75, 0.55, 0.8, 0.88, 0.95], [-1.1, 0.68, 0.78, 1.08, 0.78], [-0.5, 0.72, 0.76, 1.2, 0.76], [-0.1, 0.72, 0.76, 1.21, 0.76], [0.2, 0.71, 0.76, 1.14, 0.78], [1.05, 0.66, 0.76, 0.82, 0.95]], glassRound: 6,
      roof: [[-1.0, 0.5, 1.07, 1.12], [-0.7, 0.55, 1.12, 1.2], [-0.2, 0.56, 1.17, 1.235], [0.05, 0.55, 1.15, 1.21], [0.16, 0.5, 1.12, 1.16]],
      tyre: 0.29, rim: 0.74, spokes: 7,
      head: [0.36, 0.07, 0.3, 0.6, 0.62, 1.98], tail: [0.56, 0.05, 0.06, 0.52, 0.78, -2.17], blinkFront: [0.08, 0.05, 0.3, 0.8, 0.6, 1.9], blinkRear: [0.12, 0.05, 0.06, 0.55, 0.7, -2.18],
      trim: [[1.0, 0.14, 0.1, 0, 0.3, 2.24], [1.5, 0.05, 0.3, 0, 0.17, 2.02], [1.5, 0.2, 0.12, 0, 0.34, -2.16], [0.05, 0.16, 0.12, 0.6, 0.98, -1.98], [0.05, 0.16, 0.12, -0.6, 0.98, -1.98]],
      painted: [[1.66, 0.035, 0.3, 0, 1.07, -2.02]],
      mirrorAt: [0.96, 0.88, 0.58], plate: [0.56, -2.2], shade: 'sedan', cabin: [-0.13, 0], hood: [1.04, 0.7],
      colours: { trim: 0x17181b, soft: 0x2b1a1a, accent: 0xb0252a },
    },
  },
  {
    id: 'taxi', name: 'Old taxi', about: 'A soft diesel that has seen every street. Nothing hurries it.', spec: TAXI, paint: 0xe4d6ae, dial: 200,
    sound: { fires: 2, note: 52, rasp: 0.35, uneven: 0.4, knock: 0.9, dull: 300, bright: 950, gain: 1.1, horn: [330, 415] },
    look: {
      body: [[-2.36, 0.78, 0.42, 0.84], [-2.3, 0.86, 0.32, 0.93], [-1.9, 0.885, 0.25, 0.96], [-1.2, 0.89, 0.22, 0.97], [0.8, 0.89, 0.22, 0.97], [1.3, 0.885, 0.22, 0.95], [2.1, 0.87, 0.24, 0.92], [2.28, 0.84, 0.3, 0.88], [2.33, 0.8, 0.36, 0.82]], bodyRound: 8,
      glass: [[-1.55, 0.66, 0.92, 0.98, 0.97], [-1.12, 0.72, 0.9, 1.3, 0.85], [-0.95, 0.74, 0.9, 1.38, 0.83], [0.2, 0.74, 0.9, 1.39, 0.83], [0.42, 0.73, 0.9, 1.32, 0.85], [1.08, 0.7, 0.9, 0.97, 0.97]], glassRound: 8,
      roof: [[-1.1, 0.56, 1.31, 1.37], [-0.95, 0.6, 1.35, 1.42], [-0.3, 0.61, 1.38, 1.44], [0.2, 0.6, 1.36, 1.42], [0.36, 0.55, 1.31, 1.37]],
      tyre: 0.19, rim: 0.62, spokes: 0, steel: true,
      head: [0.4, 0.17, 0.08, 0.57, 0.71, 2.31], tail: [0.36, 0.16, 0.06, 0.62, 0.74, -2.34], blinkFront: [0.08, 0.17, 0.12, 0.815, 0.71, 2.27], blinkRear: [0.1, 0.16, 0.08, 0.8, 0.74, -2.31],
      chrome: [[1.74, 0.1, 0.12, 0, 0.44, 2.37], [1.74, 0.1, 0.12, 0, 0.44, -2.4], [0.46, 0.3, 0.07, 0, 0.74, 2.33], [0.02, 0.025, 1.9, 0.893, 0.6, 0], [0.02, 0.025, 1.9, -0.893, 0.6, 0]],
      trim: [[0.38, 0.22, 0.08, 0, 0.74, 2.335], [1.6, 0.12, 0.1, 0, 0.33, 2.28]],
      mirrorAt: [0.95, 1.02, 0.7], plate: [0.6, -2.375], extras: ['taxiSign'], shade: 'sedan', cabin: [0.03, -0.02], hood: [1.24, 0.72],
      colours: { trim: 0x2a2420, soft: 0x5a4630, accent: 0xc9b48a, wood: true },
    },
  },
  {
    id: 'offroad', name: '4x4', about: 'High, heavy and happy off the road. Made for the hills.', spec: OFFROAD, paint: 0x3f5a46, dial: 220,
    sound: { fires: 3, note: 58, rasp: 0.45, uneven: 0.2, knock: 0.3, dull: 280, bright: 850, gain: 1.1, horn: [370, 440] },
    look: {
      body: [[-2.1, 0.86, 0.62, 1.18], [-2.05, 0.92, 0.5, 1.25], [-1.2, 0.93, 0.44, 1.27], [0.9, 0.93, 0.44, 1.27], [1.1, 0.92, 0.44, 1.25], [1.9, 0.91, 0.46, 1.2], [2.05, 0.88, 0.52, 1.14], [2.1, 0.82, 0.6, 1.08]], bodyRound: 10,
      glass: [[-2.02, 0.82, 1.2, 1.74, 0.9], [-1.9, 0.84, 1.2, 1.82, 0.9], [0.3, 0.84, 1.2, 1.82, 0.9], [0.52, 0.83, 1.2, 1.74, 0.9], [1.0, 0.8, 1.2, 1.27, 0.97]], glassRound: 10,
      roof: [[-2.07, 0.72, 1.76, 1.83], [-1.95, 0.77, 1.79, 1.89], [0.24, 0.77, 1.79, 1.89], [0.46, 0.72, 1.74, 1.82]],
      tyre: 0.27, rim: 0.56, spokes: 6,
      head: [0.24, 0.22, 0.06, 0.66, 0.95, 2.09], tail: [0.13, 0.34, 0.06, 0.8, 1.0, -2.1], blinkFront: [0.1, 0.22, 0.08, 0.85, 0.95, 2.05], blinkRear: [0.13, 0.1, 0.06, 0.8, 0.77, -2.1],
      chrome: [[0.9, 0.24, 0.04, 0, 0.95, 2.1]],
      trim: [[1.86, 0.2, 0.24, 0, 0.58, 2.12], [1.86, 0.2, 0.2, 0, 0.58, -2.12], [0.84, 0.18, 0.05, 0, 0.95, 2.105], [0.14, 0.05, 2, 0.95, 0.42, 0], [0.14, 0.05, 2, -0.95, 0.42, 0],
        [0.08, 0.1, 0.96, 0.95, 0.89, 1.38], [0.08, 0.1, 0.96, -0.95, 0.89, 1.38], [0.08, 0.1, 0.96, 0.95, 0.89, -1.38], [0.08, 0.1, 0.96, -0.95, 0.89, -1.38]],
      mirrorAt: [1.0, 1.36, 0.66], plate: [0.78, -2.125], extras: ['spareWheel', 'rack'], shade: 'suv', cabin: [0.35, -0.06], hood: [1.62, 0.8],
      colours: { trim: 0x262a28, soft: 0x4a4436, accent: 0x9aa08f },
    },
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
