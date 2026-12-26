import assert from 'node:assert/strict';
import test from 'node:test';
import { openGame, type Page } from './helpers.ts';

const state = (page: Page) => page.evaluate(() => {
  const g = (window as any).__game;
  const p = g.car.body.translation();
  return { x: p.x, z: p.z, speed: g.car.speed, yaw: g.car.yaw, camera: g.cameras.mode, gear: g.car.drive.gear };
});
/** Keys are read once per picture, and software drawing can be slow, so wait for the result and not for a fixed time. */
const until = (page: Page, what: string) => page.waitForFunction(what, undefined, { timeout: 15000 });

test('phase 1: keyboard drives the car, cameras, headlights, sound and speedometer work', async () => {
  const g = await openGame({ path: '?map=pad' });
  try {
    await g.shot('phase1-parked');
    await g.page.keyboard.down('KeyW');
    await g.page.waitForFunction(() => (window as any).__game.car.speed > 8, undefined, { timeout: 30000 });
    assert.notEqual(await g.page.locator('.digits b').textContent(), '0');
    const sound = await g.page.evaluate(() => {
      const m = (window as any).__game.carAudio.meter;
      const d = new Float32Array(m.fftSize);
      m.getFloatTimeDomainData(d);
      return Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length);
    });
    assert.ok(sound > 0.005, `engine is silent: ${sound}`);
    const before = await state(g.page);
    await g.page.keyboard.down('KeyD');
    await g.page.waitForTimeout(1200);
    await g.shot('phase1-chase-turn');
    const after = await state(g.page);
    assert.ok(Math.sin(after.yaw - before.yaw) < -0.1, 'D turns right');
    await g.page.keyboard.up('KeyD');
    await g.page.keyboard.up('KeyW');
    await g.page.waitForTimeout(600);
    await g.page.keyboard.press('KeyC');
    await until(g.page, `__game.cameras.mode === 'hood'`);
    await g.shot('phase1-hood');
    await g.page.keyboard.press('KeyC');
    await until(g.page, `__game.cameras.mode === 'cockpit'`);
    await g.shot('phase1-cockpit');
    await g.page.keyboard.press('KeyC');
    await g.page.keyboard.press('KeyL');
    await until(g.page, '__game.model.headlightsOn === false');

    await g.page.keyboard.press('KeyT');
    await g.page.getByLabel('Rear grip').fill('0.8');
    assert.equal(await g.page.evaluate(() => (window as any).__game.car.spec.tuning.gripRear), 0.8);
    await g.page.waitForTimeout(300);
    await g.shot('phase1-tuning');
    await g.page.reload();
    await g.ready();
    assert.equal(await g.page.evaluate(() => (window as any).__game.car.spec.tuning.gripRear), 0.8, 'tuning survives a reload');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('phase 1: a controller drives, vibrates and can be remapped; a wheel is recognised', async () => {
  const g = await openGame({ path: '?map=pad' });
  try {
    await g.page.evaluate(() => {
      const w = window as any;
      w.rumbles = 0;
      const make = (id: string, mapping: string, axes: number[]) => ({
        id, mapping, axes, connected: true, index: 0,
        buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
        vibrationActuator: { playEffect: () => { w.rumbles++; return Promise.resolve('complete'); } },
      });
      w.fake = make('Xbox Wireless Controller', 'standard', [0, 0, 0, 0]);
      w.makePad = make;
      navigator.getGamepads = () => [w.fake];
    });
    const press = (i: number, v: number) => g.page.evaluate(([i, v]: number[]) => { (window as any).fake.buttons[i!].value = v; }, [i, v]);
    await press(7, 1);
    await g.page.waitForFunction(() => (window as any).__game.car.speed > 9, undefined, { timeout: 30000 });
    const before = await state(g.page);
    await g.page.evaluate(() => { (window as any).fake.axes[0] = -1; });
    await press(0, 1);
    // Stick left turns left, and the slide with the handbrake vibrates.
    await until(g.page, `Math.sin(__game.car.yaw - ${before.yaw}) > 0.1`);
    await until(g.page, 'rumbles > 0');
    await press(7, 0); await press(0, 0);

    await press(9, 1);
    await g.page.waitForFunction(() => (window as any).__game.paused);
    await press(9, 0);
    await g.page.evaluate(() => { (window as any).fake.axes[0] = 0; });
    await g.page.getByRole('button', { name: 'Controls', exact: true }).click();
    await g.page.waitForTimeout(200);
    await g.page.locator('[data-pad="handbrake"]').click();
    await press(1, 1);
    await g.page.waitForFunction(() => document.querySelector('[data-pad="handbrake"]')?.textContent === 'B');
    await press(1, 0);
    await g.page.locator('[data-key="camera"]').click();
    await g.page.keyboard.press('KeyV');
    assert.equal(await g.page.locator('[data-key="camera"]').textContent(), 'V');
    await g.shot('phase1-controls');

    await g.page.evaluate(() => { const w = window as any; w.fake = w.makePad('G29 Driving Force Racing Wheel', '', [0, 0, 1, 0, 0, 1]); });
    await g.page.waitForFunction(() => document.querySelector('.status')?.textContent?.includes('steering wheel'));
    await g.page.keyboard.press('Escape');
    await g.page.evaluate(() => { const w = window as any; w.fake.axes[2] = -1; w.fake.axes[0] = 0.2; });
    await until(g.page, '__game.input.drive.throttle === 1');
    const d = await g.page.evaluate(() => ({ ...(window as any).__game.input.drive }));
    assert.equal(d.throttle, 1);
    assert.equal(d.directSteer, true);
    assert.ok(d.steer > 0.15 && d.steer < 0.25);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
