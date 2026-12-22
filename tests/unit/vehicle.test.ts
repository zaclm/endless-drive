import assert from 'node:assert/strict';
import test from 'node:test';
import { createPhysics, STEP, Vehicle } from '../../src/game/vehicle.ts';
import type { DriveInput } from '../../src/sim/car/drive.ts';
import { SEDAN } from '../../src/sim/car/spec.ts';
import { clamp, wrapAngle } from '../../src/sim/core/maths.ts';

const idle: DriveInput = { throttle: 0, brake: 0, handbrake: 0, steer: 0 };
async function rig() {
  const { world } = await createPhysics();
  const car = new Vehicle(world, structuredClone(SEDAN));
  const run = (seconds: number, input: Partial<DriveInput> | (() => Partial<DriveInput>), each?: (t: number) => boolean | void) => {
    for (let i = 0; i < seconds / STEP; i++) {
      car.update({ ...idle, ...(typeof input === 'function' ? input() : input) });
      world.step();
      if (each?.(i * STEP)) return i * STEP;
    }
    return seconds;
  };
  run(1, {});
  return { world, car, run };
}
const kmh = (car: Vehicle) => car.speed * 3.6;

test('parked car stays put', async () => {
  const { car, run } = await rig();
  const a = { ...car.body.translation() };
  run(20, {});
  const b = car.body.translation();
  assert.ok(Math.hypot(b.x - a.x, b.z - a.z) < 0.02);
});

test('acceleration, top speed and braking are in a believable range', async () => {
  const { car, run } = await rig();
  const t100 = run(30, { throttle: 1 }, () => kmh(car) > 100);
  assert.ok(t100 > 5 && t100 < 10, `0-100 took ${t100.toFixed(1)} s`);
  run(60, { throttle: 1 });
  assert.ok(kmh(car) > 195 && kmh(car) < 260, `top speed ${kmh(car).toFixed(0)}`);
  run(30, { brake: 1 }, () => kmh(car) < 100);
  const from = { ...car.body.translation() };
  run(10, { brake: 1 }, () => car.speed < 0.3);
  const to = car.body.translation();
  const metres = Math.hypot(to.x - from.x, to.z - from.z);
  assert.ok(metres > 28 && metres < 52, `100-0 took ${metres.toFixed(0)} m`);
  run(3, { brake: 1 });
  assert.ok(car.speed < -2, 'holding the brake reverses');
  run(4, { throttle: 1 });
  assert.ok(car.speed > 3, 'throttle leaves reverse');
});

test('steering right turns right, and 180 km/h with full steering stays calm', async () => {
  const { car, run } = await rig();
  run(60, { throttle: 1 }, () => kmh(car) > 180);
  const yaw = car.yaw;
  let worstSide = 0;
  run(3, { throttle: 0.5, steer: 1 }, () => { worstSide = Math.max(worstSide, Math.abs(car.sideSpeed)); });
  // Forward is +Z and left is +X, so turning right lowers the yaw angle.
  assert.ok(wrapAngle(car.yaw - yaw) < -0.3);
  assert.ok(worstSide < 4, `slid sideways at ${worstSide.toFixed(1)} m/s`);
  assert.ok(car.upright > 0.98);
});

test('violent left-right steering at every speed never rolls or spins the car', async () => {
  const { car, run } = await rig();
  let clock = 0;
  run(60, () => { clock += STEP; return { throttle: 0.8, steer: Math.sin(clock * 5) > 0 ? 1 : -1 }; }, () => {
    assert.ok(car.upright > 0.95);
    const slide = Math.abs(Math.atan2(car.sideSpeed, Math.abs(car.speed) + 0.5));
    assert.ok(slide < 0.6 || Math.abs(car.speed) < 3, `slid ${slide.toFixed(2)} rad`);
  });
});

test('handbrake swings the tail out, and letting go recovers', async () => {
  const { car, run } = await rig();
  run(20, { throttle: 0.8 }, () => kmh(car) > 65);
  let slide = 0;
  run(0.8, { steer: 1, handbrake: 1 }, () => { slide = Math.max(slide, Math.abs(car.sideSpeed)); });
  assert.ok(slide > 2.5, `only ${slide.toFixed(1)} m/s of slide`);
  assert.ok(car.skid > 0.5);
  run(2.5, { throttle: 0.3 });
  assert.ok(Math.abs(car.sideSpeed) < 1.5, `still sliding at ${car.sideSpeed.toFixed(1)}`);
  assert.ok(car.upright > 0.98);
});

test('hitting a wall bumps the car and leaves it driveable', async () => {
  const { world, car, run } = await rig();
  const { default: R } = await import('@dimforge/rapier3d-compat');
  world.createCollider(R.ColliderDesc.cuboid(50, 5, 1).setTranslation(0, 5, 150));
  let bump = 0;
  run(14, { throttle: 1 }, () => { bump = Math.max(bump, car.bump); });
  assert.ok(bump > 3, 'the hit is felt');
  assert.ok(car.body.translation().z < 150, 'does not go through');
  assert.ok(car.upright > 0.9);
  run(5, { brake: 1 });
  assert.ok(car.speed < -2, 'can back away');
});

test('ten simulated minutes of figure eights: stays on the line, never flips, keeps flowing', async () => {
  const { car, run } = await rig();
  const R = 34;
  car.place(0, 0, 0);
  let side = 1; // 1 = circle on the +X side, driven anticlockwise seen from above
  let laps = 0, worst = 0, slowest = 99, armed = false, lastZ = 0;
  run(600, () => {
    const p = car.body.translation();
    if (Math.abs(p.x) > R) armed = true;
    // The circles touch at the centre: swap circles when the car comes back through it.
    if (armed && Math.abs(p.x) < 8 && lastZ < 0 && p.z >= 0) { side = -side; laps++; armed = false; }
    lastZ = p.z;
    // Follow the circle: aim along its tangent and correct towards its radius.
    const dx = p.x - side * R, dz = p.z;
    const dist = Math.hypot(dx, dz) || 1;
    const tangent = Math.atan2(side * dz, -side * dx);
    const aim = tangent + side * clamp((dist - R) * 0.08, -0.6, 0.6);
    const error = wrapAngle(aim - car.yaw);
    const wheel = Math.atan((2 * car.spec.halfWheelbase) / R) * side + error * 1.2;
    if (laps > 0) { worst = Math.max(worst, Math.abs(dist - R)); slowest = Math.min(slowest, car.speed); }
    return { throttle: clamp((14 - car.speed) * 0.5, 0, 1), steer: clamp(-wheel / 0.16, -1, 1) };
  }, () => { assert.ok(car.upright > 0.97 && Number.isFinite(car.speed)); });
  assert.ok(laps > 30, `${laps} half laps`);
  assert.ok(worst < 5, `left the painted lane by ${worst.toFixed(1)} m`);
  assert.ok(slowest > 9, `slowed to ${slowest.toFixed(1)} m/s`);
});
