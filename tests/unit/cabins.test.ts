import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CABIN_STUFF, type CabinLayout } from '../../src/game/models.ts';

/** The head of a model file: parts, materials and layout. */
function head(name: string): { parts: { name: string; groups: [number | string, number, number][] }[]; info: CabinLayout } {
  const file = readFileSync(`public/cars/${name}.bin`), length = file.readUInt32LE(0);
  return JSON.parse(file.subarray(4, 4 + length).toString('utf8'));
}

test('every car you can drive has a cabin whose dials, radio and wheel can be seen from its seat', () => {
  for (const name of ['sedan', 'sport', 'taxi', 'offroad']) {
    const { parts, info } = head(`${name}.cabin`), [ex, ey, ez] = info.eye, [, hy, hz] = info.hub, [low, top] = info.screen;
    assert.deepEqual(parts.map((p) => p.name).sort(), ['cabin0', 'column0', 'fine0', 'wheel0'], name);
    assert.ok(ex > 0.2 && ex < 0.55, `${name}: the driver sits on the left`);
    assert.ok(top[1] > ey && low[1] < ey && low[2] > top[2], `${name}: the eye looks out through the windscreen`);
    assert.ok(hz - ez > 0.25 && hz - ez < 0.65 && hy < ey, `${name}: arms reach the wheel`);
    assert.equal(info.dials.length, 2, name);
    for (const [x, y, z, r] of [...info.dials, info.radio]) {
      assert.ok(z > ez + 0.4 && z < low[2] + 0.1, `${name}: in front of the driver`);
      const down = (Math.atan2(ey - y, z - ez) * 180) / Math.PI, side = (Math.atan2(Math.abs(x - ex), z - ez) * 180) / Math.PI;
      assert.ok(down > 4 && down < 35 && side < 42, `${name}: ${down.toFixed(0)}° down, ${side.toFixed(0)}° to the side`);
      assert.ok(r > 0.04, name);
    }
    // Through the open upper half of the wheel, between its rim and its middle.
    for (const [, y, z] of info.dials) {
      const share = (hz - ez) / (z - ez), at = ey + (y - ey) * share;
      assert.ok(at > hy + 0.02 && at < hy + 0.17, `${name}: dials are seen through the wheel, ${((at - hy) * 100).toFixed(0)} cm above its middle`);
    }
  }
});

test('cabins use only materials the game knows', () => {
  for (const name of ['sedan', 'sport', 'taxi', 'offroad']) for (const p of head(`${name}.cabin`).parts) for (const [m] of p.groups) {
    assert.ok(typeof m === 'number' ? m >= 0 && m < CABIN_STUFF.length : (CABIN_STUFF as readonly string[]).includes(m), `${name} ${p.name}: ${m}`);
  }
});
