import assert from 'node:assert/strict';
import test from 'node:test';
import { openGame } from './helpers.ts';

test('phase 2: 30 minutes in one direction shows no gap, dead end, stutter or memory climb', async () => {
  // Small picture: this machine draws in software, and the test is about the world, not pixels.
  const g = await openGame({ path: '?seed=LONGDRIVE', args: ['--js-flags=--expose-gc', '--enable-precise-memory-info'], viewport: { width: 256, height: 144 } });
  try {
    await g.page.exposeFunction('report', (line: string) => console.log(`    ${line}`));
    const r = await g.page.evaluate(async () => {
      const w = window as any, G = w.__game;
      G.view.renderer.setAnimationLoop(null);
      const map = G.roads.map, V3 = G.view.camera.position.constructor;
      let line = 0;
      while (map.lineClass(0, line) !== 'highway') line++;
      const s0 = map.lineAt(1, 0) + 60, p0 = map.point(0, line, s0);
      G.roads.shift(p0.x, p0.z);
      G.roads.update(p0.x, p0.z, Infinity);
      G.car.place(-p0.dz * 7, p0.dx * 7, Math.atan2(p0.dx, p0.dz));
      const spec = G.car.spec;
      G.autopilot = () => {
        const at = G.where, plan = map.unwarp(at.x, at.z);
        const speed = G.car.speed, s = plan.v + 7 + speed * 0.45, a = map.point(0, line, s);
        const ax = a.x - a.dz * 7.05 - at.x, az = a.z + a.dx * 7.05 - at.z;
        const err = Math.atan2(ax, az) - G.car.yaw;
        const angle = Math.atan((4 * spec.halfWheelbase * Math.sin(err)) / Math.hypot(ax, az));
        const limit = Math.min(0.6, 2 * spec.halfWheelbase * 11 / Math.max(1, speed * speed) + 0.035);
        return { throttle: Math.max(0, Math.min(1, (52 - speed) * 0.4)), steer: Math.max(-1, Math.min(1, -angle / limit)) };
      };
      // Is there drawn tarmac under this world point? Looks at the real meshes on the graphics side.
      const covered = (x: number, z: number) => {
        for (const c of G.roads.live.values()) {
          const o = c.roads.origin;
          if (Math.abs(o.x - x) > 240 || Math.abs(o.z - z) > 240 || !c.mesh.visible) continue;
          const geo = c.mesh.geometry, pos = geo.attributes.position.array, idx = geo.index.array, n = geo.drawRange.count;
          const px = x - G.roads.origin.x - c.mesh.position.x, pz = z - G.roads.origin.z - c.mesh.position.z;
          for (let t = 0; t < n; t += 3) {
            const [a, b, d] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
            const e = (i: number, j: number) => (pos[j] - pos[i]) * (pz - pos[i + 2]) - (pos[j + 2] - pos[i + 2]) * (px - pos[i]);
            const e1 = e(a, b), e2 = e(b, d), e3 = e(d, a);
            if ((e1 <= 0.05 && e2 <= 0.05 && e3 <= 0.05)) return true;
          }
        }
        return false;
      };
      const mark = () => { w.gc(); return { heap: (performance as any).memory.usedJSHeapSize / 1e6, geometries: G.view.renderer.info.memory.geometries, textures: G.view.renderer.info.memory.textures, meshes: G.roads.created, live: G.roads.live.size }; };
      const times = new Float32Array(30 * 60 * 60);
      let gaps = 0, checks = 0, offRoad = 0, waitingMax = 0, slowest = 99, biggestJump = 0, early: any = null;
      const before = new V3(), after = new V3();
      for (let i = 0; i < times.length; i++) {
        const shifts = G.shifts;
        if (i % 60 === 0) { G.draw(1 / 60, i * 16.7); before.copy(G.view.camera.position); before.x += G.roads.origin.x; before.z += G.roads.origin.z; }
        const t = performance.now();
        G.step();
        times[i] = performance.now() - t;
        if (G.shifts !== shifts) {
          // Draw either side of an origin shift: the camera must not jump in the world.
          before.copy(G.view.camera.position);
          G.draw(1 / 60, 0); after.copy(G.view.camera.position);
          biggestJump = Math.max(biggestJump, Math.abs(after.distanceTo(G.drawn.p) - 7));
        }
        waitingMax = Math.max(waitingMax, G.roads.waiting);
        if (i > 1200) slowest = Math.min(slowest, G.car.speed);
        if (i % 30 === 0) {
          const at = G.where, s = map.unwarp(at.x, at.z).v;
          if (!covered(at.x, at.z)) offRoad++;
          for (const ahead of [40, 200, 450, 700]) for (const side of [-13.9, 0.5, 13.9]) {
            const p = map.point(0, line, s + ahead);
            checks++;
            if (!covered(p.x - p.dz * side, p.z + p.dx * side)) gaps++;
          }
          if (map.arms(line, map.lineNear(1, s + 400)).length < 2) gaps++;
        }
        if (i === 5 * 3600) early = mark();
        if (i % 18000 === 17999) { w.report(`${(i + 1) / 3600} min, ${(Math.hypot(G.where.x - p0.x, G.where.z - p0.z) / 1000).toFixed(1)} km, ${Math.round(G.car.speed * 3.6)} km/h, ${JSON.stringify(mark())}`); await new Promise((f) => setTimeout(f)); }
      }
      const late = mark();
      const sorted = times.slice().sort();
      return {
        km: Math.hypot(G.where.x - p0.x, G.where.z - p0.z) / 1000, gaps, checks, offRoad, waitingMax, slowest, shifts: G.shifts, biggestJump, early, late,
        median: sorted[sorted.length >> 1], p999: sorted[Math.floor(sorted.length * 0.999)], over8: times.filter((t) => t > 8).length, worst: sorted.at(-1),
      };
    });
    console.log('   ', JSON.stringify(r));
    assert.ok(r.km > 80, `drove ${r.km} km`);
    assert.ok(r.checks > 40000);
    assert.equal(r.gaps, 0, 'no gap or dead end');
    assert.equal(r.offRoad, 0, 'the car was always on tarmac');
    assert.ok(r.slowest > 40, 'nothing stopped or slowed the car');
    assert.ok(r.shifts > 30, `origin shifted ${r.shifts} times`);
    assert.ok(r.biggestJump < 2.5, `camera jumped ${r.biggestJump} m`);
    assert.ok(r.p999! < 8, `1 in 1000 steps took ${r.p999} ms`);
    assert.ok(r.over8 < 30, `${r.over8} of 108000 steps took over half a frame`);
    assert.equal(r.late.geometries, r.early.geometries, 'no new geometry after the first minutes');
    assert.equal(r.late.textures, r.early.textures);
    assert.equal(r.late.meshes, r.early.meshes, 'chunk objects are reused');
    assert.ok(r.late.heap - r.early.heap < 3, `memory went from ${r.early.heap} to ${r.late.heap} MB`);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('phase 2: random city at launch, code shown in the menu, typing it brings the city back', async () => {
  const g = await openGame();
  try {
    const look = () => g.page.evaluate(() => {
      const G = (window as any).__game;
      return { seed: G.seed, roads: JSON.stringify([...G.roads.live.keys()].sort().slice(0, 9).map((k: string) => G.roads.live.get(k).roads)) };
    });
    const first = await look();
    assert.match(first.seed, /^[A-Z2-9]{6}$/);
    await g.shot('phase2-start');
    await g.page.reload();
    await g.ready();
    const second = await look();
    assert.notEqual(second.seed, first.seed, 'every launch is a new city');
    assert.notEqual(second.roads, first.roads);
    await g.page.keyboard.press('Escape');
    await g.page.getByRole('button', { name: 'City', exact: true }).click();
    assert.equal(await g.page.locator('.seed').textContent(), second.seed);
    await g.shot('phase2-city-menu');
    await g.page.getByLabel('Go to a city').fill(first.seed.toLowerCase());
    await g.page.keyboard.press('Enter');
    assert.equal(await g.page.locator('.seed').textContent(), first.seed);
    assert.deepEqual(await look(), first, 'same code, same roads');
    // Typing letters in the box must not open the tuning panel or drive the car.
    assert.equal(await g.page.locator('.tuning').isVisible(), false);
    await g.page.keyboard.press('Escape');
    await g.page.keyboard.down('KeyW');
    await g.page.waitForFunction(() => (window as any).__game.car.speed > 10, undefined, { timeout: 30000 });
    await g.shot('phase2-driving');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
