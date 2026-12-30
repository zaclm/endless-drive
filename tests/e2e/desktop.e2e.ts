/**
 * The game as a program. Needs the packages in desktop/ (npm --prefix desktop install) and a screen;
 * on a computer without one: xvfb-run -a node --test tests/e2e/desktop.e2e.ts
 */
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { loadPlaywright } from './helpers.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
const require = createRequire(import.meta.url), here = resolve('desktop');
const missing = !existsSync(join(here, 'node_modules/electron')) ? 'desktop packages are not installed' : process.platform === 'linux' && !process.env.DISPLAY ? 'no screen' : false;

test('program: starts full screen, plays, keeps settings, saves photos and quits', { skip: missing, timeout: 170000 }, async () => {
  const { _electron } = loadPlaywright(), home = mkdtempSync(join(tmpdir(), 'endless-drive-')), errors: string[] = [];
  const launch = async () => {
    const app = await _electron.launch({
      executablePath: require(join(here, 'node_modules/electron')) as string, cwd: here,
      args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', // No test touches the internet: this address answers nobody, so the radio finds no station.
        '--proxy-server=127.0.0.1:9', `--user-data-dir=${join(home, 'data')}`, here],
      env: { ...process.env, XDG_PICTURES_DIR: home, HOME: home },
    });
    const page = await app.firstWindow();
    page.on('pageerror', (e: Error) => errors.push(String(e)));
    page.on('console', (m: any) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); });
    page.on('response', (q: any) => { if (q.url().startsWith('game:') && q.status() >= 400 && !q.url().includes('package.json')) errors.push(`${q.status()} ${q.url()}`); });
    await page.waitForFunction(() => (window as any).__game?.frames > 1, undefined, { timeout: 60000 });
    return { app, page };
  };
  const call = (page: any, id: string) => page.evaluate((id: string) => (window as any).__game.settings.get(id), id);
  try {
    const first = await launch();
    // Windows knows only one pictures folder, the player's own. The test keeps out of it.
    await first.app.evaluate(({ app }: any, home: string) => app.setPath('pictures', home), home);
    const state = await first.app.evaluate(({ app, BrowserWindow }: any) => ({ full: BrowserWindow.getAllWindows()[0].isFullScreen(), windows: BrowserWindow.getAllWindows().length, fast: app.commandLine.hasSwitch('force_high_performance_gpu') }));
    assert.deepEqual(state, { full: true, windows: 1, fast: true });
    assert.deepEqual(await first.page.evaluate(() => [location.origin, isSecureContext, typeof (window as any).require, typeof (window as any).showDirectoryPicker]), ['game://endless-drive', true, 'undefined', 'function']);
    // Nothing outside the game's own folder can be read, and the page cannot be sent elsewhere.
    assert.deepEqual(await first.page.evaluate(async () => [(await fetch('/index.html')).status, (await fetch('/..%2f..%2fpackage.json')).status, (await fetch('/%2e%2e/%2e%2e/package.json')).status]), [200, 404, 404]);
    // The switch and the window follow each other.
    await first.page.evaluate(() => (window as any).__game.settings.set('screen.full', false));
    const isFull = () => first.app.evaluate(({ BrowserWindow }: any) => BrowserWindow.getAllWindows()[0].isFullScreen());
    for (let k = 0; k < 40 && await isFull(); k++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(await isFull(), false);
    await first.page.evaluate(() => { const G = (window as any).__game; G.settings.set('graphics.preset', 'low'); G.settings.set('car.model', 'taxi'); });
    const names = await first.page.evaluate(() => [...document.querySelectorAll('.title nav button')].filter((b) => !(b as HTMLElement).hidden).map((b) => b.textContent));
    assert.ok(names.includes('Quit') && names.includes('Drive'), names.join());
    // Drive a little, then take a photo.
    const speed = await first.page.evaluate(() => { const G = (window as any).__game; (document.querySelector('.title .primary') as HTMLElement).click(); G.autopilot = () => ({ throttle: 1 }); G.advance(3); return G.car.speed; });
    assert.ok(speed > 5, `speed ${speed}`);
    await first.page.evaluate(async () => { const G = (window as any).__game; G.settings.set('photo.large', false); G.photo.toggle(true); await G.photo.save(); });
    const pictures = await first.app.evaluate(({ app }: any) => app.getPath('pictures')), folder = join(pictures, 'Endless Drive');
    for (let k = 0; k < 50 && !(existsSync(folder) && readdirSync(folder).some((f) => f.endsWith('.png'))); k++) await new Promise((r) => setTimeout(r, 100));
    const photo = readdirSync(folder).find((f) => f.endsWith('.png'));
    assert.ok(photo && readFileSync(join(folder, photo)).subarray(1, 4).toString() === 'PNG', 'a photo in the pictures folder');
    const gone = new Promise((done) => first.app.process().once('exit', done));
    await first.page.evaluate(() => { [...document.querySelectorAll('button')].find((b) => b.textContent === 'Quit game')!.click(); }).catch(() => {});
    await gone;

    const second = await launch();
    assert.deepEqual([await call(second.page, 'car.model'), await call(second.page, 'graphics.preset'), await call(second.page, 'screen.full')], ['taxi', 'low', false], 'choices are still there after a restart');
    await second.app.close();
    assert.deepEqual(errors, []);
  } finally { rmSync(home, { recursive: true, force: true }); }
});
