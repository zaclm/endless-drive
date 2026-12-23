/**
 * Starts the finished game like an app: builds it when the code is newer than the last build,
 * serves it on this computer only, and opens it in a window without browser bars.
 * Uses Edge or Chrome, one of which is on every Windows computer. No extra libraries.
 * Close the black window to stop. Options: --no-open, --port 4173
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const { build, preview } = await import('vite');

const newest = (path) => {
  if (!existsSync(path)) return 0;
  const s = statSync(path);
  return s.isDirectory() ? Math.max(0, ...readdirSync(path).map((f) => newest(join(path, f)))) : s.mtimeMs;
};
if (newest('dist/index.html') < Math.max(...['src', 'public', 'index.html', 'package.json', 'vite.config.ts'].map(newest))) {
  console.log('Building the game. This takes a moment after an update...');
  await build({ logLevel: 'error' });
}
// Settings are kept per address, so always use the same port. Stop instead of moving to another one.
const at = process.argv.indexOf('--port'), port = at > 0 ? Number(process.argv[at + 1]) : 4173;
const url = `http://localhost:${port}/`;
try {
  await preview({ preview: { port, strictPort: true, host: 'localhost' }, logLevel: 'error' });
} catch {
  console.log(`Port ${port} is in use. The game is probably running already: ${url}`);
}
console.log(`Endless Drive is running at ${url}\nKeep this window open while you play.`);

if (!process.argv.includes('--no-open')) {
  const places = process.platform === 'win32'
    ? [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean).flatMap((d) => [join(d, 'Google/Chrome/Application/chrome.exe'), join(d, 'Microsoft/Edge/Application/msedge.exe')])
    : ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'];
  const browser = places.find((p) => existsSync(p));
  // Laptops with two graphics chips give browsers the slow one. This switch asks for the fast one. It only
  // works in a browser that is not running yet, so the game has a browser profile of its own.
  const profile = join(process.env.LOCALAPPDATA ?? homedir(), 'EndlessDrive', 'browser');
  if (browser) spawn(browser, [`--app=${url}`, '--start-maximized', '--force_high_performance_gpu', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check'], { detached: true, stdio: 'ignore' }).unref();
  else console.log(`Open ${url} in Chrome or Edge.`);
}
