import assert from 'node:assert/strict';
import test from 'node:test';
import { laneOffset, RoadMap, ROADS, type Dir } from '../../src/sim/world/roads.ts';
import { cityChunk, startPoint } from '../../src/sim/world/city.ts';
import { placeAt, type District } from '../../src/sim/world/districts.ts';
import { bustle, People } from '../../src/sim/people/people.ts';
import { lightAt } from '../../src/sim/traffic/signals.ts';
import { Traffic, type Viewer } from '../../src/sim/traffic/traffic.ts';

const map = new RoadMap(8), at = startPoint(map);
const stand = (x = at.x, z = at.z): Viewer => ({ x, z, dx: Math.sin(at.yaw), dz: Math.cos(at.yaw), vx: 0, vz: 0 });

function crowd(v: Viewer, hour: number, density = 0.5, rain = 0): People {
  const p = new People(map);
  Object.assign(p, { density, hour, rain });
  p.populate(v);
  return p;
}
/** The middle of an area of one kind. */
function spot(kind: District): Viewer {
  for (let r = 0; r < 60; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
    const u = i * 200, v = j * 200;
    if ([-200, 0, 200].every((k) => placeAt(map.seed, u + k, v + k).district === kind)) { const p = map.warp(u, v); return stand(p.x, p.z); }
  }
  throw new Error(`no ${kind}`);
}

test('downtown is busy at midday and quiet at 3 am; quieter areas and rain have fewer people', () => {
  const near = (p: People, v: Viewer) => p.walkers.filter((w) => Math.hypot(w.x - v.x, w.z - v.z) < 100).length;
  const town = spot('downtown'), noon = crowd(town, 12), night = crowd(town, 3), homes = crowd(spot('residential'), 12);
  assert.ok(near(noon, town) >= 60, `${near(noon, town)} people within 100 m at noon`);
  assert.ok(near(night, town) <= 6 && night.walkers.length > 0, `${near(night, town)} at 3 am`);
  assert.ok(homes.walkers.length < noon.walkers.length / 4 && homes.walkers.length > 0);
  assert.ok(crowd(town, 12, 0.5, 1).walkers.length < noon.walkers.length * 0.6);
  assert.equal(crowd(town, 12, 0).walkers.length, 0);
  assert.deepEqual(crowd(town, 12).walkers.map((w) => [w.x, w.z, w.look]), noon.walkers.map((w) => [w.x, w.z, w.look]));
  for (let h = 0; h < 24; h += 0.5) assert.ok(bustle(h) > 0 && bustle(h) <= 1);
});

test('people and traffic share the streets: nobody is run over, everybody crosses on green, nobody walks through walls, traffic still flows', () => {
  const v = stand(at.x - Math.cos(at.yaw) * 20, at.z + Math.sin(at.yaw) * 20), t = new Traffic(map), p = new People(map);
  Object.assign(t, { density: 1, hour: 8, walkers: p.crossing });
  Object.assign(p, { density: 1, hour: 12, cars: (i: number, j: number, arm: Dir, half: 'in' | 'out') => t.using(i, j, arm, half) });
  t.populate(v);
  p.populate(v);
  const plan = map.unwarp(at.x, at.z), solids = [-2, -1, 0, 1, 2].flatMap((a) => [-2, -1, 0, 1, 2].flatMap((b) => cityChunk(map, Math.floor(plan.u / 200) + a, Math.floor(plan.v / 200) + b).solids));
  const waiting = new Set<number>(), since = new Map<number, number>();
  let crossed = 0, longestCar = 0, longestWait = 0;
  for (let k = 0; k < 3600 * 10; k++) {
    t.step(1 / 60, v);
    p.step(1 / 60, v);
    for (const w of p.walkers) {
      if (w.waiting) { waiting.add(w.id); if (!since.has(w.id)) since.set(w.id, t.time); longestWait = Math.max(longestWait, t.time - since.get(w.id)!); continue; }
      since.delete(w.id);
      if (!waiting.delete(w.id) || !w.zebra) continue;
      crossed++;
      const z = w.zebra;
      if (p.lanes.crossing(z.i, z.j)!.signals) assert.equal(lightAt(map, z.i, z.j, z.arm & 1 ? 0 : 1, p.time).light, 'red', 'stepped out while the cars had green');
    }
    if (k % 6) continue;
    for (const c of t.cars) {
      longestCar = Math.max(longestCar, c.still);
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
      for (const w of p.walkers) {
        const dx = w.x - c.x, dz = w.z - c.z;
        if (Math.abs(dx) + Math.abs(dz) < 8 && Math.abs(dx * fx + dz * fz) < c.length / 2 && Math.abs(-dx * fz + dz * fx) < c.width / 2) assert.fail(`car over a person at ${(k / 60).toFixed(0)} s, ${w.doing}`);
      }
    }
    if (k % 120 === 0) for (const w of p.walkers) for (const b of solids) {
      const dx = w.x - b.x, dz = w.z - b.z;
      if (Math.abs(dx) + Math.abs(dz) > 90) continue;
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
      assert.ok(Math.abs(dx * c - dz * s) > b.hw || Math.abs(dx * s + dz * c) > b.hd, 'somebody is inside a wall');
    }
  }
  console.log(`    ${p.walkers.length} people, ${crossed} crossings, longest wait on foot ${longestWait.toFixed(0)} s, by car ${longestCar.toFixed(0)} s`);
  assert.ok(crossed > 400, `${crossed} crossings`);
  assert.ok(longestCar < 150, `a car stood for ${longestCar} s`);
  assert.ok(longestWait < 180, `somebody waited ${longestWait} s to cross`);
});

test('the player cannot hit anybody, not even racing down the pavement, and people walk on afterwards', () => {
  for (const speed of [4, 14, 40]) {
    const v = stand(), p = new People(map);
    Object.assign(p, { density: 1, hour: 12 });
    p.populate(v);
    const met = new Set<number>();
    let s = at.s, worst = 0;
    for (let k = 0; k < 60 * 40; k++) {
      s += speed / 60 / map.point(0, at.line, s).stretch;
      const q = map.point(0, at.line, s), side = ROADS.avenue.half + 2.6;
      Object.assign(v, { x: q.x - q.dz * side, z: q.z + q.dx * side, dx: q.dx, dz: q.dz, vx: q.dx * speed, vz: q.dz * speed });
      p.step(1 / 60, v);
      for (const w of p.walkers) {
        const dx = w.x - v.x, dz = w.z - v.z, on = Math.abs(dx * v.dx + dz * v.dz), across = Math.abs(-dx * v.dz + dz * v.dx);
        assert.ok(on > 2.4 || across > 1.1, `touched at ${speed} m/s`);
        if (on < 6 && across < 4) met.add(w.id);
        worst = Math.max(worst, Math.hypot(w.x - w.lastX, w.z - w.lastZ) * 60);
      }
    }
    assert.ok(met.size > 0, 'the test must meet people');
    if (speed < 20) assert.ok(worst < 14, `somebody jumped at ${worst.toFixed(0)} m/s`);
    Object.assign(v, { x: v.x + 30, vx: 0, vz: 0 });
    for (let k = 0; k < 60 * 8; k++) p.step(1 / 60, v);
    assert.ok(p.walkers.filter((w) => met.has(w.id) && w.doing === 'walk' && Math.hypot(w.ox, w.oz) > 0.3 && Math.hypot(w.x - v.x, w.z - v.z) > 12).length === 0, 'everybody is back on their way');
  }
});

test('people wait while the player drives towards the crossing', () => {
  const p = new People(map), v = stand();
  Object.assign(p, { density: 1, hour: 12 });
  p.populate(v);
  let s = at.s, inFront = 0;
  for (let k = 0; k < 60 * 120; k++) {
    s += 13 / 60 / map.point(0, at.line, s).stretch;
    const q = map.point(0, at.line, s), side = laneOffset('avenue', 1);
    Object.assign(v, { x: q.x - q.dz * side, z: q.z + q.dx * side, dx: q.dx, dz: q.dz, vx: q.dx * 13, vz: q.dz * 13 });
    const before = new Set(p.walkers.filter((w) => w.waiting).map((w) => w.id));
    p.step(1 / 60, v);
    for (const w of p.walkers) {
      if (!before.has(w.id) || w.waiting) continue;
      const dx = w.x - v.x, dz = w.z - v.z, on = dx * v.dx + dz * v.dz;
      if (on > 0 && on < 40 && Math.abs(-dx * v.dz + dz * v.dx) < 6) inFront++;
    }
  }
  assert.equal(inFront, 0, 'somebody stepped out in front of the player');
});

test('nobody appears or vanishes close by in view', () => {
  const v = stand(), p = crowd(v, 12, 1);
  let known = new Map(p.walkers.map((w) => [w.id, w]));
  for (let k = 0; k < 60 * 90; k++) {
    if (k === 60 * 45) p.density = 0.2;
    p.step(1 / 60, v);
    const now = new Map(p.walkers.map((w) => [w.id, w]));
    for (const [a, b] of [[known, now], [now, known]] as const) for (const [id, w] of a) if (!b.has(id)) {
      const dx = w.x - v.x, dz = w.z - v.z, d = Math.hypot(dx, dz);
      assert.ok(d > 44 && ((dx * v.dx + dz * v.dz) / d < 0.31 || d > 149), `a change ${d.toFixed(0)} m away in view`);
    }
    known = now;
  }
});
