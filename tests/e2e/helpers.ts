/**
 * Runs the built game in headless Chrome. Playwright is not a project dependency;
 * it is looked up globally. To run these tests on a new machine:
 *   npm i -g playwright && npx playwright install chromium
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { join } from 'node:path';
import { preview } from 'vite';

const require = createRequire(import.meta.url);
/* eslint-disable @typescript-eslint/no-explicit-any */
export type Page = any;

export function loadPlaywright(): any {
  try { return require('playwright'); } catch { /* fall through to the global folder */ }
  const root = execSync('npm root -g').toString().trim();
  return require(join(root, 'playwright'));
}

export const shots = 'artifacts/screenshots';

export async function openGame(options: { path?: string; args?: string[]; viewport?: { width: number; height: number }; /** Other cars and people. Off unless asked for: tests of the road, car or radio must not depend on who is in the way. */ traffic?: boolean; /** The countryside between cities. Off unless asked for: the tests of phases 0 to 7 are about one endless city. */ country?: boolean; /** Start in the main menu, with automatic resolution and with the preset chosen for this graphics card, like a new player. Off unless asked for: this machine draws in software, far too slowly for that, and the tests want to see the High preset. */ asPlayer?: boolean; before?: (context: any) => Promise<void> } = {}) {
  mkdirSync(shots, { recursive: true });
  const server = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
  const url = server.resolvedUrls!.local[0]! + (options.path ?? '');
  const browser = await loadPlaywright().chromium.launch({
    // Drawn by the processor, so that it works on any machine. With REAL_GPU=1 on Windows the graphics card draws: much faster, and easier on the computer.
    args: [...(process.env.REAL_GPU ? ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--force_high_performance_gpu', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--autoplay-policy=no-user-gesture-required', ...(options.args ?? [])],
  });
  const context = await browser.newContext({ viewport: options.viewport ?? { width: 1280, height: 720 } });
  // No test touches the internet: every outside address answers with a one-minute tone unless a test says otherwise.
  await context.route((u: URL) => u.hostname !== '127.0.0.1', (route: any) => route.fulfill({ status: 200, contentType: 'audio/wav', body: tone(60) }));
  await options.before?.(context);
  // Saved before the game first starts, the way a returning player would have it.
  if (!options.country) await context.addInitScript(() => {
    const key = 'endless-drive.settings.v1', saved = JSON.parse(localStorage.getItem(key) ?? '{}');
    if (saved['country.on'] === undefined) localStorage.setItem(key, JSON.stringify({ ...saved, 'country.on': false }));
  });
  if (!options.asPlayer) await context.addInitScript(() => {
    const key = 'endless-drive.settings.v1', saved = JSON.parse(localStorage.getItem(key) ?? '{}');
    localStorage.setItem(key, JSON.stringify({ 'menu.start': false, 'graphics.auto': false, 'graphics.version': '4', ...saved }));
  });
  const page: Page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e: Error) => errors.push(String(e)));
  page.on('console', (m: any) => { if (m.type() === 'error') errors.push(m.text()); });
  const ready = async () => {
    await page.waitForFunction(() => (window as any).__game?.frames > 2, undefined, { timeout: 60000 });
  };
  await page.goto(url);
  await ready();
  if (!options.traffic) await page.evaluate(() => { const s = (window as any).__game.settings; for (const id of ['traffic.on', 'people.on']) if (s.list().some((d: any) => d.id === id)) s.set(id, false); });
  return {
    page, context, url, errors, ready,
    shot: (name: string) => page.screenshot({ path: `${shots}/${name}.png` }),
    close: async () => { await browser.close(); await server.close(); },
  };
}

/** A quiet test tone as a WAV file. */
export function tone(seconds: number, hz = 330): Buffer {
  const rate = 8000, n = Math.round(seconds * rate), b = Buffer.alloc(44 + n);
  wavHeader(rate, n).copy(b);
  for (let i = 0; i < n; i++) b[44 + i] = 128 + Math.round(20 * Math.sin((2 * Math.PI * hz * i) / rate));
  return b;
}
function wavHeader(rate: number, bytes: number): Buffer {
  const b = Buffer.alloc(44);
  b.write('RIFF', 0); b.writeUInt32LE(36 + bytes, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(bytes, 40);
  return b;
}

/** Part of a live broadcast without an end. The first part carries the header. As many bytes per second as a CD, because Chromium 161 plays a live stream only after a few hundred kilobytes. */
export function liveWav(seconds: number, first = false): Buffer {
  const rate = 176400, sound = Buffer.alloc(rate * seconds, 128); // silence
  return first ? Buffer.concat([wavHeader(rate, 0x7fff0000), sound]) : sound;
}
