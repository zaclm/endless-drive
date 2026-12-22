import { mulberry32 } from '../sim/core/rng.ts';
import { clamp, lerp } from '../sim/core/maths.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';

const LOOP_RPM = 2000;

/** Owns the audio context and the volume mix. The radio joins the same mix in phase 3. */
export class AudioMix {
  readonly ctx = new AudioContext({ latencyHint: 'interactive' });
  readonly master = this.ctx.createGain();
  readonly car = this.ctx.createGain();

  constructor(settings: SettingsRegistry) {
    const group = 'Sound';
    settings.register(
      { id: 'sound.master', group, label: 'Overall volume', type: 'slider', default: 0.8, min: 0, max: 1, step: 0.02 },
      { id: 'sound.carOn', group, label: 'Engine and tyre sound', type: 'toggle', default: true },
      { id: 'sound.car', group, label: 'Engine and tyre volume', type: 'slider', default: 0.5, min: 0, max: 1, step: 0.02 },
    );
    const limiter = this.ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.ratio.value = 8;
    this.car.connect(this.master);
    this.master.connect(limiter).connect(this.ctx.destination);
    settings.bind('sound.master', (v) => this.fade(this.master, (v as number) ** 2));
    const car = () => this.fade(this.car, settings.bool('sound.carOn') ? settings.num('sound.car') ** 2 * 2 : 0);
    settings.bind('sound.carOn', car);
    settings.bind('sound.car', car);
    // Browsers keep sound off until the player does something.
    const wake = () => { if (this.ctx.state === 'suspended') void this.ctx.resume(); };
    for (const e of ['pointerdown', 'keydown']) addEventListener(e, wake);
  }

  fade(node: GainNode, value: number, seconds = 0.05): void {
    node.gain.setTargetAtTime(value, this.ctx.currentTime, seconds);
  }
}

/** Engine loop: eight engine turns of a four-cylinder, each firing slightly different so it does not buzz. */
function engineLoop(ctx: AudioContext): AudioBuffer {
  const turns = 8;
  const length = Math.round((ctx.sampleRate * turns * 60) / LOOP_RPM);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const out = buffer.getChannelData(0);
  const rand = mulberry32(7);
  const fires = turns * 2;
  for (let n = 0; n < fires; n++) {
    const start = Math.round((n / fires) * length);
    const cylinder = [1, 0.82, 0.93, 0.76][n % 4]! * (0.94 + rand() * 0.12);
    const span = Math.round(ctx.sampleRate * 0.055);
    let rasp = 0;
    for (let i = 0; i < span; i++) {
      const t = i / ctx.sampleRate;
      rasp = rasp * 0.82 + (rand() * 2 - 1) * 0.18;
      const body = Math.sin(2 * Math.PI * 68 * t) * Math.exp(-t * 42) + 0.55 * Math.sin(2 * Math.PI * 139 * t + 0.4) * Math.exp(-t * 60)
        + 0.25 * Math.sin(2 * Math.PI * 310 * t) * Math.exp(-t * 95);
      out[(start + i) % length]! += cylinder * (body + rasp * 0.5 * Math.exp(-t * 80));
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

  constructor(mix: AudioMix) {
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

    this.engine = loop(engineLoop(ctx));
    this.engineTone = filter('lowpass', 500, 0.6);
    this.engineGain = quiet();
    this.engine.connect(this.engineTone).connect(this.engineGain).connect(mix.car);

    const noise = loop(noiseLoop(ctx));
    this.roadTone = filter('lowpass', 300, 0.3);
    this.road = quiet();
    noise.connect(this.roadTone).connect(this.road).connect(mix.car);
    this.squealTone = filter('bandpass', 950, 9);
    this.squeal = quiet();
    noise.connect(this.squealTone).connect(this.squeal).connect(mix.car);
    this.thud = quiet();
    noise.connect(filter('lowpass', 140, 1)).connect(this.thud).connect(mix.car);

    this.meter = ctx.createAnalyser();
    mix.car.connect(this.meter);
  }

  update(rpm: number, load: number, speed: number, skid: number, bump: number, paused: boolean): void {
    const now = this.mix.ctx.currentTime;
    const to = (p: AudioParam, v: number, s = 0.04) => p.setTargetAtTime(v, now, s);
    if (paused) {
      for (const g of [this.engineGain, this.road, this.squeal]) to(g.gain, 0, 0.1);
      return;
    }
    const r = clamp(rpm / 6500, 0, 1);
    const v = clamp(Math.abs(speed) / 60, 0, 1);
    to(this.engine.playbackRate, rpm / LOOP_RPM);
    to(this.engineTone.frequency, lerp(260, 900, r) + load * lerp(500, 2600, r));
    to(this.engineGain.gain, 0.16 + 0.2 * r + load * 0.3);
    to(this.road.gain, v ** 1.3 * 0.5);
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
