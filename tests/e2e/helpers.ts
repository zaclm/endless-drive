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

function loadPlaywright(): any {
  try { return require('playwright'); } catch { /* fall through to the global folder */ }
  const root = execSync('npm root -g').toString().trim();
  return require(join(root, 'playwright'));
}

export const shots = 'artifacts/screenshots';

export async function openGame(options: { path?: string; args?: string[]; viewport?: { width: number; height: number } } = {}) {
  mkdirSync(shots, { recursive: true });
  const server = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
  const url = server.resolvedUrls!.local[0]! + (options.path ?? '');
  const browser = await loadPlaywright().chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', ...(options.args ?? [])],
  });
  const context = await browser.newContext({ viewport: options.viewport ?? { width: 1280, height: 720 } });
  const page: Page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e: Error) => errors.push(String(e)));
  page.on('console', (m: any) => { if (m.type() === 'error') errors.push(m.text()); });
  const ready = async () => {
    await page.waitForFunction(() => (window as any).__game?.frames > 2, undefined, { timeout: 60000 });
  };
  await page.goto(url);
  await ready();
  return {
    page, context, url, errors, ready,
    shot: (name: string) => page.screenshot({ path: `${shots}/${name}.png` }),
    close: async () => { await browser.close(); await server.close(); },
  };
}
