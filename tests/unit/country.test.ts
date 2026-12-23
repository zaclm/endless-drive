import assert from 'node:assert/strict';
import test from 'node:test';
import { cityChunk, startPoint } from '../../src/sim/world/city.ts';
import { BIOMES, CITY_GAP, SEA, type Character } from '../../src/sim/world/country.ts';
import { boards, buildLand, LandBuffer, landShape, LAND_INDEX, LAND_VERTS, wildBlock } from '../../src/sim/world/land.ts';
import { hash } from '../../src/sim/world/noise.ts';
import { RoadMap, type Dir } from '../../src/sim/world/roads.ts';

const SEEDS = [1, 8, 77, 4242];
const step = (i: number, j: number, d: Dir): [number, number] => (d === 0 ? [i + 1, j] : d === 1 ? [i, j + 1] : d === 2 ? [i - 1, j] : [i, j - 1]);

test('cities end in a ring road: every road joins up, nothing stops in a field, and highways lead out', () => {
  for (const seed of SEEDS) {
    const map = new RoadMap(seed, true), c = map.country!;
    // A whole city with its surroundings, and a whole town.
    const town = c.stretch(1, 0, 0).town, [ti, tj] = [map.lineNear(0, (town.u0 + town.u1) / 2), map.lineNear(1, (town.v0 + town.v1) / 2)];
    let junctions = 0, bends = 0;
    for (const [i0, i1, j0, j1] of [[-60, 60, -30, 30], [ti - 14, ti + 14, tj - 8, tj + 8]] as const) for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const arms = map.arms(i, j);
      assert.notEqual(arms.length, 1, `dead end at ${i},${j} in ${seed}`);
      for (const d of arms) assert.ok(map.arms(...step(i, j, d)).includes(((d + 2) & 3) as Dir));
      if (!map.isJunction(arms)) continue;
      junctions++;
      if (arms.length === 2) {
        bends++;
        assert.ok(arms.every((d) => map.lineClass(d & 1 ? 0 : 1, d & 1 ? i : j) !== 'highway'), 'a highway must not turn a corner');
      }
    }
    assert.ok(junctions > 800 && bends > 3, `${junctions} junctions, ${bends} bends`);
    // Every road can be reached from the start, and so can the next city.
    const seen = new Set<string>(), at = startPoint(map), todo: [number, number][] = [[at.line, map.lineNear(1, map.unwarp(at.x, at.z).v)]];
    while (todo.length) {
      const [i, j] = todo.pop()!, key = `${i},${j}`;
      if (seen.has(key) || Math.abs(j) > 40 || i < -60 || i > 340) continue;
      seen.add(key);
      for (const d of map.arms(i, j)) todo.push(step(i, j, d));
    }
    const next = c.city(1, 0);
    assert.ok([...seen].some((k) => { const [i, j] = k.split(',').map(Number) as [number, number]; return Math.hypot(map.lineAt(0, i) - next.u, map.lineAt(1, j) - next.v) < 1500; }), 'the next city can be reached');
    for (let i = -45; i <= 45; i++) for (let j = -24; j <= 24; j++) if (map.arms(i, j).length) assert.ok(seen.has(`${i},${j}`), `${i},${j} is cut off`);
  }
});

test('cities, their rims and towns are flat; open land is not, and the road over it stays gentle', () => {
  let highest = 0, wet = 0, steepest = 0;
  for (const seed of SEEDS) {
    const map = new RoadMap(seed, true), c = map.country!;
    for (let i = -62; i <= 62; i++) for (let j = -31; j <= 31; j++) if (c.land(i, j) !== 'wild') for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) assert.equal(c.wild(map.lineAt(0, i + a), map.lineAt(1, j + b)), 0, `${i},${j} of ${seed}`);
    for (const [axis, b, a] of [[1, 0, 0], [0, 0, 0], [1, 1, -2], [0, -1, 3]] as const) {
      const t = c.stretch(axis, b, a), line = t.line;
      let last = 0, slope = 0;
      for (let s = a * CITY_GAP; s < (a + 1) * CITY_GAP; s += 10) {
        const h = c.roadHeight(axis, line, s), now = (h - last) / 10;
        assert.ok(h >= 0 && h < 45, `road at ${h} m`);
        assert.ok(Math.abs(now) < 0.085, `slope ${now} at ${s}`);
        assert.ok(Math.abs(now - slope) < 0.012, `a kink at ${s}`);
        steepest = Math.max(steepest, Math.abs(now));
        last = h;
        slope = now;
        const at = map.lineAt(axis, line), side = (d: number) => (axis === 0 ? c.height(at + d, s) : c.height(s, at + d));
        for (const d of [-16, 16]) assert.ok(Math.abs(side(d) - h) < 1e-6, 'the shoulder is level with the road');
        if (s % 200 === 0) for (const d of [-900, -400, 400, 900]) { const y = side(d); highest = Math.max(highest, y); if (y < SEA) wet++; }
      }
      const town = c.stretch(axis, b, a).town;
      assert.ok(c.urban(map.lineNear(0, (town.u0 + town.u1) / 2), map.lineNear(1, (town.v0 + town.v1) / 2)));
      for (const p of t.stops) assert.ok(Math.abs(c.roadHeight(axis, line, p.s - 200) - c.roadHeight(axis, line, p.s + 200)) < 0.5, 'stops are level');
    }
  }
  console.log(`    steepest road ${(steepest * 100).toFixed(1)} %, highest land beside it ${highest.toFixed(0)} m, ${wet} looks at the sea`);
  assert.ok(highest > 60 && wet > 20 && steepest > 0.03);
});

test('ten minutes of open road lie between two cities, through three kinds of land and a small town, past stops and signs', () => {
  const seenBiomes = new Set<string>();
  for (const seed of SEEDS) for (const axis of [0, 1] as const) {
    const map = new RoadMap(seed, true), c = map.country!, t = c.stretch(axis, 0, 0);
    // From the last city block to the first one, at 110 km/h.
    let open = 0;
    const block = (s: number) => (axis === 0 ? c.urban(t.line, map.lineNear(1, s)) : c.urban(map.lineNear(0, s), t.line));
    for (let s = 0; s < CITY_GAP; s += 50) if (!block(s)) open += 50 * map.point(axis, t.line, s).stretch;
    assert.ok(open / (110 / 3.6) > 600, `${(open / 1000).toFixed(1)} km of open road`);
    assert.equal(new Set(t.biomes).size, 3);
    t.biomes.forEach((b) => seenBiomes.add(b));
    assert.notEqual(t.from.character, t.to.character, 'the next city looks different');
    assert.notEqual(t.from.name, t.to.name);
    for (const sign of [1, -1] as const) {
      const list = boards(t, sign);
      assert.ok(list.length >= 9);
      for (const q of list) assert.equal(axis === 0 ? c.land(t.line, map.lineNear(1, q.s)) : c.land(map.lineNear(0, q.s), t.line), 'wild', `a board at ${q.s} would stand in a city`);
      assert.ok(t.stops.some((p) => p.sign === sign && p.kind === 'fuel') || t.stops.filter((p) => p.sign === sign).length === 2);
    }
  }
  assert.equal(seenBiomes.size, BIOMES.length);
});

test('neighbouring blocks of land meet without gaps, fit their buffers, and match the shape the car drives on', () => {
  const map = new RoadMap(8, true), c = map.country!, t = c.stretch(1, 0, 0), out = new LandBuffer(), zero = { x: 0, z: 0 };
  const corners = (i: number, j: number) => {
    out.verts = out.indices = 0;
    buildLand(map, wildBlock(map, i, j), zero, out);
    assert.ok(out.verts * 2 <= LAND_VERTS && out.indices * 2 <= LAND_INDEX);
    for (let k = 0; k < out.verts * 3; k++) assert.ok(Number.isFinite(out.pos[k]!) && Number.isFinite(out.normal[k]!));
    return new Set(Array.from({ length: 11 * 21 }, (_, k) => [0, 1, 2].map((q) => out.pos[k * 3 + q]!.toFixed(1)).join()));
  };
  const share = (a: Set<string>, b: Set<string>) => [...a].filter((k) => b.has(k)).length;
  for (const s of [9000, 13000, 19500]) {
    const i = map.lineNear(0, s), j = t.line;
    assert.equal(c.land(i, j), 'wild');
    const here = corners(i, j);
    assert.ok(share(here, corners(i + 1, j)) >= 21 && share(here, corners(i, j + 1)) >= 11);
    const shape = landShape(map, wildBlock(map, i, j), zero);
    for (let k = 1; k < shape.vertices.length; k += 3) assert.ok(shape.vertices[k]! >= SEA - 1e-6);
  }
});

test('the same seed always gives the same country, and a city-only world is as it was', () => {
  const print = (map: RoadMap, cx: number, cz: number) => { const k = cityChunk(map, cx, cz); return hash(1, JSON.stringify([k.parts, k.props, k.signs, k.solids]).split('').reduce((h, ch) => Math.imul(h, 31) + ch.charCodeAt(0) | 0, 7)); };
  const a = new RoadMap(8, true), b = new RoadMap(8, true);
  const line = a.country!.trunkLine(1, 0);
  for (const cx of [40, 55, 74, 95]) assert.equal(print(a, cx, line), print(b, cx, line));
  const plain = new RoadMap(8);
  assert.equal(plain.country, null);
  assert.equal(plain.heightAt(12345, 999), 0);
});

test('every character of city shows up, and lamps, trees and heights differ between them', () => {
  const looks = new Map<Character, { trees: string; lamp: string; tall: number }>();
  for (let a = 0; a < 6; a++) {
    const map = new RoadMap(8, true), city = map.country!.city(a, 0), cx = Math.floor(city.u / 200), cz = Math.floor(city.v / 200);
    let tall = 0, lamp = '';
    const trees = new Map<string, number>();
    for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) {
      const k = cityChunk(map, cx + x, cz + z);
      lamp = k.lamplight.join();
      for (const p of k.parts) tall = Math.max(tall, p.y + p.h);
      for (const p of k.props) if (p.kind === 'tree' || p.kind === 'palm') trees.set(`${p.kind}`, (trees.get(p.kind) ?? 0) + 1);
    }
    looks.set(city.character, { tall, lamp, trees: [...trees].sort((p, q) => q[1] - p[1])[0]?.[0] ?? '' });
  }
  console.log(`    ${[...looks].map(([k, l]) => `${k} ${l.tall.toFixed(0)} m ${l.trees}`).join(', ')}`);
  assert.equal(looks.size, 6);
  assert.ok(new Set([...looks.values()].map((l) => l.lamp)).size >= 5);
  assert.equal(looks.get('sunny')!.trees, 'palm');
  assert.ok(looks.get('neon')!.tall > looks.get('brick')!.tall * 1.8);
});
