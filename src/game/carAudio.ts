import { mulberry32 } from '../sim/core/rng.ts';
import { clamp, lerp } from '../sim/core/maths.ts';
import type { EngineSound, GarageCar } from '../sim/car/garage.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';

const LOOP_RPM = 2000;
/** Above everything anyone hears, so the cabin filter does nothing. */
const OPEN = 20000;

/** Owns the audio context and the volume mix. The radio joins the same mix in phase 3. */
export class AudioMix {
  readonly ctx = new AudioContext({ latencyHint: 'interactive' });
  readonly master = this.ctx.createGain();
  readonly car = this.ctx.createGain();
  /** What a closed car does to the sounds from outside it: duller and quieter. */
  readonly cabinTone = new BiquadFilterNode(this.ctx, { type: 'lowpass', frequency: OPEN, Q: 0.4 });
  readonly cabin = this.ctx.createGain();
  /** 0 outside the car, up to 1 inside. The weather sounds use it too. */
  muffle = 0;
  private settings: SettingsRegistry;

  constructor(settings: SettingsRegistry) {
    this.settings = settings;
    const group = 'Sound';
    settings.register(
      { id: 'sound.master', group, label: 'Overall volume', type: 'slider', default: 0.8, min: 0, max: 1, step: 0.02 },
      { id: 'sound.carOn', group, label: 'Engine and tyre sound', type: 'toggle', default: true },
      { id: 'sound.car', group, label: 'Engine and tyre volume', type: 'slider', default: 0.5, min: 0, max: 1, step: 0.02 },
      { id: 'sound.cabin', group, label: 'Quieter inside the car', type: 'slider', default: 0.8, min: 0, max: 1, step: 0.05, hint: 'How much the cockpit shuts out the engine, road, wind and rain. 0 sounds the same as outside.' },
      { id: 'sound.horn', group, label: 'Horn and indicator sound', type: 'toggle', default: true },
    );
    const limiter = this.ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.ratio.value = 8;
    this.car.connect(this.cabinTone).connect(this.cabin).connect(this.master);
    this.master.connect(limiter).connect(this.ctx.destination);
    settings.bind('sound.master', (v) => this.fade(this.master, (v as number) ** 2));
    const car = () => this.fade(this.car, settings.bool('sound.carOn') ? settings.num('sound.car') ** 2 * 2 : 0);
    settings.bind('sound.carOn', car);
    settings.bind('sound.car', car);
    // Browsers keep sound off until the player does something.
    const wake = () => { if (this.ctx.state === 'suspended') void this.ctx.resume(); };
    for (const e of ['pointerdown', 'keydown']) addEventListener(e, wake);
  }

  /** Tells the mix where the listener is, once per picture. */
  sit(inside: boolean): void {
    const muffle = inside ? this.settings.num('sound.cabin') : 0;
    if (muffle === this.muffle) return;
    this.muffle = muffle;
    this.cabinTone.frequency.setTargetAtTime(OPEN * (420 / OPEN) ** muffle, this.ctx.currentTime, 0.06);
    this.fade(this.cabin, lerp(1, 0.3, muffle), 0.06);
  }

  fade(node: GainNode, value: number, seconds = 0.05): void {
    node.gain.setTargetAtTime(value, this.ctx.currentTime, seconds);
  }
}

/** Engine loop: eight engine turns, each firing slightly different so it does not buzz. */
function engineLoop(ctx: AudioContext, sound: EngineSound): AudioBuffer {
  const turns = 8;
  const length = Math.round((ctx.sampleRate * turns * 60) / LOOP_RPM);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const out = buffer.getChannelData(0);
  const rand = mulberry32(7);
  const fires = turns * sound.fires, k = sound.note / 68;
  for (let n = 0; n < fires; n++) {
    const start = Math.round((n / fires) * length);
    const cylinder = (1 - sound.uneven * [0, 0.75, 0.29, 1][n % 4]!) * (0.94 + rand() * 0.12);
    const span = Math.round(ctx.sampleRate * 0.055);
    let rasp = 0;
    for (let i = 0; i < span; i++) {
      const t = i / ctx.sampleRate;
      rasp = rasp * 0.82 + (rand() * 2 - 1) * 0.18;
      const body = Math.sin(2 * Math.PI * 68 * k * t) * Math.exp(-t * 42 * k) + 0.55 * Math.sin(2 * Math.PI * 139 * k * t + 0.4) * Math.exp(-t * 60 * k)
        + 0.25 * Math.sin(2 * Math.PI * 310 * k * t) * Math.exp(-t * 95 * k);
      // The dry knock of a diesel.
      const knock = sound.knock * 0.4 * Math.sin(2 * Math.PI * 1150 * t) * Math.exp(-t * 260);
      out[(start + i) % length]! += cylinder * (body + knock + rasp * sound.rasp * Math.exp(-t * 80));
    }
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < length; i++) out[i]! /= peak;
  return buffer;
}

function noiseLoop(ctx: AudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const out = buffer.getChannelData(0);
  const rand = mulberry32(11);
  for (let i = 0; i < out.length; i++) out[i] = rand() * 2 - 1;
  return buffer;
}

export class CarAudio {
  readonly meter: AnalyserNode;
  private mix: AudioMix;
  private engine: AudioBufferSourceNode;
  private engineGain: GainNode;
  private engineTone: BiquadFilterNode;
  private road: GainNode;
  private roadTone: BiquadFilterNode;
  private squeal: GainNode;
  private squealTone: BiquadFilterNode;
  private thud: GainNode;
  private noises: GainNode;
  private hornGain: GainNode;
  private hornTones: OscillatorNode[];
  private tick: GainNode;
  private loops = new Map<string, AudioBuffer>();
  private sound: EngineSound;
  private redline: number;

  constructor(mix: AudioMix, settings: SettingsRegistry, car: GarageCar) {
    this.sound = car.sound;
    this.redline = car.spec.redlineRpm;
    this.mix = mix;
    const { ctx } = mix;
    const loop = (buffer: AudioBuffer) => {
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      node.loop = true;
      node.start();
      return node;
    };
    const filter = (type: BiquadFilterType, freq: number, q: number) => new BiquadFilterNode(ctx, { type, frequency: freq, Q: q });
    const quiet = () => new GainNode(ctx, { gain: 0 });

    this.engineTone = filter('lowpass', 500, 0.6);
    this.engineGain = quiet();
    this.engineTone.connect(this.engineGain).connect(mix.car);
    this.engine = this.startEngine(car);

    const noise = loop(noiseLoop(ctx));
    this.roadTone = filter('lowpass', 300, 0.3);
    this.road = quiet();
    noise.connect(this.roadTone).connect(this.road).connect(mix.car);
    this.squealTone = filter('bandpass', 950, 9);
    this.squeal = quiet();
    noise.connect(this.squealTone).connect(this.squeal).connect(mix.car);
    this.thud = quiet();
    noise.connect(filter('lowpass', 140, 1)).connect(this.thud).connect(mix.car);

    // Horn and indicator have a switch of their own and are not part of the engine volume.
    this.noises = quiet();
    this.noises.connect(mix.master);
    settings.bind('sound.horn', (v) => mix.fade(this.noises, v ? 0.5 : 0));
    this.hornGain = quiet();
    const hornTone = filter('lowpass', 1900, 0.8);
    hornTone.connect(this.hornGain).connect(this.noises);
    this.hornTones = car.sound.horn.map((frequency) => { const o = new OscillatorNode(ctx, { type: 'sawtooth', frequency }); o.connect(hornTone); o.start(); return o; });
    this.tick = quiet();
    noise.connect(filter('bandpass', 2100, 5)).connect(this.tick).connect(this.noises);

    this.meter = ctx.createAnalyser();
    mix.car.connect(this.meter);
  }

  private startEngine(car: GarageCar): AudioBufferSourceNode {
    let buffer = this.loops.get(car.id);
    if (!buffer) this.loops.set(car.id, (buffer = engineLoop(this.mix.ctx, car.sound)));
    const node = this.mix.ctx.createBufferSource();
    node.buffer = buffer;
    node.loop = true;
    node.connect(this.engineTone);
    node.start();
    return node;
  }
  /** Another car, another engine and horn. */
  fit(car: GarageCar): void {
    this.engine.stop();
    this.engine.disconnect();
    this.sound = car.sound;
    this.redline = car.spec.redlineRpm;
    this.engine = this.startEngine(car);
    this.hornTones.forEach((o, k) => { o.frequency.value = car.sound.horn[k]!; });
  }

  horn(on: boolean): void { this.mix.fade(this.hornGain, on ? 0.16 : 0, on ? 0.012 : 0.04); }
  /** The relay of the indicators: a click each time the lamp goes on or off. */
  click(on: boolean): void {
    const now = this.mix.ctx.currentTime, { gain } = this.tick;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(on ? 0.55 : 0.35, now);
    gain.setTargetAtTime(0, now + 0.002, 0.006);
  }

  update(rpm: number, load: number, speed: number, skid: number, bump: number, paused: boolean): void {
    const now = this.mix.ctx.currentTime;
    const to = (p: AudioParam, v: number, time = 0.04) => p.setTargetAtTime(v, now, time);
    if (paused) {
      for (const g of [this.engineGain, this.road, this.squeal]) to(g.gain, 0, 0.1);
      return;
    }
    const r = clamp(rpm / this.redline, 0, 1), s = this.sound;
    const v = clamp(Math.abs(speed) / 60, 0, 1);
    to(this.engine.playbackRate, rpm / LOOP_RPM);
    to(this.engineTone.frequency, lerp(s.dull, s.bright, r) + load * lerp(500, 2600, r) * (s.bright / 900));
    to(this.engineGain.gain, (0.16 + 0.2 * r + load * 0.3) * s.gain);
    to(this.road.gain, v ** 1.3 * 0.42);
    to(this.roadTone.frequency, 160 + v * 900);
    to(this.squeal.gain, skid ** 1.5 * 0.9, 0.05);
    to(this.squealTone.frequency, 760 + v * 420 + skid * 160);
    if (bump > 1.2) {
      this.thud.gain.cancelScheduledValues(now);
      this.thud.gain.setValueAtTime(clamp(bump / 5, 0.2, 1.6), now);
      this.thud.gain.setTargetAtTime(0, now + 0.02, 0.07);
    }
  }
}
