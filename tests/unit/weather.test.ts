import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceHour, clockText, skyAt, sunDirection } from '../../src/sim/weather/sky.ts';
import { flash, newWeather, spells, stepWeather, strikes, visibility, WEATHER_KINDS, wetGrip, newWipers, stepWipers, wiperAngle, type WeatherState } from '../../src/sim/weather/weather.ts';
import { seedFromText } from '../../src/sim/world/noise.ts';

test('the sun rises at 6, is highest around noon and sets at 18; it is dark at night and light by day', () => {
  assert.ok(Math.abs(sunDirection(6)[1]) < 0.01 && Math.abs(sunDirection(18)[1]) < 0.01);
  assert.ok(sunDirection(12)[1] > 0.7 && sunDirection(0)[1] < -0.7);
  assert.equal(skyAt(12).night, 0);
  assert.equal(skyAt(23).night, 1);
  assert.ok(skyAt(19).night > 0.8, 'street lights are on soon after sunset');
  assert.ok(skyAt(12).lightPower > 10 * skyAt(23).lightPower);
  assert.ok(skyAt(0).stars > 0.9 && skyAt(12).stars === 0 && skyAt(0, 1).stars === 0);
});

test('the sky never jumps: every value changes smoothly round the whole day in every weather', () => {
  for (const [cloud, murk] of [[0, 0], [0.8, 0.1], [1, 0.4], [0.7, 1]] as const) {
    let last = skyAt(0, cloud, murk);
    for (let m = 1; m <= 1440 * 4; m++) {
      const now = skyAt((m / 240) % 24, cloud, murk);
      for (const key of ['zenith', 'horizon', 'glow', 'ambientSky', 'ambientGround'] as const) now[key].forEach((v, i) => {
        assert.ok(v >= 0 && Math.abs(v - last[key][i]!) < 0.02, `${key} jumps at ${clockText(m / 240)}`);
      });
      assert.ok(Math.abs(now.lightPower - last.lightPower) < 0.06 && Math.abs(now.night - last.night) < 0.04);
      last = now;
    }
  }
});

test('a day takes as long as asked, and the clock reads like a clock', () => {
  let h = 17.5;
  for (let s = 0; s < 48 * 60 * 10; s++) h = advanceHour(h, 0.1, 48);
  assert.ok(Math.abs(h - 17.5) < 1e-3, 'back at the same hour after 48 minutes');
  assert.equal(clockText(17.5), '17:30');
  assert.equal(clockText(0), '00:00');
});

test('weather follows a plan that belongs to the city, has every kind, and rain needs clouds first', () => {
  const kinds = new Set<string>();
  for (const name of ['zac', 'a', 'b', 'night']) {
    const plan = spells(seedFromText(name), 6 * 3600);
    assert.deepEqual(spells(seedFromText(name), 6 * 3600), plan);
    plan.forEach((s, i) => {
      kinds.add(s.kind);
      assert.ok(s.to - s.from > 150 && s.to - s.from < 400);
      if (i && (s.kind === 'rain' || s.kind === 'storm')) assert.notEqual(plan[i - 1]!.kind, 'clear');
    });
  }
  assert.deepEqual([...kinds].sort(), [...WEATHER_KINDS].sort());
});

test('changes are gradual, the road gets wet in rain and dries after it, and grip follows', () => {
  const s: WeatherState = newWeather('clear');
  let last = { ...s }, cloudAtRain = 1;
  const run = (kind: Parameters<typeof stepWeather>[1], seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      stepWeather(s, kind, 1 / 60);
      for (const k of ['cloud', 'rain', 'fog', 'wet'] as const) assert.ok(Math.abs(s[k] - last[k]) < 0.003, `${k} jumps`);
      if (s.rain > 0 && last.rain === 0) cloudAtRain = s.cloud;
      last = { ...s };
    }
  };
  assert.equal(wetGrip(s.wet, s.rain), 1);
  run('storm', 90);
  assert.ok(cloudAtRain > 0.69, 'clouds came first');
  assert.deepEqual([s.wet, s.rain, s.thunder], [1, 1, 1]);
  assert.ok(wetGrip(s.wet, s.rain) < 0.8 && wetGrip(s.wet, s.rain) > 0.65, 'slippery but never ice');
  run('clear', 60);
  assert.equal(s.rain, 0);
  assert.ok(s.wet > 0.4, 'still wet a minute later');
  run('clear', 200);
  assert.equal(s.wet, 0);
});

test('fog closes in, lightning belongs to the seed and is short, wipers sweep and rest', () => {
  assert.ok(visibility(0) > 5e4 && visibility(1) < 120 && visibility(0.3) > 300);
  for (let f = 0.02; f < 1; f += 0.01) assert.ok(visibility(f + 0.01) <= visibility(f) + 1e-6);
  const a = strikes(5, 100, 400);
  assert.deepEqual(a, strikes(5, 100, 400));
  assert.ok(a.length > 10 && a.length < 40);
  assert.deepEqual([...strikes(5, 100, 250), ...strikes(5, 250, 400)], a, 'no strike is lost or doubled between frames');
  assert.ok(flash(0.01, 3) > 0.5 && flash(0.6, 3) === 0 && flash(-1, 3) === 0);
  const w = newWipers();
  let top = 0, rests = 0, last = wiperAngle(w);
  for (let t = 0; t < 40; t += 1 / 60) {
    stepWipers(w, t < 20 ? 0.2 : 1, true, 1 / 60);
    const a = wiperAngle(w);
    assert.ok(a >= 0 && a <= 1 && Math.abs(a - last) < 0.08, 'blades never jump');
    top = Math.max(top, a);
    if (a === 0 && t < 20) rests++;
    last = a;
  }
  assert.ok(top > 0.99 && rests > 200);
  for (let t = 0; t < 5; t += 1 / 60) stepWipers(w, 1, false, 1 / 60);
  assert.equal(wiperAngle(w), 0, 'switched off, they finish the stroke and park');
});
