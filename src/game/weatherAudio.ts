import { mulberry32 } from '../sim/core/rng.ts';
import { clamp, lerp } from '../sim/core/maths.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import type { Strike } from '../sim/weather/weather.ts';
import type { AudioMix } from './carAudio.ts';

/** Rain on the roof, water under the tyres, wind, wipers and thunder. All made from filtered noise. */
export class WeatherAudio {
  readonly bus: GainNode;
  private mix: AudioMix;
  private noise: AudioBuffer;
  private rain: GainNode;
  private rainTone: BiquadFilterNode;
  private patter: GainNode;
  private spray: GainNode;
  private sprayTone: BiquadFilterNode;
  private wind: GainNode;
  private windTone: BiquadFilterNode;
  private wiper: GainNode;
  private lastBlade = 0;

  constructor(mix: AudioMix, settings: SettingsRegistry) {
    this.mix = mix;
    const { ctx } = mix;
    settings.register(
      { id: 'sound.weatherOn', group: 'Sound', label: 'Rain and thunder sound', type: 'toggle', default: true },
      { id: 'sound.weather', group: 'Sound', label: 'Rain and thunder volume', type: 'slider', default: 0.5, min: 0, max: 1, step: 0.02 },
    );
    this.bus = new GainNode(ctx, { gain: 0 });
    this.bus.connect(mix.master);
    const level = () => mix.fade(this.bus, settings.bool('sound.weatherOn') ? settings.num('sound.weather') ** 2 * 2 : 0);
    settings.bind('sound.weatherOn', level);
    settings.bind('sound.weather', level);

    const rand = mulberry32(29), length = ctx.sampleRate * 3;
    this.noise = ctx.createBuffer(1, length, ctx.sampleRate);
    const plain = this.noise.getChannelData(0);
    for (let i = 0; i < length; i++) plain[i] = rand() * 2 - 1;
    // Separate drops hitting the roof.
    const drops = ctx.createBuffer(1, length, ctx.sampleRate), out = drops.getChannelData(0);
    for (let n = 0; n < 420; n++) {
      const at = Math.floor(rand() * length), hz = 900 + rand() * 2600, loud = rand() ** 3;
      for (let i = 0; i < 500; i++) out[(at + i) % length]! += loud * Math.sin((2 * Math.PI * hz * i) / ctx.sampleRate) * Math.exp(-i / 60);
    }
    const loop = (buffer: AudioBuffer) => { const n = new AudioBufferSourceNode(ctx, { buffer, loop: true }); n.start(); return n; };
    const filter = (type: BiquadFilterType, frequency: number, Q = 0.5) => new BiquadFilterNode(ctx, { type, frequency, Q });
    const quiet = () => { const g = new GainNode(ctx, { gain: 0 }); g.connect(this.bus); return g; };
    const source = loop(this.noise);
    this.rain = quiet();
    this.rainTone = filter('lowpass', 3000);
    source.connect(filter('highpass', 500)).connect(this.rainTone).connect(this.rain);
    this.patter = quiet();
    loop(drops).connect(this.patter);
    this.spray = quiet();
    this.sprayTone = filter('bandpass', 2400, 0.6);
    source.connect(this.sprayTone).connect(this.spray);
    this.wind = quiet();
    this.windTone = filter('bandpass', 300, 1.2);
    source.connect(this.windTone).connect(this.wind);
    this.wiper = quiet();
    source.connect(filter('bandpass', 700, 2)).connect(this.wiper);
  }

  update(rain: number, wet: number, wind: number, blade: number, speed: number, inside: boolean, dt: number, now: number, paused: boolean): void {
    const t = this.mix.ctx.currentTime, to = (p: AudioParam, v: number, s = 0.15) => p.setTargetAtTime(v, t, s);
    if (paused) { for (const g of [this.rain, this.patter, this.spray, this.wind, this.wiper]) to(g.gain, 0); return; }
    const v = clamp(Math.abs(speed) / 40, 0, 1), { muffle } = this.mix;
    to(this.rain.gain, rain * (inside ? 0.16 : 0.24));
    to(this.rainTone.frequency, inside ? 1500 : 5200);
    to(this.patter.gain, rain * (inside ? 0.5 : 0.16));
    to(this.spray.gain, wet * v ** 1.2 * lerp(0.24, 0.1, muffle));
    to(this.sprayTone.frequency, lerp(2400, 500, muffle));
    const gust = 0.6 + 0.4 * Math.sin(now * 0.0007) * Math.sin(now * 0.00043 + 1);
    to(this.wind.gain, Math.max(0, wind - 0.3) * lerp(0.55, 0.25, muffle) * gust, 0.5);
    to(this.windTone.frequency, lerp(220, 420, gust), 0.5);
    const swing = dt > 0 ? clamp(Math.abs(blade - this.lastBlade) / dt / 4, 0, 1) : 0;
    this.lastBlade = blade;
    to(this.wiper.gain, swing * (inside ? 0.12 : 0.03), 0.03);
  }

  /** Thunder arrives later and duller the further away the lightning was. */
  thunder(s: Strike): void {
    const { ctx } = this.mix, near = 1 - clamp((s.distance - 500) / 3500, 0, 1), at = ctx.currentTime + s.distance / 343, rand = mulberry32(s.seed);
    const long = lerp(5.5, 3.2, near);
    const source = new AudioBufferSourceNode(ctx, { buffer: this.noise, loop: true, playbackRate: 0.5 + rand() * 0.2 });
    const tone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 100, Q: 0.4 }), gain = new GainNode(ctx, { gain: 0 });
    tone.frequency.setValueAtTime(lerp(220, 1500, near), at);
    tone.frequency.exponentialRampToValueAtTime(70, at + long * 0.6);
    gain.gain.setValueAtTime(0, at);
    // A few rolls, each quieter than the last.
    for (let k = 0, when = at; k < 5; k++, when += 0.25 + rand() * 0.7) {
      gain.gain.linearRampToValueAtTime(lerp(0.5, 1.9, near) * 0.72 ** k * (0.7 + rand() * 0.3), when + lerp(0.25, 0.03, near));
      gain.gain.exponentialRampToValueAtTime(0.12 * 0.72 ** k, when + 0.24);
    }
    gain.gain.linearRampToValueAtTime(0, at + long + 1);
    source.connect(tone).connect(gain).connect(this.bus);
    source.start(at, rand() * 2);
    source.stop(at + long + 1.1);
  }
}
