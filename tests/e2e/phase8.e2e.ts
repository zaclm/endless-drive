import assert from 'node:assert/strict';
import test from 'node:test';
import { openGame } from './helpers.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Puts the car on a highway out of the first city and lets it keep one lane at a set speed, or slower behind others. */
const highway = (page: any, axis: 0 | 1, from: number, top: number): Promise<void> => page.evaluate(([axis, from, top]: number[]) => {
  const G = (window as any).__game, map = G.roads.map, line = map.country.trunkLine(axis, 0), spec = G.car.spec, lane = 7.05;
  G.view.renderer.setAnimationLoop(null);
  // Axis 1 roads count their side the other way round.
  G.spot = (s: number, d: number) => { const p = map.point(axis, line, s); return { x: p.x - p.dz * d, z: p.z + p.dx * d, dx: p.dx, dz: p.dz }; };
  G.along = () => { const q = map.unwarp(G.where.x, G.where.z); return axis === 0 ? q.v : q.u; };
  const p = G.spot(from, lane);
  G.roads.shift(p.x, p.z);
  G.roads.update(p.x, p.z, Infinity);
  G.city.update(p.x, p.z, Infinity);
  G.car.place(0, 0, Math.atan2(p.dx, p.dz), map.heightAt(p.x, p.z) + 0.75);
  G.settle();
  G.top = top;
  G.autopilot = () => {
    const at = G.where, speed = G.car.speed, a = G.spot(G.along() + 7 + speed * 0.45, lane), ax = a.x - at.x, az = a.z - at.z;
    const angle = Math.atan((4 * spec.halfWheelbase * Math.sin(Math.atan2(ax, az) - G.car.yaw)) / Math.hypot(ax, az));
    const limit = Math.min(0.6, (2 * spec.halfWheelbase * 11) / Math.max(1, speed * speed) + 0.035);
    let gap = Infinity, ahead = 0;
    for (const c of G.traffic?.on ? G.traffic.sim.cars : []) {
      const dx = c.x - at.x, dz = c.z - at.z, on = dx * a.dx + dz * a.dz;
      if (on < 1 || on > 160 || Math.abs(-dx * a.dz + dz * a.dx) > 2.2) continue;
      const g = on - 2.3 - c.length / 2;
      if (g < gap) { gap = g; ahead = Math.max(0, c.dx * a.dx + c.dz * a.dz) * c.v; }
    }
    const want = 3 + speed * 1.3 + (speed * Math.max(0, speed - ahead)) / 6, pull = (gap < Infinity ? 1 - (speed / G.top) ** 2 : (G.top - speed) * 0.4) - (want / Math.max(0.3, gap)) ** 2;
    return { throttle: Math.max(0, Math.min(1, pull)), brake: pull < -0.05 ? Math.min(1, -pull * 0.6) : 0, steer: Math.max(-1, Math.min(1, -angle / limit)) };
  };
}, [axis, from, top]);

test('phase 8: out of one city, more than ten minutes of open road, and into a city that looks different', async () => {
  const g = await openGame({ path: '?seed=ZAC', country: true, viewport: { width: 256, height: 144 }, args: ['--js-flags=--expose-gc', '--enable-precise-memory-info'] });
  try {
    await highway(g.page, 0, 60, 110 / 3.6);
    const r = await g.page.evaluate(async () => {
      const G = (window as any).__game, map = G.roads.map, c = map.country, S = G.settings, V3 = G.view.camera.position.constructor;
      S.set('graphics.shadows', false); S.set('time.flow', false); S.set('time.hour', 13); S.set('weather.mode', 'clear'); S.set('country.on', true);
      const home = c.nearestCity(0, 0), seen = new Set<string>(), times: number[] = [], info = G.view.renderer.info;
      let open = 0, biggest = 0, highest = 0, gaps = 0, lost = 0, calls = 0, triangles = 0, under = 0, tilt = 0, shapes = 0, meshes = 0;
      /** Height of the drawn tarmac at a world point, or null. */
      const tarmac = (x: number, z: number): number | null => {
        for (const k of G.roads.live.values()) {
          const o = k.roads.origin;
          if (Math.abs(o.x - x) > 260 || Math.abs(o.z - z) > 260 || !k.mesh.visible) continue;
          const geo = k.mesh.geometry, pos = geo.attributes.position.array, idx = geo.index.array, n = geo.drawRange.count, px = x - G.roads.origin.x - k.mesh.position.x, pz = z - G.roads.origin.z - k.mesh.position.z;
          for (let t = 0; t < n; t += 3) {
            const [a, b, d] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], e = (i: number, j: number) => (pos[j] - pos[i]) * (pz - pos[i + 2]) - (pos[j + 2] - pos[i + 2]) * (px - pos[i]);
            const e1 = e(b, d), e2 = e(d, a), e3 = e(a, b), sum = e1 + e2 + e3;
            if (e1 <= 0.05 && e2 <= 0.05 && e3 <= 0.05 && sum < -1e-3) return (e1 * pos[a + 1] + e2 * pos[b + 1] + e3 * pos[d + 1]) / sum;
          }
        }
        return null;
      };
      let steps = 0, slowest = 99, down = 0;
      const p = new V3();
      while (G.along() < 30000 && steps < 80000) {
        const t = performance.now();
        G.step();
        times.push(performance.now() - t);
        steps++;
        const q = map.unwarp(G.where.x, G.where.z), y = G.car.body.translation().y, land = map.heightAt(G.where.x, G.where.z);
        if (!c.urban(map.lineNear(0, q.u), map.lineNear(1, q.v))) open++;
        if (steps > 900) slowest = Math.min(slowest, G.car.speed);
        under = Math.min(under, y - land - 0.3);
        biggest = Math.max(biggest, y - land);
        highest = Math.max(highest, land);
        const o = G.car.body.rotation();
        tilt = Math.max(tilt, Math.abs(2 * (o.y * o.z - o.w * o.x)));
        if (steps % 60 === 0) {
          const near = c.nearest(q.u, q.v), w = c.mix(near.stretch, near.s), k = w.indexOf(Math.max(...w));
          if (G.open > 0.9) seen.add(['farmland', 'forest', 'hills', 'desert', 'coast'][k]!);
          for (const ahead of [30, 250, 600]) for (const side of [-13.9, 0.5, 13.9]) {
            const o = G.spot(G.along() + ahead, side), h = tarmac(o.x, o.z);
            if (h === null || Math.abs(h - map.heightAt(o.x, o.z)) > 0.35) gaps++;
          }
        }
        if (steps % 300 === 0) {
          G.draw(1 / 60, steps * 16.7);
          for (const l of G.city.pools.values()) lost += l.lost;
          if (G.open > 0.9) { calls = Math.max(calls, info.render.calls); triangles = Math.max(triangles, info.render.triangles); }
          p.copy(G.view.camera.position);
          down = Math.min(down, p.y - map.heightAt(p.x + G.roads.origin.x, p.z + G.roads.origin.z));
          if (steps === 24000) { shapes = info.memory.geometries; meshes = G.city.land.created; }
          await new Promise((f) => setTimeout(f));
        }
      }
      const q = map.unwarp(G.where.x, G.where.z), here = c.nearestCity(q.u, q.v);
      times.sort((a, b) => a - b);
      return {
        minutes: steps / 3600, openMinutes: open / 3600, seen: [...seen], biggest, under, highest, tilt, gaps, lost, calls, triangles, slowest, camera: down,
        from: [home.name, home.character], to: [here.name, here.character], arrived: Math.hypot(here.u - q.u, here.v - q.v),
        median: times[times.length >> 1], p999: times[Math.floor(times.length * 0.999)], worst: times.at(-1), over8: times.filter((t) => t > 8).length,
        newShapes: info.memory.geometries - shapes, newMeshes: G.city.land.created - meshes, shifts: G.shifts,
      };
    });
    console.log('   ', JSON.stringify(r));
    assert.ok(r.openMinutes > 10, `${r.openMinutes} minutes of open road`);
    assert.ok(r.seen.length >= 3, 'three kinds of land on the way');
    assert.ok(r.arrived < 2500, 'arrived in the next city');
    assert.notEqual(r.from[0], r.to[0]);
    assert.notEqual(r.from[1], r.to[1], 'and it is another kind of city');
    assert.ok(r.under > -0.2, 'the car never sank into the ground');
    assert.ok(r.biggest < 1.6, `the car flew ${r.biggest} m`);
    assert.ok(r.highest > 8 && r.tilt > 0.02, 'the road climbs hills');
    assert.equal(r.gaps, 0, 'road everywhere, at the height the car drives on');
    assert.equal(r.lost, 0, 'nothing left out of the picture');
    assert.ok(r.slowest > 24);
    assert.ok(r.camera >= 0, 'the camera stays above the ground');
    assert.ok(r.calls < 450 && r.triangles < 1_900_000);
    assert.ok(r.p999 < 8, `1 in 1000 steps took ${r.p999} ms`);
    assert.equal(r.newShapes, 0, 'the second half of the drive needs no new shapes');
    assert.equal(r.newMeshes, 0);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('phase 8: traffic drives over hills, the exit leads to a petrol station, and off the road the ground holds', async () => {
  const g = await openGame({ path: '?seed=ZAC', country: true, traffic: true, viewport: { width: 256, height: 144 } });
  try {
    await highway(g.page, 1, 12000, 27);
    const r = await g.page.evaluate(() => {
      const G = (window as any).__game, map = G.roads.map, c = map.country;
      G.settings.set('graphics.shadows', false); G.settings.set('traffic.density', 1);
      let cars = 0, wrong = 0, nose = 0, crash = 0, behind = 0;
      for (let k = 0; k < 60 * 100; k++) {
        G.step();
        if (k % 60) continue;
        cars = Math.max(cars, G.traffic.sim.cars.length);
        // The solid bodies of other cars stand on the road.
        G.traffic.world?.bodies?.forEach((b: any) => { if (!b.isKinematic?.() || !b.isEnabled()) return; const t = b.translation(), y = map.heightAt(t.x + G.roads.origin.x, t.z + G.roads.origin.z); if (t.y > -3 && Math.abs(t.y - y) > 2.6) wrong++; nose = Math.max(nose, Math.abs(b.rotation().x)); });
        if (G.car.bump > 3) crash++;
        if (G.car.speed < 5) behind++;
      }
      const drove = G.along() - 12000;
      // Off the highway: up the ramp of a stop, onto its paving.
      const stop = c.stretch(1, 0, 0).stops.find((p: any) => p.sign === 1);
      const paved: number[] = [];
      for (const [t, d] of [[-150, 17.5], [-110, 24.5], [-60, 40], [0, 45], [60, 40], [150, 17.5]] as const) {
        const p = G.spot(stop.s + t, d);
        G.roads.shift(p.x, p.z); G.roads.update(p.x, p.z, Infinity); G.city.update(p.x, p.z, Infinity); G.city.tick = 0; G.city.update(p.x, p.z, Infinity);
        const own = G.roads.map.heightAt(p.x, p.z);
        paved.push(own);
        G.car.place(0, 0, 0.3, own + 0.9); G.settle();
        G.autopilot = () => ({ throttle: 0, brake: 1, handbrake: 1 });
        for (let k = 0; k < 90; k++) G.step();
        if (Math.abs(G.car.body.translation().y - map.heightAt(G.where.x, G.where.z) - 0.7) > 0.3) wrong += 100;
      }
      // Rough ground: straight off the road across the hills for half a minute.
      const p = G.spot(13500, 40);
      G.roads.shift(p.x, p.z); G.roads.update(p.x, p.z, Infinity); G.city.update(p.x, p.z, Infinity); G.city.tick = 0; G.city.update(p.x, p.z, Infinity);
      G.settings.set('city.trees', false);
      G.car.place(0, 0, Math.atan2(-p.dz, p.dx), map.heightAt(p.x, p.z) + 1); G.settle();
      G.autopilot = () => ({ throttle: G.car.speed < 14 ? 0.8 : 0, steer: 0 });
      let sunk = 0, far = 0;
      const start = { ...G.where };
      for (let k = 0; k < 60 * 30; k++) { G.step(); sunk = Math.min(sunk, G.car.body.translation().y - map.heightAt(G.where.x, G.where.z)); }
      far = Math.hypot(G.where.x - start.x, G.where.z - start.z);
      return { cars, wrong, nose, crash, behind, drove, paved: paved.map((x) => +x.toFixed(2)), sunk, far };
    });
    console.log('   ', JSON.stringify(r));
    assert.ok(r.cars > 25, `${r.cars} cars on a country highway at rush hour`);
    assert.equal(r.wrong, 0, 'cars and paving are at the height of the road');
    assert.ok(r.drove > 1800, `drove ${r.drove} m in traffic`);
    assert.equal(r.crash, 0);
    assert.ok(Math.max(...r.paved) - Math.min(...r.paved) < 0.6, 'the stop is level');
    assert.ok(r.sunk > -0.4, `the car sank ${r.sunk} m into a hillside`);
    assert.ok(r.far > 100, `and drove ${r.far} m over open ground`);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('phase 8: the switch turns the country off and on while driving, without moving the car in town', async () => {
  const g = await openGame({ path: '?seed=ZAC', country: true, viewport: { width: 256, height: 144 } });
  try {
    await highway(g.page, 0, 300, 25);
    const r = await g.page.evaluate(() => {
      const G = (window as any).__game, S = G.settings;
      G.advance(5);
      const before = { ...G.where }, speed = G.car.speed;
      S.set('country.on', false);
      const off = { moved: Math.hypot(G.where.x - before.x, G.where.z - before.z), country: G.roads.map.country, speed: G.car.speed - speed };
      G.advance(3);
      G.draw(1 / 60, 100);
      S.set('country.on', true);
      G.advance(3);
      const on = G.roads.map.country !== null;
      // Far out on the highway it has to go back to town.
      const p = G.roads.map.point(0, G.roads.map.country.trunkLine(0, 0), 9000);
      G.roads.shift(p.x, p.z); G.roads.update(p.x, p.z, Infinity); G.city.update(p.x, p.z, Infinity);
      G.car.place(0, 0, 0, G.roads.map.heightAt(p.x, p.z) + 0.75); G.settle(); G.autopilot = null;
      const height = G.car.body.translation().y;
      S.set('country.on', false);
      G.advance(1);
      return { off, on, height, home: Math.hypot(G.where.x, G.where.z), y: G.car.body.translation().y, hidden: G.city.land.live.size > 0 && [...G.city.land.live.values()].every((c: any) => !c.mesh) };
    });
    console.log('   ', JSON.stringify(r));
    assert.equal(r.off.moved, 0);
    assert.equal(r.off.country, null);
    assert.ok(Math.abs(r.off.speed) < 0.01);
    assert.ok(r.on && r.height > 1.5 && r.home < 2300 && r.y < 1 && r.hidden);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
