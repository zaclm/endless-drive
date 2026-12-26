import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cityChunk, type Pool, type Sign } from '../../src/sim/world/city.ts';
import { SEA } from '../../src/sim/world/country.ts';
import { seedFromText } from '../../src/sim/world/noise.ts';
import { buildPools, POOL_INDEX, POOL_VERTS, PoolBuffer } from '../../src/sim/world/poolMesh.ts';
import { RoadMap, ROADS } from '../../src/sim/world/roads.ts';
import { BOARD_TEXTS, dealer, SHOP_NAMES } from '../../src/sim/world/shops.ts';
import { cityAhead, highwayStart, inWater, nearestRoad, wayToHighway, within } from '../../src/sim/world/wayfinder.ts';

const chunks = (seed: string, n = 11) => {
  const map = new RoadMap(seedFromText(seed), true), list: ReturnType<typeof cityChunk>[] = [];
  for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) list.push(cityChunk(map, a, b));
  return { map, list };
};
const area = (p: { x: number; z: number }[]) => Math.abs(p.reduce((s, a, k) => { const b = p[(k + 1) % p.length]!; return s + a.x * b.z - b.x * a.z; }, 0)) / 2;

test('harbours and ponds: the opening, the water and the walls fit together, and boats float in them', () => {
  const out = new PoolBuffer();
  let basins = 0, ponds = 0, boats = 0, most = 0;
  for (const seed of ['ZAC', 'WATER']) for (const c of chunks(seed).list) {
    if (!c.pools.length) continue;
    buildPools(c.pools, c.pools[0]!.points[0]!, out);
    most = Math.max(most, out.verts / POOL_VERTS, out.indices / POOL_INDEX);
    let hole = 0, water = 0;
    for (let k = 0; k < out.indices; k += 3) {
      const [a, b, d] = [0, 1, 2].map((q) => out.index[k + q]! * 3) as [number, number, number], P = out.pos;
      const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!, vx = P[d]! - P[a]!, vy = P[d + 1]! - P[a + 1]!, vz = P[d + 2]! - P[a + 2]!;
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], N = out.normal, dot = n[0]! * N[a]! + n[1]! * N[a + 1]! + n[2]! * N[a + 2]!;
      assert.ok(dot > 0, 'every triangle faces the way its light says');
      if (k < out.openings) hole += n[1]! / 2; else if (out.data[(a / 3) * 4]! === 0) water += n[1]! / 2;
    }
    const wanted = c.pools.reduce((s, p) => s + area(p.points), 0);
    assert.ok(Math.abs(hole - wanted) < wanted * 1e-3 && Math.abs(water - wanted) < wanted * 1e-3, `opening ${hole.toFixed(1)}, water ${water.toFixed(1)}, wanted ${wanted.toFixed(1)}`);
    for (const p of c.pools) if (p.kind === 'basin') basins++; else ponds++;
    for (const p of c.props) if (p.kind === 'boat') {
      const home = c.pools.find((q) => within(q.points, p.x, p.z));
      assert.ok(home, 'a boat lies in the water');
      assert.ok(p.y < home.level && p.y > home.level - 0.5, 'and floats on it');
      boats++;
    }
  }
  assert.ok(basins > 10 && ponds > 3 && boats > 30, `${basins} basins, ${ponds} ponds, ${boats} boats`);
  assert.ok(most <= 1, `buffers are ${(most * 100).toFixed(0)} % full`);
});

test('from the middle of any water, and from any other place, there is a way back into a lane', () => {
  for (const seed of ['ZAC', 'WATER']) {
    const { map, list } = chunks(seed, 9), pools: Pool[] = list.flatMap((c) => c.pools);
    const check = (x: number, z: number, most: number) => {
      const s = nearestRoad(map, x, z, 0.7), { u, v } = map.unwarp(s.x, s.z), d = Math.hypot(s.x - x, s.z - z);
      const off = Math.min(...([0, 1] as const).map((axis) => { const at = axis === 0 ? u : v, n = map.lineNear(axis, at); return Math.abs(map.lineAt(axis, n) - at) - ROADS[map.lineClass(axis, n)].half; }));
      assert.ok(off < 0, 'the car stands on a road');
      assert.ok(d < most, `${d.toFixed(0)} m away`);
      assert.ok(!inWater(map, s.x, s.z, pools), 'and is dry');
    };
    for (const p of pools) { const x = p.points.reduce((a, q) => a + q.x, 0) / p.points.length, z = p.points.reduce((a, q) => a + q.z, 0) / p.points.length; if (within(p.points, x, z)) assert.ok(inWater(map, x, z, pools)); check(x, z, 260); }
    for (let k = 0; k < 200; k++) check(Math.sin(k * 7.1) * 1700, Math.cos(k * 3.3) * 1700, 260);
    // Out in the open the only road is the highway, and it may be far.
    for (let k = 0; k < 60; k++) { const p = map.warp(9000 + k * 170, Math.sin(k) * 700); check(p.x, p.z, 9000); }
  }
});

test('the sea counts as water, its beaches and the road beside it do not', () => {
  const map = new RoadMap(seedFromText('ZAC'), true), c = map.country!;
  let sea = 0, dry = 0;
  for (const axis of [0, 1] as const) for (const a of [-1, 0]) {
    const t = c.stretch(axis, 0, a);
    for (let s = a * 30000 + 5000; s < a * 30000 + 25000; s += 400) for (let d = -400; d <= 400; d += 25) {
      const at = map.lineAt(axis, t.line) + d, [u, v] = axis === 0 ? [at, s] : [s, at], p = map.warp(u, v), h = c.height(u, v), wet = inWater(map, p.x, p.z, []);
      if (h < SEA - 1.5) { sea++; assert.ok(wet); } else if (h > SEA) { dry++; assert.ok(!wet); }
    }
  }
  assert.ok(sea > 50 && dry > 1000, `${sea} wet, ${dry} dry`);
});

test('every city has a highway one can be taken to, and the sign on the screen knows the way and where it leads', () => {
  for (const seed of ['ZAC', 'WATER', 'ONE', 'TWO', 'THREE']) for (const country of [true, false]) {
    const map = new RoadMap(seedFromText(seed), country), s = highwayStart(map, 0, 0), here = wayToHighway(map, s.x, s.z, s.yaw), home = wayToHighway(map, 0, 0, 0);
    assert.equal(here.far, 0, 'the car starts on the highway');
    assert.ok(home.far < 2600, `in ${seed} it is ${home.far.toFixed(0)} m away`);
    assert.ok(!inWater(map, s.x, s.z, []));
    assert.equal(here.to !== null, country);
    if (!country || !here.to) continue;
    const p = map.unwarp(s.x, s.z), n = map.country!.nearest(p.u, p.v);
    assert.ok(map.country!.wild(p.u, p.v) > 0.9, 'it is out in the open');
    assert.ok(here.to.city.a !== 0 || here.to.city.b !== 0, 'and leads away from this city');
    assert.ok(here.to.far > 15000 && here.to.far < 30000, `${here.to.far.toFixed(0)} m to go`);
    assert.equal(cityAhead(map, n.axis, 0, n.s, n.s > 0 ? 1 : -1).name, here.to.city.name);
  }
});

test('no two shops with the same name stand close to each other, and no billboard text shows twice on a block', () => {
  assert.equal(new Set(SHOP_NAMES).size, SHOP_NAMES.length);
  assert.equal(new Set(BOARD_TEXTS).size, BOARD_TEXTS.length);
  for (const seed of ['ZAC', 'WATER', 'NEON']) {
    const signs: Sign[] = chunks(seed, 7).list.flatMap((c) => c.signs).filter((s) => s.set === 'shop'), used = new Set(signs.map((s) => s.art));
    assert.ok(used.size > SHOP_NAMES.length * 0.9, `${used.size} names in use`);
    let pairs = 0, twins = 0;
    // The small sign that sticks out beside a door belongs to the same shop.
    const doors = signs.filter((s) => s.w > 2.2 || s.h < 0.68);
    for (const a of doors) for (const b of doors) {
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (a === b || d > 130 || d < 4) continue;
      pairs++;
      if (a.art === b.art) twins++;
    }
    assert.ok(pairs > 1000 && twins / pairs < 0.0015, `${twins} twins in ${pairs} pairs`);
  }
  // Within a block nothing comes back before a whole hand has been dealt.
  for (let i = -3; i < 3; i++) for (let j = -3; j < 3; j++) {
    const d = dealer(5, i, j), hand = Array.from({ length: 36 }, () => d.shop()), next = dealer(5, i + 1, j), other = Array.from({ length: 36 }, () => next.shop());
    assert.equal(new Set(hand).size, 36);
    assert.ok(!hand.some((n) => other.includes(n)), 'the block next door has other shops');
  }
});
