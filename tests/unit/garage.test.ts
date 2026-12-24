import assert from 'node:assert/strict';
import test from 'node:test';
import RAPIER from '@dimforge/rapier3d-compat';
import { GARAGE, rideHeight } from '../../src/sim/car/garage.ts';
import { Cruise, Indicators } from '../../src/sim/car/helpers.ts';
import type { DriveInput } from '../../src/sim/car/drive.ts';
import { AutoScale, lighter, presetFor, PRESETS, presetOf } from '../../src/sim/core/presets.ts';
import { TUNING_FIELDS } from '../../src/sim/car/spec.ts';
import { createPhysics, STEP, Vehicle } from '../../src/game/vehicle.ts';

const idle: DriveInput = { throttle: 0, brake: 0, handbrake: 0, steer: 0 };

/** The car on a flat floor, or on a long slope of `rise` metres per metre. */
async function stand(k: number, rise = 0) {
  const { world, ground } = await createPhysics();
  if (rise) {
    ground.setEnabled(false);
    const a = Math.atan(rise);
    world.createCollider(RAPIER.ColliderDesc.cuboid(60, 1, 9000).setTranslation(0, -Math.cos(a), Math.sin(a)).setRotation({ x: -Math.sin(a / 2), y: 0, z: 0, w: Math.cos(a / 2) }).setFriction(1));
  }
  const car = new Vehicle(world, structuredClone(GARAGE[k]!.spec), { x: 0, y: 1, z: 0 });
  const run = (seconds: number, input: () => Partial<DriveInput>, stop: () => boolean = () => false) => {
    let n = 0;
    for (; n < seconds / STEP && !stop(); n++) { car.update({ ...idle, ...input() }); world.step(); }
    return n * STEP;
  };
  run(2, () => ({ handbrake: 1 }));
  return { world, car, run };
}

test('the four cars are clearly different to drive, and all of them are safe', async () => {
  const seen: { id: string; sprint: number; top: number; stop: number; turn: number }[] = [];
  for (let k = 0; k < GARAGE.length; k++) {
    const { id, spec } = GARAGE[k]!, { car, run } = await stand(k);
    for (const f of TUNING_FIELDS) assert.ok(spec.tuning[f.key] >= f.min && spec.tuning[f.key] <= f.max, `${id}: ${f.key} fits its slider`);
    assert.ok(Math.abs(car.body.translation().y - rideHeight(spec)) < 0.02, `${id} stands at ${car.body.translation().y.toFixed(3)}, drawn at ${rideHeight(spec).toFixed(3)}`);
    const sprint = run(40, () => ({ throttle: 1 }), () => car.speed > 100 / 3.6);
    run(70, () => ({ throttle: 1 }));
    const top = car.speed * 3.6;
    run(30, () => ({ brake: 1 }), () => car.speed < 100 / 3.6);
    const from = car.body.translation().z;
    run(12, () => ({ brake: 1 }), () => car.speed < 0.3);
    const stop = car.body.translation().z - from;
    // Full steering at 50 and at top speed must never put it on its side.
    let lean = 1;
    run(20, () => ({ throttle: 0.6 }), () => car.speed > 14);
    const yaw0 = car.yaw;
    run(1, () => ({ throttle: 0.3, steer: 1 }), () => { lean = Math.min(lean, car.upright); return false; });
    const turn = Math.abs(Math.atan2(Math.sin(car.yaw - yaw0), Math.cos(car.yaw - yaw0)));
    run(40, () => ({ throttle: 1 }));
    run(4, () => ({ throttle: 1, steer: 1 }), () => { lean = Math.min(lean, car.upright); return false; });
    run(3, () => ({ steer: -1, handbrake: 1 }), () => { lean = Math.min(lean, car.upright); return false; });
    assert.ok(lean > 0.9, `${id} leaned to ${lean.toFixed(2)}`);
    seen.push({ id, sprint, top, stop, turn });
  }
  console.log('    ' + seen.map((s) => `${s.id}: 0-100 in ${s.sprint.toFixed(1)} s, ${s.top.toFixed(0)} km/h, stops in ${s.stop.toFixed(0)} m, turns ${s.turn.toFixed(2)} rad`).join('\n    '));
  const [sedan, sport, taxi, offroad] = seen as [typeof seen[0], typeof seen[0], typeof seen[0], typeof seen[0]];
  assert.ok(sport.sprint < sedan.sprint * 0.75 && sport.top > sedan.top + 25 && sport.stop < sedan.stop);
  assert.ok(taxi.sprint > 13 && taxi.sprint < 25 && taxi.top > 130 && taxi.top < 175 && taxi.stop > sedan.stop + 3);
  assert.ok(offroad.sprint > sedan.sprint + 1.5 && offroad.sprint < 14 && offroad.top > 150 && offroad.top < sedan.top);
  assert.ok(sport.turn > taxi.turn * 1.15);
});

test('one car becomes another while driving, without losing speed or place', async () => {
  const { car, run } = await stand(0);
  run(9, () => ({ throttle: 1 }));
  for (const k of [1, 2, 3, 0]) {
    const before = { ...car.body.translation() }, speed = car.speed, spec = structuredClone(GARAGE[k]!.spec);
    car.become(spec, rideHeight(spec) - rideHeight(car.spec));
    run(0.1, () => ({ throttle: 0.3 }));
    assert.ok(Math.abs(car.speed - speed) < 2);
    assert.ok(Math.hypot(car.body.translation().x - before.x, car.body.translation().z - before.z) < speed * 0.1 + 0.5);
    let bounce = 0;
    run(3, () => ({ throttle: 0.3 }), () => { bounce = Math.max(bounce, Math.abs(car.body.translation().y - rideHeight(spec))); return false; });
    assert.ok(bounce < 0.1 && car.upright > 0.99, `bounced ${bounce.toFixed(2)} m`);
  }
});

test('cruise control holds the speed on the flat and on hills, and lets go at the brake', async () => {
  for (let k = 0; k < GARAGE.length; k++) for (const rise of [0, 0.045, -0.045]) {
    const { car, run } = await stand(k, rise), cruise = new Cruise();
    run(60, () => ({ throttle: 1 }), () => car.speed > 25);
    cruise.toggle(car.speed);
    const want = cruise.target!;
    run(12, () => cruise.steer(idle, car.speed, STEP));
    let off = 0;
    run(40, () => cruise.steer(idle, car.speed, STEP), () => { off = Math.max(off, Math.abs(car.speed - want)); return false; });
    assert.ok(off < 1.1, `${GARAGE[k]!.id} on ${rise}: ${(off * 3.6).toFixed(1)} km/h off`);
    if (rise) continue;
    run(4, () => cruise.steer({ ...idle, throttle: 1 }, car.speed, STEP));
    assert.ok(car.speed > want + 1, 'the accelerator overrules it');
    assert.equal(cruise.target, want);
    run(0.1, () => cruise.steer({ ...idle, brake: 1 }, car.speed, STEP));
    assert.equal(cruise.target, null);
  }
  const c = new Cruise();
  c.toggle(3);
  assert.equal(c.target, null, 'not at walking speed');
});

test('indicators flash and go out after the turn', () => {
  const i = new Indicators();
  i.toggle(1);
  let flashes = 0, was = false;
  const go = (steer: number, seconds: number) => { for (let t = 0; t < seconds; t += STEP) { i.step(steer, STEP); if (i.lit && !was) flashes++; was = i.lit; } };
  go(0, 3);
  assert.ok(flashes >= 4 && flashes <= 5);
  assert.equal(i.side, 1);
  go(0.8, 1);
  go(0, 0.5);
  assert.equal(i.side, 0);
  i.toggle(-1); i.toggle(1);
  assert.equal(i.side, 1);
  i.toggle(1);
  assert.equal(i.side, 0);
});

test('graphics presets all set the same things and are recognised', () => {
  const ids = Object.keys(PRESETS.high).sort();
  for (const p of Object.values(PRESETS)) assert.deepEqual(Object.keys(p).sort(), ids);
  const values: Record<string, string | number | boolean> = { ...PRESETS.medium };
  assert.equal(presetOf((id) => values[id]!), 'medium');
  values['graphics.scale'] = 0.9;
  assert.equal(presetOf((id) => values[id]!), 'custom');
});

test('automatic resolution goes down when the graphics card is slow, comes back, and gives up when it does not help', () => {
  const run = (a: AutoScale, seconds: number, ms: (factor: number) => number) => { for (let t = 0; t < seconds;) { const m = ms(a.factor); a.push(m); t += m / 1000; } };
  // A graphics card that needs time for every pixel.
  const card = (work: number) => (f: number) => Math.max(16.7, work * f * f);
  const a = new AutoScale();
  run(a, 30, card(26));
  assert.ok(a.factor <= 0.85 && a.factor >= 0.7, `settled at ${a.factor}`);
  run(a, 240, card(12));
  assert.equal(a.factor, 1);
  const b = new AutoScale();
  run(b, 12, () => 30);
  assert.equal(b.factor, 1, 'a slow processor is not cured by a blurry picture');
  const c = new AutoScale();
  run(c, 60, card(15));
  assert.equal(c.factor, 1);
});

test('a graphics card that is far too slow gets a lighter preset instead of staying slow', () => {
  // Slow pictures of one second each: the "1 frame per second" case. It must react within ten of them.
  const a = new AutoScale();
  let n = 0;
  while (!a.overloaded && n < 60) { a.push(1000); n++; }
  assert.ok(n <= 10, `reacted after ${n} pictures`);
  assert.equal(a.factor, 0.6);
  // Too slow even at the lowest resolution: it stays there and asks for help, it does not jump back up.
  const b = new AutoScale();
  let seconds = 0;
  while (!b.overloaded && seconds < 120) { const ms = Math.max(16.7, 90 * b.factor ** 2); b.push(ms); seconds += ms / 1000; }
  assert.ok(seconds < 25, `asked after ${seconds.toFixed(0)} s`);
  assert.equal(b.factor, 0.6);
  // Single hitches never count.
  const c = new AutoScale();
  for (let k = 0; k < 4000; k++) c.push(k % 50 === 0 ? 400 : 16.7);
  assert.equal(c.factor, 1);
  assert.equal(c.overloaded, false);
});

test('every graphics card starts with a preset it can carry', () => {
  assert.equal(presetFor('builtin'), 'low');
  assert.equal(presetFor('software'), 'low');
  assert.equal(presetFor('strong'), 'high');
  assert.deepEqual([lighter('ultra'), lighter('high'), lighter('custom'), lighter('medium'), lighter('low')], ['high', 'medium', 'medium', 'low', null]);
});
