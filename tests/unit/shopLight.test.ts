import assert from 'node:assert/strict';
import test from 'node:test';
import { cityChunk, type Part } from '../../src/sim/world/city.ts';
import { seedFromText } from '../../src/sim/world/noise.ts';
import { RoadMap } from '../../src/sim/world/roads.ts';
import { shopLights } from '../../src/sim/world/shopLight.ts';

/** How far a place is from the walls of a house; below zero inside it. */
function gap(p: Part, x: number, z: number): number {
  const dx = x - p.x, dz = z - p.z, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return Math.max(Math.abs(dx * c - dz * s) - p.w / 2, Math.abs(dx * s + dz * c) - p.d / 2);
}

test('light falls out of shop windows onto the pavement: beside the shop, never inside a house, the same on every visit', () => {
  const map = new RoadMap(seedFromText('ZAC'));
  let shops = 0, lights = 0;
  for (let cx = -3; cx <= 3; cx++) for (let cz = -3; cz <= 3; cz++) {
    const { parts } = cityChunk(map, cx, cz), out = shopLights(parts), ground = parts.filter((p) => p.y < 1 && p.h > 2 && p.detail < 2), open = ground.filter((p) => p.shop);
    shops += open.length;
    lights += out.length;
    assert.deepEqual(shopLights(cityChunk(map, cx, cz).parts), out);
    assert.ok(open.length || !out.length, 'light without a shop');
    for (const l of out) {
      assert.ok(open.some((p) => Math.abs(gap(p, l.x, l.z) - 1.4) < 0.01), 'a light belongs to a front');
      assert.ok(ground.every((p) => gap(p, l.x, l.z) > 0), 'a light hangs inside a house');
      assert.ok(l.colour.every((c) => c > 0.2 && c < 1.3));
    }
  }
  console.log(`    ${shops} shops, ${lights} lights`);
  assert.ok(shops > 40 && lights > shops, 'the middle of town has lit shops');
});
