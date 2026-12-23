import assert from 'node:assert/strict';
import test from 'node:test';
import { laneOffset, RoadMap } from '../../src/sim/world/roads.ts';
import { hasSignals, startPoint } from '../../src/sim/world/city.ts';
import { LaneMap, place } from '../../src/sim/traffic/lanes.ts';
import { lightAt } from '../../src/sim/traffic/signals.ts';
import { rush, stopLine, Traffic, type Viewer } from '../../src/sim/traffic/traffic.ts';
import { run, touching } from './trafficRun.ts';

const map = new RoadMap(77);

test('lane graph: curves join lanes without a gap, every road leads on, both directions exist', () => {
  const lanes = new LaneMap(map);
  let links = 0, turns = 0;
  for (let i = -12; i < 12; i++) for (let j = -8; j < 8; j++) for (const dir of [0, 1, 2, 3] as const) {
    const l = lanes.link(i, j, dir);
    if (!l) continue;
    links++;
    const back = lanes.reverse(l)!;
    assert.ok(Math.abs(back.length - l.length) < 0.5 && lanes.reverse(back) === l);
    const all = lanes.turnsFrom(l);
    assert.ok(all.length > 0, `nowhere to go from ${l.key}`);
    for (let k = 0; k < l.lanes; k++) if (l.end.arms.includes(l.dir)) assert.ok(all.some((t) => t.fromLane === k), 'a lane without a way on');
    for (const t of all) {
      turns++;
      const a = place(l, l.length, laneOffset(l.roadClass, t.fromLane)), b = place(t.to, 0, laneOffset(t.to.roadClass, t.toLane)), n = t.pts.length;
      assert.ok(Math.hypot(a.x - t.pts[0]!, a.z - t.pts[1]!) < 0.01 && Math.hypot(b.x - t.pts[n - 4]!, b.z - t.pts[n - 3]!) < 0.01);
      // A right turn really goes to the right of where the car was heading.
      const cross = -a.dz * b.dx + a.dx * b.dz;
      assert.equal(t.way, Math.abs(cross) < 0.5 ? 'straight' : cross > 0 ? 'right' : 'left');
    }
  }
  assert.ok(links > 700 && turns > 1500);
});

test('traffic lights: crossing roads are never open together, yellow comes before red, everyone gets a turn', () => {
  let checked = 0;
  for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) {
    if (!hasSignals(map, i, j)) continue;
    checked++;
    const seen = [new Set<string>(), new Set<string>()];
    let before = ['', ''];
    for (let t = 0; t < 90; t += 0.25) {
      const now = ([0, 1] as const).map((a) => lightAt(map, i, j, a, t).light);
      assert.ok(now.includes('red'), `both open at ${i},${j}`);
      now.forEach((l, a) => { seen[a]!.add(l); if (l === 'red' && before[a]) assert.notEqual(before[a], 'green'); });
      before = now;
    }
    assert.ok(seen.every((s) => s.size === 3));
  }
  assert.ok(checked > 30);
});

const parked = (x: number, z: number, dx = 0, dz = 1): Viewer => ({ x, z, dx, dz, vx: 0, vz: 0 });

test('how many cars: none at zero, fewer at night, the same city gives the same traffic', () => {
  const at = startPoint(map), count = (density: number, hour: number) => {
    const t = new Traffic(map);
    Object.assign(t, { density, hour });
    t.populate(parked(at.x, at.z));
    for (let k = 0; k < 300; k++) t.step(1 / 60, parked(at.x, at.z));
    return t;
  };
  const day = count(0.5, 17), night = count(0.5, 3);
  assert.equal(count(0, 17).cars.length, 0);
  assert.ok(night.cars.length > 0 && night.cars.length < day.cars.length * 0.25, `${night.cars.length} at night, ${day.cars.length} by day`);
  assert.deepEqual(count(0.5, 17).cars.map((c) => [c.x, c.z]), day.cars.map((c) => [c.x, c.z]));
  for (let h = 0; h < 24; h += 0.5) assert.ok(rush(h) > 0 && rush(h) <= 1);
});

test('nothing appears or vanishes where the player can see it', () => {
  const at = startPoint(map), v = parked(at.x, at.z, Math.sin(at.yaw), Math.cos(at.yaw)), t = new Traffic(map);
  Object.assign(t, { density: 1, hour: 8 });
  t.populate(v);
  let known = new Map(t.cars.map((c) => [c.id, c]));
  for (let k = 0; k < 60 * 180; k++) {
    if (k === 60 * 90) t.density = 0.2; // thinning out must not be visible either
    t.step(1 / 60, v);
    const now = new Map(t.cars.map((c) => [c.id, c]));
    for (const [a, b] of [[known, now], [now, known]] as const) for (const [id, c] of a) if (!b.has(id)) {
      const dx = c.x - v.x, dz = c.z - v.z, d = Math.hypot(dx, dz);
      assert.ok(d > 129 && ((dx * v.dx + dz * v.dz) / d < 0.46 || d > 429), `a change ${d.toFixed(0)} m away in view`);
    }
    known = now;
  }
});

test('a player who parks in the lane: cars stop without touching, find a way round, and the queue clears', () => {
  for (const kind of ['street', 'avenue'] as const) {
    const t = new Traffic(map), at = startPoint(map), plan = map.unwarp(at.x, at.z), i0 = map.lineNear(0, plan.u), j0 = map.lineNear(1, plan.v);
    let link = null;
    for (let k = 0; k < 200 && !link; k++) {
      const l = t.lanes.link(i0 - 5 + (k % 11), j0 - 3 + Math.floor(k / 11) % 7, 1);
      if (l && l.roadClass === kind && l.length > 150 && l.length < 320) link = l;
    }
    const p = place(link!, link!.length / 2, laneOffset(kind, 0)), v = parked(p.x, p.z, p.dx, p.dz), me = { ...v, yaw: Math.atan2(p.dx, p.dz), length: 4.5, width: 1.8 };
    Object.assign(t, { density: 1, hour: 8 });
    t.populate(v);
    let round = 0, longest = 0;
    const behind = new Set<number>();
    for (let k = 0; k < 3600 * 6; k++) {
      t.step(1 / 60, v);
      for (const c of t.cars) {
        if (Math.abs(c.x - v.x) < 12 && Math.abs(c.z - v.z) < 12) assert.ok(!touching(c, me), 'touched the parked player');
        if (c.link !== link || c.turn) continue;
        longest = Math.max(longest, c.still);
        if (c.d < link!.length / 2) behind.add(c.id); else if (behind.delete(c.id)) round++;
      }
    }
    assert.ok(round >= 5, `${kind}: only ${round} cars came past`);
    assert.ok(longest < 150, `${kind}: somebody waited ${longest.toFixed(0)} s`);
  }
});

test('blocking a junction does no lasting harm: the traffic flows again after the player leaves', () => {
  const t = new Traffic(map), at = startPoint(map), plan = map.unwarp(at.x, at.z);
  let c = null;
  for (let j = map.lineNear(1, plan.v); !c; j++) { const x = t.lanes.crossing(at.line, j); if (x?.signals && x.arms.length === 4) c = x; }
  const v = parked(c.x + 2, c.z + 2);
  Object.assign(t, { density: 1, hour: 8 });
  t.populate(v);
  for (let k = 0; k < 3600 * 3; k++) t.step(1 / 60, v);
  v.x += 40; v.z += 40; // drives off and parks beside the road
  for (let k = 0; k < 3600 * 2.5; k++) t.step(1 / 60, v);
  const longest = Math.max(...t.cars.map((x) => x.still));
  assert.ok(longest < 100, `still standing after ${longest} s`);
  assert.equal(t.givenUp, 0);
});

test('on highways cars overtake', () => {
  const m = new RoadMap(77), t = new Traffic(m);
  let line = 0;
  while (m.lineClass(0, line) !== 'highway') line++;
  const s = m.lineAt(1, 0) + 100, p = m.point(0, line, s), v = parked(p.x + 30, p.z);
  Object.assign(t, { density: 1, hour: 8 });
  t.populate(v);
  const order = new Map<string, boolean>();
  let passes = 0;
  for (let k = 0; k < 3600 * 3; k++) {
    t.step(1 / 60, v);
    if (k % 30) continue;
    const on = t.cars.filter((c) => c.link.roadClass === 'highway' && !c.turn);
    for (const a of on) for (const b of on) {
      if (a.id >= b.id || a.link !== b.link || a.lane === b.lane) continue;
      const key = `${a.id}-${b.id}-${a.link.key}`, first = a.d > b.d, was = order.get(key);
      if (was !== undefined && was !== first && a.v > 8 && b.v > 8) passes++;
      order.set(key, first);
    }
  }
  assert.ok(passes > 10, `${passes} overtakings`);
});

test('a slider change or an empty map never leaves cars behind', () => {
  const r = run(3, 0.2, 0, 0.3);
  r.traffic.clear();
  assert.equal(r.traffic.cars.length, 0);
});

for (const seed of [4, 5]) test(`rush hour at a highway junction (city ${seed}): nobody at the front of a queue is passed over for minutes`, () => {
  const city = new RoadMap(seed), t = new Traffic(city);
  let line = 0, j = 0;
  while (city.lineClass(0, line) !== 'highway') line++;
  while (!t.lanes.crossing(line, j)?.signals) j++;
  // Standing next to the junction, not in the way.
  const e = city.point(0, line, city.lineAt(1, j)), v: Viewer = { x: e.x + 40, z: e.z + 40, dx: 0, dz: 1, vx: 0, vz: 0 };
  Object.assign(t, { density: 1, hour: 17 });
  t.populate(v);
  let longest = 0, who = '';
  for (let k = 0; k < 40 * 3600; k++) {
    t.step(1 / 60, v);
    if (k % 30) continue;
    for (const c of t.cars) if (c.link.end.signals && !c.turn && c.still > longest && c.link.length - c.d - stopLine(c.link.roadClass) - c.length / 2 < 3) { longest = c.still; who = `${c.kind}, ${c.next?.way}`; }
  }
  assert.ok(longest < 110, `${who} waited ${longest.toFixed(0)} s at the front`);
});
