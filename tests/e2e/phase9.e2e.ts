import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { driver, highway } from './driver.ts';
import { openGame, type Page } from './helpers.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
const small = { width: 640, height: 360 };
const stop = (page: Page) => page.evaluate(() => { (window as any).__game.view.renderer.setAnimationLoop(null); });
const until = (page: Page, what: string, timeout = 30000) => page.waitForFunction(what, undefined, { timeout });

test('phase 9: main menu first, choose a car, drive, and come back to the same city another day', async () => {
  const g = await openGame({ asPlayer: true, viewport: small, traffic: true });
  const { page } = g;
  try {
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    assert.equal(await page.locator('.title').isVisible(), true);
    assert.equal(await page.locator('.hud').isVisible(), false, 'no speedometer behind the menu');
    assert.equal(await page.getByRole('button', { name: /^Back to/ }).isVisible(), false, 'nothing to go back to the first time');
    // The city behind the menu is alive, but the keys do not drive the car.
    const start = await page.evaluate(() => { const G = (window as any).__game; return { hour: G.air.hour, ...G.where }; });
    await page.keyboard.down('KeyW');
    await until(page, `__game.air.hour > ${start.hour + 0.004}`);
    await page.keyboard.up('KeyW');
    assert.ok(await page.evaluate((s: any) => Math.hypot((window as any).__game.where.x - s.x, (window as any).__game.where.z - s.z) < 0.5, start));
    await g.shot('phase9-title');
    await button('Next car').click();
    assert.equal(await page.evaluate(() => (window as any).__game.settings.str('car.model')), 'sport');
    assert.equal(await page.locator('.title .pick b').textContent(), 'Sports car');
    // Settings open on top and come back here.
    await button('Settings').click();
    assert.equal(await page.locator('.title').isVisible(), false);
    assert.equal(await page.locator('.panel h1').textContent(), 'Settings');
    await button('Graphics').click();
    await g.shot('phase9-graphics');
    await button('Done').click();
    assert.equal(await page.locator('.title').isVisible(), true);
    await button('Another city').click();
    const city = await page.evaluate(() => (window as any).__game.seed);
    await button('Drive').click();
    assert.equal(await page.locator('.title').isVisible(), false);
    assert.equal(await page.locator('.hud').isVisible(), true);
    await page.keyboard.down('KeyW');
    await until(page, '__game.car.speed > 3');
    await page.keyboard.up('KeyW');

    await page.reload();
    await g.ready();
    assert.notEqual(await page.evaluate(() => (window as any).__game.seed), city, 'a new city by itself');
    await page.getByRole('button', { name: `Back to ${city}` }).click();
    assert.equal(await page.evaluate(() => (window as any).__game.seed), city);
    await button('Drive').click();
    // And from the pause menu back to the main menu.
    await page.keyboard.press('Escape');
    await button('Main menu').click();
    assert.equal(await page.locator('.title').isVisible(), true);
    await page.evaluate(() => (window as any).__game.settings.set('menu.start', false));
    await page.reload();
    await g.ready();
    assert.equal(await page.locator('.title').isVisible(), false, 'the menu can be switched off');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('phase 9: four cars, changed in the middle of a drive, each with its own look, sound and tuning', async () => {
  const g = await openGame({ path: '?seed=ZAC', viewport: small });
  const { page } = g;
  try {
    await stop(page);
    await driver(page, 20);
    const r = await page.evaluate(() => {
      const G = (window as any).__game, S = G.settings, out: any[] = [];
      G.advance(12);
      G.draw(1 / 60, 0);
      const info = G.view.renderer.info.memory, programs = () => G.view.renderer.info.programs.length;
      let shapes = 0, compiled = 0;
      for (let round = 0; round < 3; round++) for (const id of ['sport', 'taxi', 'offroad', 'sedan']) {
        const at = { ...G.where }, speed = G.car.speed, sound = G.carAudio.engine.buffer;
        S.set('car.model', id);
        const jump = Math.hypot(G.where.x - at.x, G.where.z - at.z), kept = G.car.speed - speed;
        G.draw(1 / 60, 16);
        G.advance(4);
        for (const mode of ['cockpit', 'hood', 'chase']) { S.set('camera.mode', mode); G.draw(1 / 60, 32); }
        out.push({ id, jump, kept, speed: G.car.speed, upright: G.car.upright, mass: G.car.body.mass(), newSound: G.carAudio.engine.buffer !== sound, gears: G.car.spec.gears.length });
        if (round === 0 && id === 'sedan') compiled = programs();
      }
      // Standing still, so that no new streets are built while counting.
      G.autopilot = () => ({ handbrake: 1, brake: 0, throttle: 0 });
      G.advance(6);
      for (let round = 0; round < 3; round++) {
        for (const id of ['sport', 'taxi', 'offroad', 'sedan']) { S.set('car.model', id); for (const mode of ['cockpit', 'chase']) { S.set('camera.mode', mode); G.draw(0, 0); } }
        if (round === 0) shapes = info.geometries;
      }
      return { out, extraShapes: info.geometries - shapes, extraPrograms: programs() - compiled };
    });
    for (const c of r.out) {
      assert.ok(c.jump < 0.01 && Math.abs(c.kept) < 0.01, `${c.id} keeps place and speed`);
      assert.ok(c.speed > 1 || c.speed > -0.5);
      assert.ok(c.upright > 0.99 && c.newSound);
    }
    assert.equal(new Set(r.out.map((c: any) => Math.round(c.mass))).size, 4);
    assert.equal(r.extraShapes, 0, 'the old car is thrown away');
    assert.equal(r.extraPrograms, 0, 'nothing to compile, so no stutter');

    // Tuning belongs to one car and survives a reload; paint works on all of them.
    const tune = await page.evaluate(() => {
      const G = (window as any).__game, S = G.settings;
      S.set('car.model', 'taxi');
      S.set('car.paint', 'blue');
      G.tuning.toggle(true);
      const slider = document.querySelector('.tuning input[aria-label]') as HTMLInputElement, field = Object.keys(JSON.parse(S.str('car.tuning.taxi')));
      slider.value = slider.max;
      slider.dispatchEvent(new Event('input'));
      const taxi = JSON.parse(S.str('car.tuning.taxi'));
      S.set('car.model', 'sedan');
      return { field, taxi, sedan: S.str('car.tuning'), title: document.querySelector('.tuning')!.textContent, colour: G.model.paint.color.getHex() };
    });
    assert.equal(tune.field.length, 0);
    assert.equal(Object.keys(tune.taxi).length, 1);
    assert.equal(tune.sedan, '{}');
    assert.equal(tune.colour, 0x1c3f78);
    await page.evaluate(() => (window as any).__game.settings.set('car.model', 'taxi'));
    await page.reload();
    await g.ready();
    const back = await page.evaluate((key: string) => { const G = (window as any).__game; return { gears: G.car.spec.gears.length, value: G.car.spec.tuning[key] }; }, Object.keys(tune.taxi)[0]);
    assert.equal(back.gears, 4, 'still the taxi');
    assert.equal(back.value, Object.values(tune.taxi)[0]);
    // The garage in the menu.
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Car', exact: true }).click();
    await page.getByRole('button', { name: /^4x4/ }).click();
    assert.equal(await page.evaluate(() => (window as any).__game.car.spec.gears.length), 6);
    await g.shot('phase9-garage');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('phase 9: cruise control, indicators and horn from the keyboard, and dials that tell the truth', async () => {
  const g = await openGame({ path: '?map=pad', viewport: { width: 480, height: 270 } });
  const { page } = g;
  try {
    await page.evaluate(() => { const G = (window as any).__game; G.settings.set('camera.mode', 'cockpit'); G.car.body.setLinvel({ x: 0, y: 0, z: 16 }, true); });
    await until(page, '__game.car.speed > 10'); // cruise control needs a moving car, and the speed is measured in the next step
    await page.keyboard.press('KeyX');
    await until(page, '__game.cruise.target !== null');
    const set = await page.evaluate(() => (window as any).__game.cruise.target);
    const t = await page.evaluate(() => { const G = (window as any).__game; G.advance(8); return { speed: G.car.speed, throttle: G.pedals.throttle }; });
    assert.ok(Math.abs(t.speed - set) < 0.7, `holds ${set}, drives ${t.speed}`);
    assert.ok(t.throttle > 0.01);
    await page.keyboard.press('Comma');
    await until(page, '__game.indicators.side === -1 && __game.model.mats.left.emissiveIntensity > 1');
    const dash = await page.evaluate(() => { const G = (window as any).__game, c = G.model.cockpit; G.draw(1 / 60, 5); return { needle: c.needles[1].rotation.z, speed: G.car.speed * 3.6, dial: c.dial, shown: c.shown.middle, right: G.model.mats.right.emissiveIntensity }; });
    assert.ok(Math.abs(-dash.needle - (-0.75 + (1.5 * dash.speed) / dash.dial) * Math.PI) < 0.02, 'the needle shows the speed');
    assert.match(dash.shown, /SET \d+/);
    assert.equal(dash.right, 0);
    await page.keyboard.press('Period');
    await until(page, '__game.indicators.side === 1');
    await page.keyboard.down('KeyH');
    await until(page, '__game.carAudio.hornGain.gain.value > 0.1');
    await page.keyboard.up('KeyH');
    await until(page, '__game.carAudio.hornGain.gain.value < 0.02');
    await page.keyboard.down('KeyS');
    await until(page, '__game.cruise.target === null');
    await page.keyboard.up('KeyS');
    // Switched off, the keys do nothing.
    await page.evaluate(() => { const G = (window as any).__game; for (const id of ['car.cruise', 'car.blinkers']) G.settings.set(id, false); G.car.body.setLinvel({ x: 0, y: 0, z: 16 }, true); });
    await page.keyboard.press('KeyX');
    await page.keyboard.press('Comma');
    const f = await page.evaluate(() => (window as any).__game.frames);
    await until(page, `__game.frames > ${f + 2}`);
    assert.deepEqual(await page.evaluate(() => [(window as any).__game.cruise.target, (window as any).__game.indicators.side]), [null, 0]);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('phase 9: photo mode freezes the world, flies the camera, saves a large picture and gives everything back', async () => {
  const g = await openGame({ path: '?seed=ZAC', viewport: small, traffic: true });
  const { page } = g;
  try {
    await page.evaluate(() => { const G = (window as any).__game; G.settings.set('camera.mode', 'cockpit'); G.settings.set('time.flow', false); G.car.body.setLinvel({ x: 0, y: 0, z: 0 }, true); });
    await page.keyboard.press('KeyP');
    await until(page, '__game.photo.open');
    const state = () => page.evaluate(() => { const G = (window as any).__game, c = G.view.camera.position; return { car: JSON.stringify(G.where), traffic: G.traffic.time, camera: [c.x, c.y, c.z], outside: G.model.outside.visible, frames: G.frames }; });
    const before = await state();
    assert.equal(await page.locator('.hud').isVisible(), false);
    await page.keyboard.down('KeyS');
    await page.keyboard.down('KeyE');
    // Time, not pictures: a fast graphics card draws a dozen of them before the camera has got going.
    await until(page, `__game.frames > ${before.frames + 12}`);
    await page.waitForTimeout(500);
    await page.keyboard.up('KeyS');
    await page.keyboard.up('KeyE');
    const after = await state();
    assert.equal(after.car, before.car);
    assert.equal(after.traffic, before.traffic);
    assert.equal(after.outside, true);
    assert.ok(Math.hypot(...after.camera.map((v: number, k: number) => v - before.camera[k])) > 1);
    // It can not leave the detailed world or go under the ground.
    const far = await page.evaluate(() => { const G = (window as any).__game; G.photo.at.set(5000, -50, 0); G.draw(0, 0, 0.016); const c = G.view.camera.position, p = G.car.body.translation(); return { d: Math.hypot(c.x - p.x, c.z - p.z), y: c.y }; });
    assert.ok(far.d <= 91 && far.y >= 0.2);
    await page.evaluate(() => { const G = (window as any).__game, p = G.car.body.translation(); G.photo.at.set(p.x - 4, 1.2, p.z + 6); G.photo.yaw = -0.6; G.photo.pitch = 0; for (const [k, v] of [['photo.colour', 0], ['photo.tilt', 6], ['photo.grid', true], ['time.hour', 18.5]]) G.settings.set(k, v); });
    const f = (await state()).frames;
    await until(page, `__game.frames > ${f + 6}`);
    await g.shot('phase9-photo');
    const wait = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save picture' }).click();
    const file = await wait, png = readFileSync(await file.path());
    assert.match(file.suggestedFilename(), /^endless-drive-.*\.png$/);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [small.width * 2, small.height * 2]);
    assert.ok(png.length > 60000, 'and it is not an empty picture');
    // The colour setting really is black and white.
    const grey = await page.evaluate(async () => {
      const G = (window as any).__game, blob = await G.photo.save(), image = await createImageBitmap(blob), c = new OffscreenCanvas(64, 36).getContext('2d')!;
      c.drawImage(image, 0, 0, 64, 36);
      const d = c.getImageData(0, 0, 64, 36).data;
      let worst = 0, light = 0;
      for (let i = 0; i < d.length; i += 4) { worst = Math.max(worst, Math.abs(d[i]! - d[i + 2]!)); light = Math.max(light, d[i]!); }
      return { worst, light, size: [G.view.canvas.width, G.view.canvas.height] };
    });
    assert.ok(grey.worst < 26 && grey.light > 60, JSON.stringify(grey));
    assert.deepEqual(grey.size, [small.width, small.height], 'back to the normal size');
    await page.keyboard.press('Escape');
    await until(page, '!__game.photo.open');
    const end = await page.evaluate(() => { const G = (window as any).__game; return { inside: G.model.interior.visible && !G.model.outside.visible, grade: G.view.post.grade.toArray(), blocked: G.input.blocked, menu: G.menu.open }; });
    assert.deepEqual(end, { inside: true, grade: [1, 1, 0], blocked: false, menu: false });
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('phase 9: graphics presets set everything, and changing one thing makes it your own mix', async () => {
  const g = await openGame({ path: '?seed=ZAC', viewport: { width: 480, height: 270 } });
  try {
    await stop(g.page);
    const r = await g.page.evaluate(() => {
      const G = (window as any).__game, S = G.settings, out: Record<string, any> = {};
      G.autopilot = () => ({ handbrake: 1 });
      for (const p of ['low', 'medium', 'ultra', 'high']) {
        S.set('graphics.preset', p);
        G.advance(3);
        // The city is filled in bit by bit while driving. Counted is the full one.
        G.roads.update(G.where.x, G.where.z, Infinity); G.city.update(G.where.x, G.where.z, Infinity); G.settle();
        // The far shadow zone is drawn in every seventh picture only, so the fullest of eight counts.
        let triangles = 0;
        for (let k = 0; k < 8; k++) { G.draw(1 / 60, 16 * k); triangles = Math.max(triangles, G.view.renderer.info.render.triangles); }
        out[p] = { still: S.str('graphics.preset'), width: G.view.canvas.width, samples: G.view.post.target.samples, film: G.view.post.film, fog: G.view.fog.far, triangles, bloom: S.bool('graphics.bloom') };
      }
      S.set('graphics.drawDistance', 1200);
      out.own = S.str('graphics.preset');
      S.resetGroup('Graphics');
      out.reset = [S.str('graphics.preset'), S.num('graphics.drawDistance')];
      return out;
    });
    console.log('   ', JSON.stringify(r));
    for (const p of ['low', 'medium', 'ultra', 'high']) assert.equal(r[p].still, p);
    assert.ok(r.low.width < r.medium.width && r.medium.width < r.high.width && r.high.width < r.ultra.width);
    assert.ok(r.low.triangles < r.high.triangles * 0.8 && r.ultra.triangles > r.high.triangles);
    assert.deepEqual([r.low.film, r.high.film, r.high.samples], [false, true, 0], 'High is put together from several pictures');
    assert.equal(r.own, 'custom');
    assert.deepEqual(r.reset, ['high', 900]);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('phase 9: every setting can be turned off and on in the middle of a drive', async () => {
  const g = await openGame({ path: '?seed=ZAC', traffic: true, country: true, viewport: { width: 256, height: 144 } });
  try {
    await stop(g.page);
    await driver(g.page, 15);
    await g.page.evaluate(() => { const G = (window as any).__game; G.settings.set('hud.cockpit', true); G.advance(8); });
    const ids: string[] = await g.page.evaluate(() => (window as any).__game.settings.list().filter((d: any) => d.type !== 'data').map((d: any) => d.id));
    // What the plan asks for by name has to be among them.
    for (const id of ['traffic.on', 'traffic.density', 'people.on', 'people.density', 'weather.mode', 'time.flow', 'time.hour', 'country.on', 'hud.on', 'sound.carOn', 'graphics.preset', 'graphics.drawDistance', 'sound.master', 'cockpit.detail', 'camera.mode', 'car.cruise']) assert.ok(ids.includes(id), id);
    const memory: any[] = [];
    let stuck = 0;
    for (let round = 0; round < 3; round++) {
      for (const id of ids) {
        const r = await g.page.evaluate((id: string) => {
          const G = (window as any).__game, S = G.settings, d = S.list().find((x: any) => x.id === id), was = S.get(id);
          const values = d.type === 'toggle' ? [!was, was, !was] : d.type === 'slider' ? [d.min, d.max] : d.options.map((o: any) => o.value);
          let wrong = 0;
          for (const v of [...values, was]) {
            S.set(id, v);
            if (S.get(id) !== v) wrong++;
            const p = { ...G.where };
            G.advance(0.25);
            G.draw(1 / 60, performance.now());
            const q = G.where, c = G.view.camera.position;
            if (![q.x, q.z, c.x, c.y, c.z, G.car.speed].every(Number.isFinite) || Math.hypot(q.x - p.x, q.z - p.z) > 12) wrong++;
          }
          return wrong;
        }, id);
        assert.equal(r, 0, `${id} misbehaves`);
      }
      // Off everything at once, a while of driving, and back on.
      const speed = await g.page.evaluate(() => {
        const G = (window as any).__game, S = G.settings, all = S.list().filter((d: any) => d.type === 'toggle' && d.id !== 'country.on'), was = all.map((d: any) => S.get(d.id));
        for (const d of all) S.set(d.id, false);
        G.advance(3);
        G.draw(1 / 60, 0);
        const bare = G.view.renderer.info.render.triangles;
        all.forEach((d: any, k: number) => S.set(d.id, was[k]));
        G.advance(5);
        for (let k = 0; k < 4; k++) G.draw(1 / 60, 16 * k);
        return { bare, full: G.view.renderer.info.render.triangles, upright: G.car.upright };
      });
      assert.ok(speed.bare < speed.full / 2 && speed.upright > 0.9, JSON.stringify(speed));
      memory.push(await g.page.evaluate(() => { const i = (window as any).__game.view.renderer.info; return { geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs.length }; }));
      const settings = await g.page.evaluate(() => { const S = (window as any).__game.settings; return S.list().filter((d: any) => d.type !== 'data' && S.get(d.id) !== d.default).map((d: any) => d.id); });
      stuck = settings.filter((id: string) => !['menu.start', 'graphics.auto', 'hud.cockpit', 'time.hour', 'traffic.on', 'people.on'].includes(id)).length;
      assert.equal(stuck, 0, `left changed: ${settings}`);
    }
    console.log('   ', ids.length, 'settings', JSON.stringify(memory));
    // Each of the fifty goes to the graphics card when first seen, so a few may still come late. A real leak would add one for every switch.
    assert.ok(memory[2].geometries - memory[1].geometries <= 15 && memory[2].textures <= memory[1].textures + 1 && memory[2].programs <= memory[1].programs, 'switching leaves nothing behind');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('phase 9: two hours of driving through cities and country with everything on, steady in speed and memory', async () => {
  const g = await openGame({ path: '?seed=ZAC', country: true, traffic: true, viewport: { width: 192, height: 108 }, args: ['--js-flags=--expose-gc', '--enable-precise-memory-info'] });
  try {
    await highway(g.page, 0, 60, 125 / 3.6);
    await g.page.evaluate(() => {
      const G = (window as any).__game;
      G.settings.set('graphics.shadows', false); // only slows the software renderer down
      G.settings.set('time.day', 24);
      G.soak = { cities: new Set(), weather: new Set(), lost: 0, crash: 0, still: 0, stand: 0, longest: 0, km: 0 };
    });
    const parts: any[] = [];
    for (let part = 0; part < 12; part++) {
      const r = await g.page.evaluate(async (part: number) => {
        const G = (window as any).__game, S = G.settings, K = G.soak, map = G.roads.map, c = map.country, N = 36000, times = new Float32Array(N), draws: number[] = [];
        const from = G.along();
        for (let i = 0; i < N; i++) {
          let t = performance.now();
          G.step();
          times[i] = performance.now() - t;
          if (G.car.bump > 4) K.crash++;
          if (G.car.speed < 2) { K.still++; K.longest = Math.max(K.longest, ++K.stand / 60); } else K.stand = 0;
          // A player who changes things now and then: camera, car, radio.
          if (i % 6000 === 3000) S.set('camera.mode', ['cockpit', 'hood', 'chase'][(i / 3000 + part) % 3 | 0]);
          if (i === 20000) S.set('car.model', ['sport', 'offroad', 'sedan'][part % 3]);
          if (i % 9000 === 100) G.radio.turn(1);
          if (i % 400 === 0) {
            t = performance.now();
            G.draw(1 / 60, i * 16.7);
            draws.push(performance.now() - t);
            for (const l of G.city.pools.values()) K.lost += l.lost;
            const q = map.unwarp(G.where.x, G.where.z), near = c.nearestCity(q.u, q.v);
            if (Math.hypot(near.u - q.u, near.v - q.v) < 1500) K.cities.add(near.name);
            K.weather.add(G.air.weather.rain > 0.3 ? 'rain' : 'dry');
            await new Promise((f) => setTimeout(f));
          }
        }
        K.km += (G.along() - from) / 1000;
        (window as any).gc();
        times.sort();
        draws.sort((a, b) => a - b);
        const m = G.view.renderer.info;
        return {
          median: times[N >> 1]!, p999: times[Math.floor(N * 0.999)]!, worst: times[N - 1]!, over8: times.filter((t) => t > 8).length, draw: draws[draws.length >> 1]!,
          heap: (performance as any).memory.usedJSHeapSize / 1e6, geometries: m.memory.geometries, textures: m.memory.textures, programs: m.programs.length, nodes: document.querySelectorAll('*').length,
          km: K.km, bodies: G.world.bodies.len(), colliders: G.world.colliders.len(), cities: [...K.cities], weather: [...K.weather], lost: K.lost, crash: K.crash, still: K.still / 3600, longest: K.longest,
        };
      }, part);
      console.log(`    ${(part + 1) * 10} min ${JSON.stringify({ ...r, cities: r.cities.length, weather: r.weather.join() }, (_, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v))}`);
      parts.push(r);
    }
    // Compare the second hour with the settled part of the first.
    const mean = (from: number, to: number, key: string) => parts.slice(from, to).reduce((s, p) => s + p[key], 0) / (to - from), late = parts.at(-1);
    // The highways have traffic lights inside cities, and the test driver never overtakes.
    assert.ok(late.km > 110 && late.cities.length >= 4, `${late.km} km, ${late.cities.length} cities`);
    assert.equal(late.lost, 0);
    assert.ok(late.longest < 100, `stood ${late.longest} s in one go: a red light, never a jam`);
    assert.equal(late.crash, 0);
    assert.ok(mean(8, 12, 'median') < mean(2, 6, 'median') * 1.35 + 0.05, 'steps do not get slower');
    assert.ok(mean(8, 12, 'draw') < mean(2, 6, 'draw') * 1.35 + 0.3, 'pictures do not get slower');
    assert.ok(mean(8, 12, 'heap') < mean(2, 6, 'heap') + 6, 'memory does not climb');
    for (const key of ['geometries', 'textures', 'programs', 'bodies', 'colliders', 'nodes']) assert.ok(late[key] <= Math.max(...parts.slice(0, 6).map((p) => p[key])) + 3, `${key} grew to ${late[key]}`);
    for (const p of parts) assert.ok(p.p999 < 8, `1 in 1000 steps took ${p.p999} ms`);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
