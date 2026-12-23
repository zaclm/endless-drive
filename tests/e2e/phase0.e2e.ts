import assert from 'node:assert/strict';
import test from 'node:test';
import { openGame } from './helpers.ts';

test('phase 0: opens to a lit ground, menu works, a setting survives a reload', async () => {
  const g = await openGame({ path: '?map=pad' }); // the open test area: in the city, towers may hide the sky
  try {
    // Read the drawn picture: sky at the top, lit (not black) ground at the bottom.
    const pixels = await g.page.evaluate(() => {
      const game = (window as any).__game;
      game.view.render();
      const src = game.view.renderer.domElement as HTMLCanvasElement;
      const c = document.createElement('canvas');
      c.width = 64; c.height = 36;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(src, 0, 0, 64, 36);
      const at = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)];
      return { sky: at(4, 2), ground: at(4, 33) };
    });
    const sum = (p: number[]) => p[0]! + p[1]! + p[2]!;
    assert.ok(sum(pixels.sky) > 250, `sky ${pixels.sky}`);
    assert.ok(sum(pixels.ground) > 90, `ground ${pixels.ground}`);
    assert.notDeepEqual(pixels.sky, pixels.ground);
    await g.shot('phase0-start');

    await g.page.keyboard.press('Escape');
    await g.page.getByRole('button', { name: 'Display' }).click();
    assert.equal(await g.page.locator('.fps').isVisible(), true);
    await g.shot('phase0-menu');
    await g.page.getByLabel('FPS counter').uncheck();
    assert.equal(await g.page.locator('.fps').isVisible(), false);

    await g.page.reload();
    await g.ready();
    assert.equal(await g.page.evaluate(() => (window as any).__game.settings.get('hud.fps')), false);
    assert.equal(await g.page.locator('.fps').isVisible(), false);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
