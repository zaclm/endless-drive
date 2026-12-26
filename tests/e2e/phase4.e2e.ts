import assert from 'node:assert/strict';
import test from 'node:test';
import { openGame } from './helpers.ts';

/** Puts the car on a street in the middle of a district and draws one picture. */
const visit = (district: string) => {
  const G = (window as any).__game, map = G.roads.map;
  G.view.renderer.setAnimationLoop(null);
  document.querySelector('.hint')?.remove();
  for (let r = 0; r < 60; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r || map.lineClass(0, i) !== 'street' || !map.edge(0, i, j)) continue;
    const u = map.lineAt(0, i), v = (map.lineAt(1, j) + map.lineAt(1, j + 1)) / 2;
    if (![-120, 0, 120].every((d) => G.city.areaAt(u + d, v + d).district === district) || (district === 'downtown' && G.city.areaAt(u, v).density < 0.8)) continue;
    const p = map.point(0, i, map.lineAt(1, j) + 35), x = p.x - p.dz * 1.7, z = p.z + p.dx * 1.7;
    G.roads.shift(x, z);
    G.roads.update(x, z, Infinity);
    G.city.update(x, z, Infinity);
    G.car.place(0, 0, Math.atan2(p.dx, p.dz));
    G.settle();
    G.advance(0.5);
    G.draw(1 / 60, 0);
    const info = G.view.renderer.info.render, near = [...G.city.live.values()].filter((c: any) => Math.hypot(c.x - x, c.z - z) < 260);
    const parts = near.flatMap((c: any) => c.content.parts), props = near.flatMap((c: any) => c.content.props);
    const lost = [...G.city.pools.values()].reduce((a: number, q: any) => a + q.lost, 0);
    return {
      calls: info.calls, mirror: G.view.water?.(G.view.camera) != null, triangles: info.triangles, lost, instances: [...G.city.pools.values()].reduce((a: number, q: any) => a + q.count, 0),
      tallest: Math.round(Math.max(...parts.map((q: any) => q.y + q.h))), trees: props.filter((q: any) => q.kind === 'tree').length, glass: parts.filter((q: any) => q.look === 'curtain').length,
      siding: parts.filter((q: any) => q.look === 'siding').length, metal: parts.filter((q: any) => q.look === 'metal').length,
    };
  }
  return null;
};

test('phase 4: districts look clearly different and stay inside the drawing budget', async () => {
  const g = await openGame({ path: '?seed=ZAC' });
  try {
    const seen: Record<string, any> = {};
    for (const d of ['downtown', 'midrise', 'residential', 'industrial', 'waterfront']) {
      seen[d] = await g.page.evaluate(visit, d);
      assert.ok(seen[d], `found ${d}`);
      console.log(`    ${d}: ${JSON.stringify(seen[d])}`);
      await g.shot(`phase4-${d}`);
      // Where a harbour or pond is in view, its mirror picture costs about as much as wet roads do (phase 5).
      // Raised by 80 calls with the street life of Dec 26, 2026: some 35 new kinds of things. Measured on an RTX 3050 laptop, a street with all of it takes 9 ms.
      assert.ok(seen[d].calls < (seen[d].mirror ? 440 : 400), `${seen[d].calls} draw calls`);
      assert.ok(seen[d].triangles < 2_500_000, `${seen[d].triangles} triangles`);
      assert.equal(seen[d].lost, 0, 'every instance fits its pool');
    }
    assert.ok(seen.downtown.tallest > 120 && seen.residential.tallest < 60);
    assert.ok(seen.downtown.glass > 20 && seen.residential.glass < seen.downtown.glass / 3);
    assert.ok(seen.residential.siding > 40 && seen.downtown.siding === 0);
    assert.ok(seen.industrial.metal > 150);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('phase 4: buildings stop the car, kerbs do not upset it, and everything can be switched off', async () => {
  const g = await openGame({ path: '?seed=ZAC', viewport: { width: 256, height: 144 } });
  try {
    const r = await g.page.evaluate(() => {
      const G = (window as any).__game;
      G.view.renderer.setAnimationLoop(null);
      // Straight at the front of the nearest big building, across the pavement.
      const c = [...G.city.live.values()].flatMap((l: any) => l.content.solids).filter((s: any) => s.h >= 10 && s.hw > 8);
      const at = G.where, s = c.sort((a: any, b: any) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))[0];
      const f = { x: Math.sin(s.yaw), z: Math.cos(s.yaw) }, o = G.roads.origin, start = s.hd + 8;
      // Nothing parked or planted in the way.
      G.settings.set('city.parked', false); G.settings.set('city.trees', false);
      G.car.place(s.x + f.x * start - o.x, s.z + f.z * start - o.z, s.yaw + Math.PI);
      G.settle();
      G.autopilot = () => ({ throttle: 1 });
      let top = 0, tilt = 1, closest = 99, first = -1, rise = 0;
      for (let k = 0; k < 360; k++) {
        G.step();
        if (k === 30) first = G.car.speed;
        const w = G.where, d = (w.x - s.x) * f.x + (w.z - s.z) * f.z - s.hd;
        top = Math.max(top, G.car.speed); tilt = Math.min(tilt, G.car.upright); closest = Math.min(closest, d); rise = Math.max(rise, G.car.body.translation().y);
      }
      G.autopilot = () => ({});
      G.settings.set('city.parked', true); G.settings.set('city.trees', true);
      for (let k = 0; k < 90; k++) G.step();
      const solid = G.city.colliders.size, count = () => [...G.city.pools.values()].reduce((a: number, p: any) => a + p.count, 0);
      const all = count(), ids = ['city.buildings', 'city.trees', 'city.furniture', 'city.clutter', 'city.parked'];
      for (const id of ids) G.settings.set(id, false);
      for (let k = 0; k < 90; k++) G.step();
      const none = count(), solidOff = G.city.colliders.size;
      for (const id of ids) G.settings.set(id, true);
      for (let k = 0; k < 90; k++) G.step();
      return { first, top, tilt, closest, rise, solid, solidOff, all, none, back: count() };
    });
    console.log('   ', JSON.stringify(r));
    assert.ok(r.top > 3, 'got some speed up');
    assert.ok(r.closest > 1.6, `the nose stopped at the wall, centre ${r.closest} m from it`);
    assert.ok(r.tilt > 0.9 && r.rise < 1.2, 'the car stayed on its wheels over the kerb');
    assert.equal(r.none, 0, 'nothing is drawn when switched off');
    assert.ok(r.solidOff < r.solid);
    assert.equal(r.back, r.all, 'everything comes back');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('phase 4: a fast drive through downtown keeps up without gaps, new objects or slow steps', async () => {
  const g = await openGame({ path: '?seed=ZAC', viewport: { width: 256, height: 144 } });
  try {
    const r = await g.page.evaluate(async () => {
      const G = (window as any).__game, map = G.roads.map;
      G.view.renderer.setAnimationLoop(null);
      const times: number[] = [];
      const full: Record<string, number> = {};
      let lost = 0, missing = 0, waiting = 0;
      const line = map.lineNear(0, map.unwarp(G.where.x, G.where.z).u);
      const at0 = map.unwarp(G.where.x, G.where.z).v;
      // Counts what exists, not what has been on screen so far: a chunk may be drawn for the first time late in the drive.
      const shapes = () => { const all = new Set(); G.view.scene.traverse((o: any) => { if (o.geometry) all.add(o.geometry); }); return all.size; };
      const memory = () => ({ g: shapes(), t: G.view.renderer.info.memory.textures, c: G.city.created });
      let early: any;
      // The car is carried along the avenue at 180 km/h for two minutes, so traffic lights and corners do not matter here.
      G.car.update = () => {};
      for (let k = 0; k < 7200; k++) {
        const p = map.point(0, line, at0 + k * (50 / 60)), o = G.roads.origin;
        G.car.body.setTranslation({ x: p.x - p.dz * 5.4 - o.x, y: 0.72, z: p.z + p.dx * 5.4 - o.z }, true);
        G.car.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        const t = performance.now();
        G.step();
        times.push(performance.now() - t);
        waiting = Math.max(waiting, G.roads.waiting);
        if (k % 60 === 0) {
          for (const [id, q] of G.city.pools) { lost += q.lost; if (q.lost) full[id] = Math.max(full[id] ?? 0, q.lost); }
          for (const key of G.roads.live.keys()) if (!G.city.live.has(key)) missing++;
        }
        if (k % 240 === 0) G.draw(1 / 60, 0);
        if (k === 2400) early = memory();
      }
      times.sort((a, b) => a - b);
      return { lost, full, missing, waiting, early, late: memory(), median: times[3600], p99: times[7128], p999: times[7192], worst: times.at(-1), shifts: G.shifts };
    });
    console.log('   ', JSON.stringify(r));
    assert.equal(r.lost, 0, `pools overflowed: ${JSON.stringify(r.full)}`);
    assert.equal(r.missing, 0, 'every road chunk has its buildings');
    assert.deepEqual(r.late, r.early, 'nothing new is created after the first 40 seconds');
    assert.ok(r.p99! < 8, `99 of 100 steps took under ${r.p99} ms`);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
