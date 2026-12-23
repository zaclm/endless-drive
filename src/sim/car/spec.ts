/** Everything about how a car drives, as data. The cars themselves are in garage.ts. */
export interface CarSpec {
  mass: number;
  /** Half the distance between front and rear axles, and between left and right wheels. */
  halfWheelbase: number;
  halfTrack: number;
  wheelRadius: number;
  /** Length of a spring with no weight on it. */
  rest: number;
  /** Share of the engine's pull that goes to the front wheels. */
  frontDrive: number;
  /** The solid box around the car: half sizes, and how far its middle is above the centre of the body. */
  shell: { halfWidth: number; halfHeight: number; halfLength: number; lift: number };
  gears: readonly number[];
  reverseGear: number;
  finalDrive: number;
  idleRpm: number;
  redlineRpm: number;
  tuning: CarTuning;
}

/** The numbers the live tuning panel can change. */
export interface CarTuning {
  peakTorque: number;
  brakeForce: number;
  dragArea: number;
  rolling: number;
  gripFront: number;
  gripRear: number;
  handbrakeGrip: number;
  steerLock: number;
  steerAuthority: number;
  steerSpeed: number;
  yawDamping: number;
  suspensionStiffness: number;
  suspensionDamping: number;
  centreOfMass: number;
  bodyRoll: number;
  downforce: number;
}

export const TUNING_FIELDS: readonly {
  key: keyof CarTuning; label: string; min: number; max: number; step: number; unit?: string; hint: string;
}[] = [
  { key: 'peakTorque', label: 'Engine torque', min: 100, max: 700, step: 10, unit: ' Nm', hint: 'More pulls harder' },
  { key: 'brakeForce', label: 'Brake force', min: 6000, max: 24000, step: 500, unit: ' N', hint: 'More stops shorter' },
  { key: 'dragArea', label: 'Air drag', min: 0.2, max: 1.2, step: 0.02, hint: 'More lowers top speed' },
  { key: 'rolling', label: 'Coasting drag', min: 50, max: 900, step: 10, unit: ' N', hint: 'More slows down sooner off the gas' },
  { key: 'gripFront', label: 'Front grip', min: 0.4, max: 2.2, step: 0.02, hint: 'More turns in sharper' },
  { key: 'gripRear', label: 'Rear grip', min: 0.4, max: 2.2, step: 0.02, hint: 'Less slides the tail' },
  { key: 'handbrakeGrip', label: 'Handbrake grip', min: 0.1, max: 1, step: 0.02, hint: 'Less makes longer slides' },
  { key: 'steerLock', label: 'Steering lock', min: 20, max: 50, step: 1, unit: '°', hint: 'Wheel angle at parking speed' },
  { key: 'steerAuthority', label: 'Fast steering', min: 0.5, max: 2, step: 0.05, hint: 'How hard full steering turns at speed' },
  { key: 'steerSpeed', label: 'Steering speed', min: 1, max: 10, step: 0.1, hint: 'How fast the wheels follow you' },
  { key: 'yawDamping', label: 'Spin damping', min: 0, max: 6, step: 0.1, hint: 'More calms slides' },
  { key: 'suspensionStiffness', label: 'Suspension stiffness', min: 10, max: 80, step: 1, hint: 'Less floats more' },
  { key: 'suspensionDamping', label: 'Suspension damping', min: 0.5, max: 8, step: 0.1, hint: 'Less bounces longer' },
  { key: 'centreOfMass', label: 'Centre of mass height', min: -0.4, max: 0.3, step: 0.01, unit: ' m', hint: 'Lower leans less' },
  { key: 'bodyRoll', label: 'Visible body lean', min: 0, max: 3, step: 0.1, hint: 'Looks only' },
  { key: 'downforce', label: 'Downforce', min: 0, max: 3, step: 0.05, hint: 'More grip at high speed' },
];

export const SEDAN: CarSpec = {
  mass: 1400,
  halfWheelbase: 1.38,
  halfTrack: 0.78,
  wheelRadius: 0.33,
  rest: 0.34,
  frontDrive: 0.5,
  shell: { halfWidth: 0.8, halfHeight: 0.32, halfLength: 2.05, lift: 0.12 },
  gears: [3.6, 2.2, 1.52, 1.16, 0.92, 0.74],
  reverseGear: 3.4,
  finalDrive: 3.7,
  idleRpm: 850,
  redlineRpm: 6500,
  tuning: {
    peakTorque: 330,
    brakeForce: 14500,
    dragArea: 0.62,
    rolling: 260,
    gripFront: 1.12,
    gripRear: 1.2,
    handbrakeGrip: 0.55,
    steerLock: 36,
    steerAuthority: 1.1,
    steerSpeed: 4.5,
    yawDamping: 2.4,
    suspensionStiffness: 30,
    suspensionDamping: 2.6,
    centreOfMass: -0.12,
    bodyRoll: 1.2,
    downforce: 0.8,
  },
};

/** Reads saved tuning, ignoring anything that is missing, not a number or out of range. */
export function parseTuning(json: string, base: CarTuning): CarTuning {
  const out = { ...base };
  try {
    const saved = JSON.parse(json) as Partial<Record<keyof CarTuning, unknown>> | null;
    for (const f of TUNING_FIELDS) {
      const v = saved?.[f.key];
      if (typeof v === 'number' && v >= f.min && v <= f.max) out[f.key] = v;
    }
  } catch { /* keep the defaults */ }
  return out;
}
