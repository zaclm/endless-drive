/** The game as a program of its own: one window, full screen, on the fast graphics card. */
const { app, BrowserWindow, dialog, ipcMain, Menu, powerSaveBlocker, protocol, session, shell } = require('electron');
const { readFile } = require('node:fs/promises');
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');

const GAME = app.isPackaged ? path.join(process.resourcesPath, 'game') : path.join(__dirname, '..', 'dist');
const HOME = 'game://endless-drive/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
/** The page may load itself, and sound and station lists from the internet. Nothing else. */
const RULES = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' data: blob: https:; media-src 'self' blob: data: https:; object-src 'none'; base-uri 'none'";

// All of these only work before the program is ready.
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Windows sometimes takes a visible window for a covered one, for example under an overlay, and the picture then stands still.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.disableDomainBlockingFor3DAPIs(); // After a reset of the graphics card the game must be allowed to go on.
protocol.registerSchemesAsPrivileged([{ scheme: 'game', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);

let window = null;
const memory = () => path.join(app.getPath('userData'), 'window.json');
const wasFull = () => { try { return JSON.parse(readFileSync(memory(), 'utf8')).full !== false; } catch { return true; } };

async function serve(request) {
  const wanted = path.normalize(path.join(GAME, decodeURIComponent(new URL(request.url).pathname)));
  const file = wanted === GAME || wanted === GAME + path.sep ? path.join(GAME, 'index.html') : wanted;
  if (!file.startsWith(GAME + path.sep)) return new Response('Not found', { status: 404 });
  try {
    return new Response(await readFile(file), { headers: { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'content-security-policy': RULES } });
  } catch { return new Response('Not found', { status: 404 }); }
}

function open() {
  window = new BrowserWindow({
    title: 'Endless Drive', width: 1280, height: 720, minWidth: 640, minHeight: 360, backgroundColor: '#0d1117',
    fullscreen: wasFull(),
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  const full = (on) => {
    window.webContents.send('fullscreen', on);
    try { writeFileSync(memory(), JSON.stringify({ full: on })); } catch { /* Only a convenience for the next start. */ }
  };
  window.on('enter-full-screen', () => full(true));
  window.on('leave-full-screen', () => full(false));
  window.webContents.on('before-input-event', (event, key) => {
    if (key.type !== 'keyDown' || key.isAutoRepeat || !(key.key === 'F11' || (key.key === 'Enter' && key.alt))) return;
    event.preventDefault();
    window.setFullScreen(!window.isFullScreen());
  });
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  window.webContents.on('render-process-gone', async (_event, { reason }) => {
    if (reason === 'clean-exit') return;
    const { response } = await dialog.showMessageBox(window, { type: 'error', title: 'Endless Drive', message: 'The game stopped unexpectedly.', detail: `Reason: ${reason}`, buttons: ['Start again', 'Quit'], cancelId: 1 });
    if (response === 0) window.reload(); else app.quit();
  });
  window.on('closed', () => { window = null; });
  window.loadURL(HOME);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (window?.isMinimized()) window.restore(); window?.focus(); });
  app.on('window-all-closed', () => app.quit());
  ipcMain.on('quit', () => app.quit());
  ipcMain.on('fullscreen', (_event, on) => { if (window && window.isFullScreen() !== on) window.setFullScreen(on === true); });
  app.whenReady().then(() => {
    // Without a menu the keys for reload, zoom and close window do nothing: the game needs its keys for itself.
    Menu.setApplicationMenu(null);
    protocol.handle('game', serve);
    // Reading the music folder is the only thing the game ever asks for.
    const allowed = new Set(['fileSystem', 'fullscreen', 'pointerLock']);
    session.defaultSession.setPermissionRequestHandler((_page, what, answer) => answer(allowed.has(what)));
    session.defaultSession.setPermissionCheckHandler((_page, what) => allowed.has(what));
    session.defaultSession.on('will-download', (_event, item) => {
      const folder = path.join(app.getPath('pictures'), 'Endless Drive');
      mkdirSync(folder, { recursive: true });
      item.setSavePath(path.join(folder, path.basename(item.getFilename())));
    });
    // Someone who drives with a controller touches neither mouse nor keyboard. The screen must stay on.
    powerSaveBlocker.start('prevent-display-sleep');
    open();
  });
}
