import assert from 'node:assert/strict';
import test from 'node:test';
import { openGame } from './helpers.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */

test('the Neighbourhood: a mode of its own, where you talk to people, and the plain game stays as it was', async () => {
  const g = await openGame({ path: '?seed=TESTER', country: true, asPlayer: true, viewport: { width: 960, height: 540 } });
  const { page } = g;
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
  const game = (what: string) => page.evaluate(`(() => { const G = window.__game; return ${what}; })()`);
  const until = (what: string, timeout = 40000) => page.waitForFunction(`(() => { const G = window.__game; return ${what}; })()`, undefined, { timeout });
  try {
    // The plain game knows nothing of them, and does not read their figures.
    assert.equal(await game('G.cast.on'), false);
    const loads: string[] = [];
    page.on('request', (r: any) => { if (r.url().includes('cast.bin')) loads.push(r.url()); });
    await button('Drive').click();
    assert.equal(await game('G.cast.on'), false);
    assert.equal(await page.locator('.ask').isVisible(), false);
    assert.equal(loads.length, 0, 'nothing extra to load');

    // Into the mode, from the pause menu.
    await page.keyboard.press('Escape');
    await button('Neighbourhood').click();
    assert.match(await page.locator('.page').textContent(), /not met anybody yet/);
    await button('Go there').click();
    await until('G.cast.on && G.cast.bodies.length === 50');
    assert.equal(loads.length, 1);
    assert.ok(await game('G.cast.town.actors.filter((a) => a.out).length > 20'), 'people are out and about');
    assert.ok(await game('Math.hypot(G.where.x - G.cast.places.rosa.x, G.where.z - G.cast.places.rosa.z) < 40'), 'right by the café');
    await until('document.querySelector(".way b")?.textContent === "Little Rosa"');

    // Talk, with the keys.
    await until('G.cast.town.beside() !== null');
    await page.locator('.ask').waitFor({ state: 'visible' });
    await g.shot('cast-street');
    await page.keyboard.press('KeyT');
    const card = page.locator('.talk');
    await card.waitFor({ state: 'visible' });
    assert.equal(await game('G.tuning.open'), false, 'the same key does not open the tuning panel here');
    const who = await game('({ id: G.castUi.with.soul.id, name: G.castUi.with.soul.name, hello: G.castUi.with.soul.hello, tells: G.castUi.with.soul.tells })') as any;
    assert.equal(await card.locator('b').textContent(), who.name);
    assert.equal(await card.locator('p').textContent(), who.hello);
    await until('G.cameras.close > 0.95');
    await g.shot('cast-talk');
    await page.keyboard.press('Digit1');
    assert.equal(await card.locator('p').textContent(), who.tells[0]);
    assert.equal(await game(`G.cast.memory.met["${who.id}"].told`), 1);
    // Goodbye is always the last answer.
    await card.locator('.replies button').last().click();
    await card.waitFor({ state: 'hidden', timeout: 20000 });
    await until('G.cameras.close === 0');

    // Driving off in the middle of a sentence is fine too.
    await until('G.cast.town.beside() !== null');
    await page.keyboard.press('KeyT');
    await card.waitFor({ state: 'visible' });
    await page.keyboard.down('KeyW');
    await card.waitFor({ state: 'hidden', timeout: 40000 });
    await page.keyboard.up('KeyW');
    assert.equal(await game('G.castUi.with'), null);

    // Whom you met is in the notebook, and still there another day.
    await page.keyboard.press('Escape');
    await button('Neighbourhood').click();
    assert.ok((await page.locator('.person').count()) >= 1);
    await page.locator('.person summary').filter({ hasText: who.name }).click();
    assert.ok((await page.locator('.page').textContent()).includes(who.tells[0]));
    await g.shot('cast-notebook');
    await page.reload();
    await g.ready();
    assert.equal(await game(`G.cast.memory.met["${who.id}"].told`), 1);

    // "Drive" is the plain city again. (After "Another city" or "Drive" nobody is left over.)
    await button(/^Drive$/).click();
    assert.equal(await game('G.cast.on'), false);
    assert.equal(await game('G.cast.bodies.flat().every((p) => p.shown === 0)'), true);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('the Neighbourhood goes along: into another city, out to the highway and back', async () => {
  const g = await openGame({ path: '?seed=TESTER', country: true, viewport: { width: 640, height: 360 } });
  try {
    const r = await g.page.evaluate(async () => {
      const G = (window as any).__game, out: any = {};
      G.view.renderer.setAnimationLoop(null);
      G.goToNeighbourhood();
      await G.cast.load();
      const look = () => { for (let k = 0; k < 90; k++) G.step(); G.draw(1 / 60, 5000); return { on: G.cast.on, out: G.cast.town.actors.filter((a: any) => a.out).length, drawn: G.cast.bodies.flat().filter((p: any) => p.shown > 0).length, far: Math.hypot(G.where.x - G.cast.places.rosa.x, G.where.z - G.cast.places.rosa.z), seed: G.cast.places.rosa.x }; };
      out.first = look();
      G.goToCity('ABCDEF');
      out.other = look();
      G.goToHighway();
      out.highway = look();
      G.goToNeighbourhood();
      out.back = look();
      G.settings.set('cast.on', false);
      for (let k = 0; k < 30; k++) G.step();
      G.draw(1 / 60, 6000);
      out.off = G.cast.bodies.flat().filter((p: any) => p.shown > 0).length;
      return out;
    });
    assert.ok(r.first.drawn >= 8, JSON.stringify(r));
    assert.ok(r.other.on && r.other.seed !== r.first.seed && r.other.out > 20, JSON.stringify(r));
    assert.ok(r.highway.far > 500 && r.highway.drawn === 0, JSON.stringify(r));
    assert.ok(r.back.far < 40 && r.back.drawn >= 5, JSON.stringify(r));
    assert.equal(r.off, 0);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
