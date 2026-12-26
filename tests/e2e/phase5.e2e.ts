import assert from 'node:assert/strict';
import test from 'node:test';
import { openGame } from './helpers.ts';

/** Sets hour and weather at once and draws a picture. Returns its average brightness and the cost of drawing it. */
const scene = ({ hour, mode, camera = 'chase' }: { hour: number; mode: string; camera?: string }) => {
  const G = (window as any).__game;
  G.view.renderer.setAnimationLoop(null);
  document.querySelector('.hint')?.remove();
  G.settings.set('time.flow', false);
  G.settings.set('time.hour', hour);
  G.settings.set('weather.mode', mode);
  G.settings.set('camera.mode', camera);
  for (let k = 0; k < 200; k++) { G.air.hurry = 9; G.air.preview(0.1); }
  G.air.hurry = 1;
  G.advance(3);
  G.draw(1 / 60, 1000);
  G.draw(1 / 60, 1016);
  const c = document.createElement('canvas');
  c.width = 64; c.height = 36;
  const x = c.getContext('2d')!;
  x.drawImage(G.view.renderer.domElement, 0, 0, 64, 36);
  const d = x.getImageData(0, 0, 64, 36).data;
  let sum = 0, top = 0;
  for (let i = 0; i < d.length; i += 4) { const v = (d[i]! + d[i + 1]! + d[i + 2]!) / 3; sum += v; top = Math.max(top, v); }
  const { info } = G.view.renderer;
  return { light: Math.round(sum / (d.length / 4)), brightest: Math.round(top), calls: info.render.calls, triangles: info.render.triangles, programs: info.programs.length, textures: info.memory.textures };
};

test('phase 5: day, dusk, night, rain, storm and fog all draw, inside the budget, without new shaders on the way', async () => {
  const g = await openGame({ path: '?seed=ZAC' });
  try {
    const list = [['day', 12, 'clear'], ['dusk', 18.2, 'clear'], ['night', 22, 'clear'], ['night-rain', 22, 'rain'], ['storm-cockpit', 23, 'storm', 'cockpit'], ['fog', 8, 'fog']] as const;
    const seen: Record<string, any> = {};
    for (const [name, hour, mode, camera] of list) {
      seen[name] = await g.page.evaluate(scene, { hour, mode, camera });
      console.log(`    ${name}: ${JSON.stringify(seen[name])}`);
      await g.shot(`phase5-${name}`);
      assert.ok(seen[name].calls < 420 && seen[name].triangles < 2_600_000);
      assert.equal(seen[name].programs, seen.day.programs, 'shaders are ready before they are needed');
    }
    assert.ok(seen.day.light > seen.night.light * 1.5, 'night is darker than day');
    assert.ok(seen.night.brightest > 150, 'but the city is lit');
    assert.ok(seen['night-rain'].calls > seen.night.calls, 'wet roads mirror the street');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('phase 5: time and weather run by themselves, and each part can be switched off or locked', async () => {
  const g = await openGame({ path: '?seed=ZAC', viewport: { width: 256, height: 144 } });
  try {
    const r = await g.page.evaluate(() => {
      const G = (window as any).__game, { settings: s, air } = G, out: any = {};
      G.view.renderer.setAnimationLoop(null);
      // Only the weather and the clock, so an hour passes in a moment.
      const pass = (minutes: number, each?: () => void) => { for (let i = 0; i < minutes * 3600; i++) { air.step(1 / 60); each?.(); } };
      const start = air.hour, kinds = new Set<string>();
      pass(12, () => kinds.add(air.weather.kind));
      out.sixHours = (air.hour - start + 24) % 24;
      out.sliderFollows = Math.abs(s.num('time.hour') - air.hour) < 0.26;
      pass(40, () => kinds.add(air.weather.kind));
      out.kinds = [...kinds];
      s.set('time.flow', false);
      s.set('time.hour', 23);
      s.set('weather.mode', 'storm');
      let strikes = 0;
      air.onStrike.push(() => strikes++);
      pass(10);
      out.locked = [air.hour, air.weather.kind, air.weather.rain, strikes > 10, air.grip < 0.8];
      const draw = () => { G.draw(1 / 60, 2000); return G.view.renderer.info.render.calls; };
      s.set('camera.mode', 'cockpit');
      const wet = draw();
      out.glass = G.model.windscreen.glass.visible;
      s.set('weather.reflections', false);
      out.mirrorSaves = wet - draw();
      s.set('weather.glass', false);
      draw();
      out.glassOff = G.model.windscreen.glass.visible;
      s.set('weather.rainAmount', 0);
      draw();
      out.dropsOff = G.rain.mesh.visible;
      s.set('weather.grip', false);
      out.gripOff = air.grip;
      strikes = 0;
      s.set('weather.thunder', false);
      s.set('weather.wipers', false);
      pass(3);
      out.quiet = [strikes, air.flash, air.wipers.t > 100];
      out.fog = G.view.fog.near;
      s.set('weather.fogAmount', 0);
      draw();
      out.fogOff = G.view.fog.near;
      return out;
    });
    console.log('   ', JSON.stringify(r));
    assert.ok(Math.abs(r.sixHours - 6) < 0.01, 'twelve minutes are a quarter of a 48 minute day');
    assert.ok(r.sliderFollows);
    assert.ok(r.kinds.length >= 3, 'the weather changes by itself');
    assert.deepEqual(r.locked, [23, 'storm', 1, true, true]);
    assert.equal(r.glass, true);
    assert.ok(r.mirrorSaves > 20);
    assert.deepEqual([r.glassOff, r.dropsOff, r.gripOff], [false, false, 1]);
    assert.deepEqual(r.quiet, [0, 0, true]);
    assert.ok(r.fog < 2000 && r.fogOff > 50000);

    // Chosen in the menu, kept after a reload.
    await g.page.reload();
    await g.ready();
    assert.deepEqual(await g.page.evaluate(() => { const G = (window as any).__game; return [G.air.hour, G.air.weather.kind, G.air.weather.rain]; }), [23, 'storm', 1]);
    await g.page.keyboard.press('Escape');
    await g.page.getByRole('button', { name: 'Time and weather' }).click();
    assert.equal(await g.page.locator('output[for="set-time.hour"]').textContent(), '23:00');
    await g.shot('phase5-menu');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('phase 5: braking takes longer in the rain, rain can be heard and switched off', async () => {
  const g = await openGame({ path: '?map=pad', viewport: { width: 256, height: 144 } });
  try {
    const r = await g.page.evaluate(async () => {
      const G = (window as any).__game, s = G.settings;
      G.view.renderer.setAnimationLoop(null);
      s.set('time.flow', false);
      const stop = (mode: string) => {
        s.set('weather.mode', mode);
        for (let i = 0; i < 400 * 60; i++) G.air.step(1 / 60);
        G.car.place(0, 0, 0);
        G.settle();
        G.car.body.setLinvel({ x: 0, y: 0, z: 27.8 }, true);
        G.autopilot = () => ({ brake: 1 });
        const from = G.car.body.translation().z;
        for (let i = 0; i < 900 && (i < 30 || G.car.speed > 0.3); i++) G.step();
        G.autopilot = () => ({});
        return G.car.body.translation().z - from;
      };
      const dry = stop('clear'), wet = stop('storm');
      const { ctx } = G.audio, meter = ctx.createAnalyser(), data = new Float32Array(2048);
      G.weatherAudio.bus.connect(meter);
      await ctx.resume();
      const level = async () => {
        let sum = 0;
        for (let k = 0; k < 20; k++) { G.draw(1 / 60, 3000 + k * 16); await new Promise((ok) => setTimeout(ok, 50)); if (k > 11) { meter.getFloatTimeDomainData(data); sum += data.reduce((a, v) => a + v * v, 0) / data.length; } }
        return Math.sqrt(sum / 8);
      };
      const loud = await level();
      s.set('sound.weatherOn', false);
      await level();
      return { dry, wet, loud, off: await level() };
    });
    console.log('   ', JSON.stringify(r));
    assert.ok(r.wet > r.dry * 1.15 && r.wet < r.dry * 1.8, 'longer, but still in control');
    assert.ok(r.loud > 0.01 && r.off < r.loud / 20);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('phase 5: a closed car keeps out the noise of driving fast, in the dry and in a storm', async () => {
  const g = await openGame({ path: '?map=pad', viewport: { width: 256, height: 144 } });
  try {
    const r = await g.page.evaluate(async () => {
      const G = (window as any).__game, { ctx, master } = G.audio, meter = ctx.createAnalyser(), data = new Float32Array(32768);
      G.view.renderer.setAnimationLoop(null);
      meter.fftSize = data.length;
      master.connect(meter);
      await ctx.resume();
      /** Loudness in dB at 120 km/h. */
      const level = async (rain: number, camera: string) => {
        G.settings.set('camera.mode', camera);
        for (let k = 0; k < 2; k++) G.draw(1 / 60, 3000 + k * 16); // the game itself notices where the camera is
        for (let k = 0; k < 10; k++) { G.carAudio.update(3100, 0.45, 33.3, 0, 0, false); G.weatherAudio.update(rain, rain, rain * 0.6, 0, 33.3, camera === 'cockpit', 1 / 60, 1000, false); await new Promise((ok) => setTimeout(ok, 50)); }
        await new Promise((ok) => setTimeout(ok, 1000));
        meter.getFloatTimeDomainData(data);
        return 10 * Math.log10(data.reduce((a, v) => a + v * v, 0) / data.length);
      };
      const out = { dry: [await level(0, 'chase'), await level(0, 'cockpit')], storm: [await level(1, 'chase'), await level(1, 'cockpit')], hood: await level(0, 'hood') };
      G.settings.set('sound.cabin', 0);
      return { ...out, off: await level(0, 'cockpit') };
    });
    console.log('   ', JSON.stringify(r));
    for (const [outside, inside] of [r.dry, r.storm]) assert.ok(outside! - inside! > 5 && outside! - inside! < 14, `inside is ${(outside! - inside!).toFixed(1)} dB quieter`);
    assert.ok(Math.abs(r.hood - r.dry[0]!) < 1.5, 'the hood camera is outside');
    assert.ok(Math.abs(r.off - r.dry[0]!) < 1.5, 'the slider at 0 switches it off');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
