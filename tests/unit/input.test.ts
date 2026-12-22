import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AxisWatch, DEFAULT_BINDINGS, detectBinding, padProfile, parseBindings, readBinding, shapeSteer, type PadState,
} from '../../src/sim/input/bindings.ts';
import { newDriveState, rpmAt, stepDrive, steerLimit } from '../../src/sim/car/drive.ts';
import { parseTuning, SEDAN } from '../../src/sim/car/spec.ts';

const pad = (axes: number[], buttons: number[] = [], mapping = 'standard', id = 'pad'): PadState => ({ id, mapping, axes, buttons });

test('dead zone ignores a drifting stick but full stick is still full steering', () => {
  const s = { deadZone: 0.1, sensitivity: 1, curve: 1.5 };
  assert.equal(shapeSteer(0.09, s), 0);
  assert.equal(shapeSteer(-0.09, s), 0);
  assert.equal(shapeSteer(1, s), 1);
  assert.equal(shapeSteer(-1, s), -1);
  assert.ok(shapeSteer(0.11, s) < 0.02, 'no jump at the edge');
  assert.ok(shapeSteer(0.5, { ...s, sensitivity: 2 }) > shapeSteer(0.5, s));
});

test('pedals work normal, inverted and combined, and rest until first moved', () => {
  const inverted = { kind: 'axis', index: 0, rest: 1, full: -1 } as const;
  const p = (v: number) => pad([v], [], '');
  assert.equal(readBinding(inverted, [p(1)], p(1)), 0);
  assert.equal(readBinding(inverted, [p(0)], p(0)), 0.5);
  assert.equal(readBinding(inverted, [p(-1)], p(-1)), 1);
  assert.equal(readBinding({ kind: 'axis', index: 0, rest: 0, full: -1 }, [p(-0.5)], p(-0.5)), 0.5);
  const watch = new AxisWatch();
  assert.equal(readBinding(inverted, [p(0)], p(0), watch), 0, 'untouched pedal must not press itself');
  watch.see([p(1)]);
  assert.equal(readBinding(inverted, [p(0)], p(0), watch), 0.5);
});

test('remapping notices what moved', () => {
  assert.deepEqual(detectBinding([pad([0, 0], [0, 0])], [pad([0, 0], [0, 1])]), { kind: 'button', index: 1, pad: 'pad' });
  assert.deepEqual(detectBinding([pad([0, 0])], [pad([0.1, -0.9])]), { kind: 'axis', index: 1, rest: 0, full: -1, pad: 'pad' });
  assert.deepEqual(detectBinding([pad([0, 1])], [pad([0, -0.8])]), { kind: 'axis', index: 1, rest: 1, full: -1, pad: 'pad' });
  assert.equal(detectBinding([pad([0, 0])], [pad([0.3, 0])]), null);
});

test('a separate pedal set is read from its own device', () => {
  const wheel = pad([0.5], [], '', 'wheel'), pedals = pad([-1], [], '', 'pedals');
  assert.equal(readBinding({ kind: 'axis', index: 0, rest: 1, full: -1, pad: 'pedals' }, [wheel, pedals], wheel), 1);
  assert.equal(readBinding({ kind: 'axis', index: 0, rest: 1, full: -1, pad: 'gone' }, [wheel], wheel), 0);
});

test('profiles and saved bindings', () => {
  assert.equal(padProfile(pad([], [], 'standard')), 'controller');
  assert.equal(padProfile(pad([], [], '')), 'wheel');
  assert.deepEqual(parseBindings('nope'), DEFAULT_BINDINGS);
  const b = parseBindings('{"keyboard":{"camera":["KeyV"]},"wheel":{"brake":{"kind":"axis","index":"x"}}}');
  assert.deepEqual(b.keyboard.camera, ['KeyV']);
  assert.deepEqual(b.wheel.brake, DEFAULT_BINDINGS.wheel.brake);
});

test('gearbox goes up and down through the gears without hunting', () => {
  const s = newDriveState(SEDAN);
  let speed = 0, changes = 0, last = 1;
  for (let i = 0; i < 60 * 40; i++) {
    stepDrive(s, { throttle: 0.7, brake: 0, handbrake: 0, steer: 0 }, SEDAN, speed, 1 / 60);
    speed = Math.min(33, speed + 3 / 60);
    if (s.gear !== last) { changes++; last = s.gear; }
    assert.ok(s.rpm <= SEDAN.redlineRpm);
  }
  assert.ok(s.gear >= 4 && changes === s.gear - 1, `${changes} changes to reach gear ${s.gear}`);
  assert.ok(rpmAt(SEDAN, 1, 10) > rpmAt(SEDAN, 2, 10));
});

test('steering lock shrinks smoothly with speed', () => {
  let last = Infinity;
  for (let v = 0; v < 70; v++) { const a = steerLimit(SEDAN, v); assert.ok(a <= last && a > 0.02); last = a; }
});

test('saved tuning ignores nonsense', () => {
  const t = parseTuning('{"gripRear":0.9,"mass":1,"peakTorque":99999,"brakeForce":"x"}', SEDAN.tuning);
  assert.deepEqual(t, { ...SEDAN.tuning, gripRear: 0.9 });
});
