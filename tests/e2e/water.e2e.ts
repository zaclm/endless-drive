import assert from 'node:assert/strict';
import test from 'node:test';
import { openGame } from './helpers.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */

test('water and highway: no harbour is a trap, R leads back to the road, and one button leads to the highway', async () => {
  const g = await openGame({ path: '?seed=ZAC', country: true, viewport: { width: 640, height: 360 } });
  try {
    const r = await g.page.evaluate(() => {
      const G = (window as any).__game, map = G.roads.map;
      G.view.renderer.setAnimationLoop(null);
      G.autopilot = () => ({ handbrake: 1 });
      const at = map.unwarp(G.where.x, G.where.z), ci = Math.floor(map.lineIndex(0, at.u)), cj = Math.floor(map.lineIndex(1, at.v)), l: any[] = [];
      for (let i = ci - 40; i < ci + 40; i++) for (let j = cj - 20; j < cj + 20; j++) if (map.placeOf(i, j).district === 'waterfront') l.push([Math.hypot(i - ci, (j - cj) * 2), i, j]);
      l.sort((a, b) => a[0] - b[0]);
      let m: any = null;
      for (const [, i, j] of l) {
        const p = map.warp((map.lineAt(0, i) + map.lineAt(0, i + 1)) / 2, (map.lineAt(1, j) + map.lineAt(1, j + 1)) / 2);
        G.roads.shift(p.x, p.z); G.roads.update(p.x, p.z, Infinity); G.city.update(p.x, p.z, Infinity);
        for (const [, live] of G.city.live) for (const b of live.content.blocks) if (b.block.i === i && b.block.j === j) for (const q of b.patches) if (q.kind === 'water') m = { x: (q.points[0].x + q.points[2].x) / 2, z: (q.points[0].z + q.points[2].z) / 2 };
        if (m) break;
      }
      /** How far the car is from the middle line of the nearest road. */
      const toRoad = () => { const q = map.unwarp(G.where.x, G.where.z); return Math.min(...[0, 1].map((a) => { const s = a ? q.u : q.v, n = map.lineNear(a, a ? q.v : q.u), p = map.point(a, n, s); return Math.hypot(p.x - G.where.x, p.z - G.where.z); })); };
      const o = () => G.roads.origin, out: any = { harbour: !!m };
      G.car.place(m.x - o().x, m.z - o().z, 0, 0.4);
      for (let k = 0; k < 180; k++) G.step();
      out.rescued = { road: toRoad(), up: G.car.upright, y: G.car.body.translation().y, says: document.querySelector('.hints')?.textContent ?? '' };
      // Beside the road, on its roof.
      const w = { ...G.where };
      G.roads.shift(w.x, w.z);
      const n = map.lineNear(0, map.unwarp(w.x, w.z).u), p = map.point(0, n, map.unwarp(w.x, w.z).v);
      G.car.place(p.x + p.dz * 45 - o().x, p.z - p.dx * 45 - o().z, 0, 2);
      for (let k = 0; k < 30; k++) G.step();
      const before = toRoad();
      G.sinceReset = 99; G.resetCar();
      for (let k = 0; k < 90; k++) G.step();
      out.reset = { before, road: toRoad(), up: G.car.upright };
      return out;
    });
    assert.ok(r.harbour, 'ZAC has a harbour');
    assert.ok(r.rescued.road < 25 && r.rescued.up > 0.95 && r.rescued.y > 0.2, `on the road again after a fall into the harbour: ${JSON.stringify(r.rescued)}`);
    assert.match(r.rescued.says, /Out of the water/);
    assert.ok(r.reset.road < 25 && r.reset.up > 0.95, `R leads back to the road: ${JSON.stringify(r.reset)}`);

    // The highway: in the pause menu, and shown on the way sign.
    await g.page.evaluate(() => { const G = (window as any).__game; G.autopilot = null; G.view.renderer.setAnimationLoop((t: number) => G.frame(t)); });
    await g.page.keyboard.press('Escape');
    await g.page.getByRole('button', { name: 'To the highway', exact: true }).click();
    await g.page.waitForFunction(() => /km/.test(document.querySelector('.way')?.textContent ?? ''), undefined, { timeout: 30000 });
    const h = await g.page.evaluate(() => {
      const G = (window as any).__game, map = G.roads.map, q = map.unwarp(G.where.x, G.where.z), n = [map.lineNear(0, q.u), map.lineNear(1, q.v)], city = map.country.nearestCity(q.u, q.v);
      return { open: !map.country.urban(n[0], n[1]), sign: document.querySelector('.way')!.textContent, up: G.car.upright, away: Math.hypot(q.u - city.u, q.v - city.v) - city.r, menu: !!document.querySelector('.menu:not([hidden])') && G.open };
    });
    assert.ok(h.open && h.up > 0.95, `out on the open highway: ${JSON.stringify(h)}`);
    assert.deepEqual(g.errors, []);
    await g.shot('highway-button');
  } finally { await g.close(); }
});
