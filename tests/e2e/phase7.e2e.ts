import assert from 'node:assert/strict';
import test from 'node:test';
import { driver } from './driver.ts';
import { openGame } from './helpers.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */

test('phase 7: people cost next to nothing, are drawn walking, and the switch and slider work', async () => {
  const g = await openGame({ path: '?seed=ZAC', viewport: { width: 256, height: 144 }, traffic: true });
  try {
    await driver(g.page);
    const r = await g.page.evaluate(() => {
      const G = (window as any).__game, S = G.settings, info = G.view.renderer.info;
      G.view.renderer.setAnimationLoop(null);
      S.set('time.flow', false); S.set('time.hour', 12); S.set('weather.mode', 'clear'); S.set('traffic.density', 1); S.set('people.density', 1);
      G.advance(5);
      const mid = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1]!;
      const time = (on: boolean) => {
        S.set('people.on', on);
        G.advance(2);
        const step: number[] = [], draw: number[] = [];
        for (let k = 0; k < 600; k++) {
          let t = performance.now();
          G.step();
          step.push(performance.now() - t);
          if (k % 15) continue;
          t = performance.now();
          G.draw(1 / 60, k * 16);
          draw.push(performance.now() - t);
        }
        return { step: mid(step), draw: mid(draw), calls: info.render.calls, triangles: info.render.triangles, people: G.people.sim.walkers.length };
      };
      const out: any = { without: time(false), with: time(true) };
      // Only what is in view gets drawn, so the next street has other numbers. People are judged in one and the same place,
      // over seven pictures, because some passes take turns.
      const most = () => { let calls = 0, triangles = 0; for (let k = 0; k < 7; k++) { G.draw(1 / 60, k * 16); calls = Math.max(calls, info.render.calls); triangles = Math.max(triangles, info.render.triangles); } return { calls, triangles }; };
      const here = most();
      S.set('people.on', false);
      const empty = most();
      S.set('people.on', true);
      G.advance(1);
      out.cost = { calls: here.calls - empty.calls, triangles: here.triangles - empty.triangles };
      const steps: number[] = [];
      let lost = 0, touched = 0;
      for (let k = 0; k < 60 * 240; k++) {
        const t = performance.now();
        G.step();
        steps.push(performance.now() - t);
        const w = G.where, f = G.car.forward();
        for (const p of G.people.sim.walkers) { const dx = p.x - w.x, dz = p.z - w.z; if (Math.abs(dx * f.x + dz * f.z) < 2.2 && Math.abs(dx * f.z - dz * f.x) < 0.9) touched++; }
        if (k % 300 === 0) { G.draw(1 / 60, k * 16); for (const p of G.people.pools.values()) lost += p.lost; }
      }
      steps.sort((a, b) => a - b);
      Object.assign(out, { lost, touched, knocks: G.traffic.knocks, waited: G.waited, p99: steps[Math.floor(steps.length * 0.99)], p999: steps[Math.floor(steps.length * 0.999)], worst: steps[steps.length - 1] });
      S.set('time.hour', 3); G.advance(60); out.night = G.people.sim.walkers.length;
      S.set('people.on', false); G.advance(1); G.draw(0, 0); out.off = G.people.sim.walkers.length;
      S.set('people.on', true); S.set('time.hour', 12); S.set('people.density', 0); G.advance(1); out.zero = G.people.sim.walkers.length;
      S.set('people.density', 0.7);
      return out;
    });
    console.log('   ', JSON.stringify(r));
    assert.ok(r.with.people > 150, `${r.with.people} people`);
    assert.ok(r.with.step - r.without.step < 0.5 && r.cost.calls <= 12 && r.cost.triangles < 350000);
    assert.ok(r.cost.calls > 0 && r.cost.triangles > 10000, 'and they are really drawn');
    assert.equal(r.lost, 0);
    assert.equal(r.touched, 0);
    assert.equal(r.knocks, 0);
    assert.ok(r.waited < 120, `the drive stood still for ${r.waited} s`);
    assert.ok(r.p99 < 5 && r.p999 < 9, `steps ${r.p99} / ${r.p999} ms`);
    assert.ok(r.night < r.with.people * 0.15, `${r.night} at 3 am`);
    assert.equal(r.off, 0);
    assert.equal(r.zero, 0);
    await g.page.reload();
    await g.ready();
    assert.equal(await g.page.evaluate(() => (window as any).__game.settings.num('people.density')), 0.7);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('phase 7: pictures: downtown at noon, the same street at 3 am, a rainy evening', async () => {
  const g = await openGame({ path: '?seed=ZAC', traffic: true });
  try {
    for (const [name, hour, weather] of [['noon', 12, 'clear'], ['3am', 3, 'clear'], ['rain', 20, 'rain']] as const) {
      const r = await g.page.evaluate(({ hour, weather }: any) => {
        const G = (window as any).__game, S = G.settings, info = G.view.renderer.info;
        G.view.renderer.setAnimationLoop(null);
        document.querySelector('.hint')?.remove();
        S.set('time.flow', false); S.set('time.hour', hour); S.set('weather.mode', weather);
        G.air.weather.wet = weather === 'rain' ? 1 : 0;
        S.set('people.on', false); S.set('people.on', true); // starts the street afresh for this hour
        G.advance(20);
        for (let k = 0; k < 4; k++) { G.step(); G.draw(1 / 60, 1000 + k * 16); }
        const w = G.where;
        return { near: G.people.sim.walkers.filter((p: any) => Math.hypot(p.x - w.x, p.z - w.z) < 100).length, calls: info.render.calls, triangles: info.render.triangles, programs: info.programs.length };
      }, { hour, weather });
      console.log(`    ${name}: ${JSON.stringify(r)}`);
      await g.shot(`phase7-${name}`);
      assert.ok(name === 'noon' ? r.near > 50 : name === '3am' ? r.near < 8 : r.near > 8, `${r.near} people near at ${name}`);
      assert.ok(r.calls < 440 && r.triangles < 3.4e6);
    }
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
