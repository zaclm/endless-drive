import assert from 'node:assert/strict';
import test from 'node:test';
import { FixedClock, FrameStats } from '../../src/sim/core/clock.ts';

test('fixed clock runs 60 steps per second at any frame rate', () => {
  for (const fps of [30, 60, 75, 144]) {
    const clock = new FixedClock();
    let steps = 0;
    for (let i = 0; i < fps * 10; i++) steps += clock.tick(1 / fps);
    assert.ok(Math.abs(steps - 600) <= 1, `${fps} fps gave ${steps} steps`);
  }
});

test('a long freeze does not cause a burst of steps', () => {
  const clock = new FixedClock();
  assert.ok(clock.tick(30) <= 6);
  assert.ok(clock.tick(1 / 60) <= 2);
});

test('frame stats report average fps and worst frame', () => {
  const s = new FrameStats(10);
  for (let i = 0; i < 20; i++) s.push(20);
  s.push(40);
  assert.equal(s.worstMs, 40);
  assert.ok(Math.abs(s.fps - 1000 / 22) < 0.01);
});
