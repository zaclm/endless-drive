import assert from 'node:assert/strict';
import test from 'node:test';
import { driver } from './driver.ts';
import { openGame } from './helpers.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */

test('phase 6: twelve minutes in rush hour traffic: the drive flows, nothing touches, no slow steps, nothing piles up', async () => {
  const g = await openGame({ path: '?seed=ZAC', args: ['--js-flags=--expose-gc', '--enable-precise-memory-info'], viewport: { width: 256, height: 144 }, traffic: true });
  try {
    await driver(g.page);
    const r = await g.page.evaluate(() => {
      const G = (window as any).__game, S = G.settings, info = G.view.renderer.info;
      G.view.renderer.setAnimationLoop(null);
      G.view.renderer.shadowMap.enabled = false;
      S.set('traffic.density', 1); S.set('time.hour', 8); S.set('time.flow', false); S.set('weather.mode', 'clear');
      const meshes = () => { let n = 0; G.view.scene.traverse((o: any) => { if (o.isMesh) n++; }); return n; };
      const from = G.where, steps: number[] = [], look = () => { (window as any).gc(); return { heap: (performance as any).memory.usedJSHeapSize / 1e6, meshes: meshes() - G.city.created - G.roads.created, bodies: G.world.bodies.len(), calls: info.render.calls }; };
      let early: any = null, cars = 0, fewest = 999, solid = 0, lost = 0, way = 0, last = from, slowest = 0;
      for (let k = 0; k < 12 * 3600; k++) {
        const t = performance.now();
        G.step();
        const ms = performance.now() - t;
        if (k > 600) steps.push(ms);
        if (k % 300) continue;
        G.draw(1 / 60, k * 16);
        const n = G.traffic.sim.cars.length;
        cars += n;
        if (k > 3600) fewest = Math.min(fewest, n);
        solid = Math.max(solid, G.traffic.bodies.filter((b: any) => b.car).length);
        for (const p of G.traffic.pools.values()) lost += p.lost;
        way += Math.hypot(G.where.x - last.x, G.where.z - last.z);
        last = G.where;
        slowest = Math.max(slowest, Math.max(...G.traffic.sim.cars.map((c: any) => c.still)));
        if (k === 3 * 3600) early = look();
      }
      steps.sort((a, b) => a - b);
      return { km: way / 1000, cars: Math.round(cars / 144), fewest, solid, lost, knocks: G.traffic.knocks, waited: G.waited, slowest, givenUp: G.traffic.sim.givenUp, early, late: look(), median: steps[steps.length >> 1], p99: steps[Math.floor(steps.length * 0.99)], p999: steps[Math.floor(steps.length * 0.999)], over8: steps.filter((x) => x > 8).length, worst: steps[steps.length - 1] };
    });
    console.log('   ', JSON.stringify(r));
    assert.ok(r.km > 4, `only ${r.km.toFixed(1)} km`);
    assert.ok(r.cars > 190 && r.fewest > 120, `${r.cars} cars, at least ${r.fewest}`);
    assert.equal(r.knocks, 0, 'nobody drove into the player');
    assert.equal(r.lost, 0);
    assert.equal(r.givenUp, 0);
    assert.ok(r.waited < 100 && r.slowest < 150, `player waited ${r.waited} s, somebody ${r.slowest} s`);
    // Ground and road pieces are made as new ground is covered and then reused (phase 2 and 4 test that); nothing else may grow.
    assert.equal(r.late.meshes, r.early.meshes);
    assert.ok(r.late.bodies <= 30, `${r.late.bodies} bodies`);
    assert.ok(r.late.heap < r.early.heap + 12, 'memory stays flat');
    // This computer has no graphics card and is much slower than the target, so only the work of the simulation is judged.
    assert.ok(r.median < 1.5 && r.p99 < 5 && r.p999 < 9, `steps ${r.median} / ${r.p99} / ${r.p999} ms`);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('phase 6: cars are solid, brake for the player, and the switch and slider work', async () => {
  const g = await openGame({ path: '?seed=ZAC', viewport: { width: 256, height: 144 }, traffic: true });
  try {
    const r = await g.page.evaluate(() => {
      const G = (window as any).__game, S = G.settings, sim = () => G.traffic.sim;
      G.view.renderer.setAnimationLoop(null);
      S.set('time.hour', 8); S.set('time.flow', false); S.set('weather.mode', 'clear'); S.set('traffic.density', 1);
      G.advance(1);
      const out: any = {};
      // Put the player 40 m in front of a car that is under way: it must stop behind.
      const stop = (ahead: number) => {
        let c: any = null;
        for (let k = 0; k < 6000 && !c; k++) {
          G.step();
          c = sim().cars.find((x: any) => !x.turn && x.v > 9 && x.v < 17 && x.link.length - x.d > ahead + 60 && Math.hypot(x.x - G.where.x, x.z - G.where.z) < 250 && !sim().cars.some((o: any) => o !== x && Math.hypot(o.x - x.x - x.dx * ahead, o.z - x.z - x.dz * ahead) < 14));
        }
        const o = G.roads.origin;
        G.car.place(c.x + c.dx * ahead - o.x, c.z + c.dz * ahead - o.z, Math.atan2(c.dx, c.dz));
        return c;
      };
      const knocks = G.traffic.knocks, car = stop(45), before = G.where;
      let nearest = 99;
      for (let k = 0; k < 480; k++) {
        G.step();
        // Free space between the two cars, along or beside the player's car.
        const f = G.car.forward(), dx = car.x - G.where.x, dz = car.z - G.where.z;
        nearest = Math.min(nearest, Math.max(Math.abs(dx * f.x + dz * f.z) - (car.length + 4.5) / 2, Math.abs(dx * f.z - dz * f.x) - (car.width + 1.8) / 2));
      }
      out.braked = { nearest, moved: Math.hypot(G.where.x - before.x, G.where.z - before.z), knocks: G.traffic.knocks - knocks };
      // Drive into the back of a standing car: it stops the player and stays where it is.
      G.car.place(0, 0);
      let c: any = null;
      for (let k = 0; k < 9000 && !c; k++) { G.step(); c = sim().cars.find((x: any) => !x.turn && x.still > 1 && x.d > 40 && Math.hypot(x.x - G.where.x, x.z - G.where.z) < 300 && !sim().cars.some((y: any) => y.link === x.link && y.d < x.d && y.d > x.d - 26)); }
      const o = G.roads.origin;
      G.car.place(c.x - c.dx * 14 - o.x, c.z - c.dz * 14 - o.z, Math.atan2(c.dx, c.dz));
      G.car.body.setLinvel({ x: c.dx * 9, y: 0, z: c.dz * 9 }, true);
      let through = false, high = 0;
      G.autopilot = () => ({ throttle: 0.3, steer: 0 });
      for (let k = 0; k < 150; k++) {
        G.step();
        const on = (G.where.x - c.x) * c.dx + (G.where.z - c.z) * c.dz, side = Math.abs(-(G.where.x - c.x) * c.dz + (G.where.z - c.z) * c.dx);
        if (on > -c.length / 2 - 1.6 && on < c.length / 2 && side < 1.2) through = true;
        high = Math.max(high, G.car.body.translation().y);
      }
      G.autopilot = null;
      out.crash = { through, high, upright: G.car.upright };
      // Fewer at night, none when switched off or at zero.
      G.car.place(0, 0);
      out.day = sim().cars.length;
      S.set('time.hour', 3); G.advance(60); out.night = sim().cars.length; out.wanted = sim().wanted;
      S.set('traffic.on', false); G.advance(1); G.draw(0, 0);
      out.off = sim().cars.length; out.solidOff = G.traffic.bodies.filter((b: any) => b.body.isEnabled()).length;
      const lights = new Set<number>(), head = [...G.city.live.values()].find((x: any) => x.lists.has('signalHead')) as any;
      for (let k = 0; k < 70; k++) { G.advance(1); lights.add(head.lists.get('signalHead').data[12]); }
      out.lights = [...lights].sort();
      S.set('traffic.on', true); G.advance(1); out.back = sim().cars.length;
      return out;
    });
    console.log('   ', JSON.stringify(r));
    assert.ok(r.braked.nearest > 0.2 && r.braked.moved < 0.5 && r.braked.knocks === 0, 'the car stopped or drove round the player');
    assert.ok(!r.crash.through && r.crash.high < 1.4 && r.crash.upright > 0.9, 'a bump is harmless');
    assert.ok(r.night < r.day * 0.4, `${r.night} at night, ${r.day} by day`);
    assert.equal(r.off, 0);
    assert.equal(r.solidOff, 0);
    assert.deepEqual(r.lights, [2, 3, 4], 'the lights keep changing');
    assert.ok(r.back > 5);
    await g.page.reload();
    await g.ready();
    assert.equal(await g.page.evaluate(() => (window as any).__game.settings.num('traffic.density')), 1);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('phase 6: pictures of traffic by day, at night and in the rain stay inside the drawing budget', async () => {
  const g = await openGame({ path: '?seed=ZAC', traffic: true });
  try {
    await driver(g.page);
    for (const [name, hour, weather, camera, seconds] of [['day', 13, 'clear', 'chase', 25], ['cockpit', 17, 'cloudy', 'cockpit', 22], ['night', 21, 'clear', 'chase', 30], ['night-rain', 22, 'storm', 'chase', 15]] as const) {
      const r = await g.page.evaluate(({ hour, weather, camera, seconds }: any) => {
        const G = (window as any).__game, S = G.settings, info = G.view.renderer.info;
        G.view.renderer.setAnimationLoop(null);
        document.querySelector('.hint')?.remove();
        S.set('traffic.density', 1); S.set('camera.mode', camera); S.set('time.hour', hour); S.set('time.flow', false); S.set('weather.mode', weather);
        G.air.weather.wet = weather === 'storm' ? 1 : 0;
        G.advance(seconds);
        // Mirrors and shadows take turns, so the number of calls swings by ten from picture to picture: the middle of nine counts.
        const calls: number[] = [], triangles: number[] = [], middle = (l: number[]) => l.sort((a, b) => a - b)[4];
        for (let k = 0; k < 14; k++) { G.step(); G.draw(1 / 60, 1000 + k * 16); if (k > 4) { calls.push(info.render.calls); triangles.push(info.render.triangles); } }
        return { calls: middle(calls), triangles: middle(triangles), programs: info.programs.length, cars: G.traffic.sim.cars.length };
      }, { hour, weather, camera, seconds });
      console.log(`    ${name}: ${JSON.stringify(r)}`);
      await g.shot(`phase6-${name}`);
      // 440 with the mirrors in the picture, as in phases 4 and 7. It was 420, which the view from the seat touches (418 to 421) since the cars got real cabins.
      assert.ok(r.calls < 440 && r.triangles < 3.2e6, `${r.calls} calls, ${r.triangles} triangles`);
    }
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
