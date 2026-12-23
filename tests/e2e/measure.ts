/** Prints the numbers to compare before and after a phase: npm run measure */
import { openGame } from './helpers.ts';

const g = await openGame({ viewport: { width: 1920, height: 1080 }, traffic: true });
const out = await g.page.evaluate(() => {
  const game = (window as any).__game;
  game.view.renderer.setAnimationLoop(null);
  // Rush hour, the heaviest setting.
  game.settings.set('traffic.density', 1);
  game.settings.set('people.density', 1);
  game.settings.set('time.hour', 17);
  game.autopilot ??= () => ({ throttle: 0.6, steer: 0.1 });
  const steps: number[] = [], draws: number[] = [];
  let calls = 0, triangles = 0;
  for (let i = 0; i < 900; i++) {
    let t = performance.now();
    game.step();
    steps.push(performance.now() - t);
    if (i % 10) continue;
    t = performance.now();
    game.draw(1 / 60, t);
    draws.push(performance.now() - t);
    calls = Math.max(calls, game.view.renderer.info.render.calls);
    triangles = Math.max(triangles, game.view.renderer.info.render.triangles);
  }
  const mid = (a: number[]) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)]!.toFixed(2);
  return {
    'simulation step, median ms': mid(steps), 'draw submit on CPU, median ms': mid(draws),
    'draw calls': calls, triangles, 'geometries': game.view.renderer.info.memory.geometries,
    'JS heap MB': Math.round((performance as any).memory.usedJSHeapSize / 1e6),
  };
});
console.table(out);
await g.close();
