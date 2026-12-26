import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { liveWav, openGame, tone, type Page } from './helpers.ts';

const radio = (page: Page) => page.evaluate(() => {
  const r = (window as any).__game.radio;
  return { ...r.display(), id: r.tuner.current, src: r.element.currentSrc, time: r.element.currentTime, volume: r.element.volume, paused: r.element.paused, hiss: r.hiss.gain.value };
});
const until = (page: Page, fn: string, timeout = 30000) => page.waitForFunction(fn, undefined, { timeout, polling: 50 });
const playing = (page: Page, id?: string, timeout?: number) => until(page, `(() => { const r = __game.radio; return r.tuner.status === 'playing' && r.element.currentTime > 0 && r.element.volume > 0.01 ${id ? `&& r.tuner.current === '${id}'` : ''}; })()`, timeout);
/** Turns the dial and waits for the new station. Keys are read once per frame, so right after the press the old one is still playing. */
const turn = async (page: Page, key: 'KeyE' | 'KeyQ') => {
  const { id } = await radio(page);
  await page.keyboard.press(key);
  await until(page, `__game.radio.tuner.current !== '${id}'`);
  await playing(page);
};

test('phase 3: five internet stations from the wheel, a dead one is skipped, favourites and last station are remembered', async () => {
  const g = await openGame({
    path: '?map=pad', // the radio is timed in real seconds, and this machine draws the city at one frame per second
    before: (c) => c.route(/fiprock/, (r: any) => r.abort()),
  });
  try {
    await g.page.keyboard.down('KeyW');
    await playing(g.page, 'swiss-pop');
    const heard = [await radio(g.page)];
    for (const id of ['fip-pop', 'heart-80s', 'rp-rock']) {
      await g.page.keyboard.press('KeyE');
      await until(g.page, '__game.radio.hiss.gain.value > 0.02', 5000); // static while the dial moves
      await playing(g.page, id);
      heard.push(await radio(g.page));
    }
    // FIP Rock is dead: one key press must land on the station after it, with a word about why.
    await g.page.evaluate(() => { const w = window as any; w.notes = []; w.__game.radio.onChange.push(() => w.notes.push(w.__game.radio.display().line)); });
    await g.page.keyboard.press('KeyE');
    await playing(g.page, 'rockantenne-classic');
    heard.push(await radio(g.page));
    assert.ok((await g.page.evaluate(() => (window as any).notes)).includes('FIP Rock is off air'));
    assert.equal(new Set(heard.map((h) => h.src)).size, 5, 'five different streams played');
    assert.equal(new Set(heard.map((h) => h.name)).size, 5);
    await until(g.page, '__game.radio.hiss.gain.value < 0.005', 5000);
    assert.equal(await g.page.locator('.radio b').textContent(), 'Rock Antenne Classics');
    await until(g.page, '__game.car.speed > 5');
    await g.shot('phase3-driving');
    // Going back passes over the dead station too.
    await g.page.keyboard.press('KeyQ');
    await playing(g.page, 'rp-rock');

    // The menu pauses the car, never the music.
    await g.page.keyboard.up('KeyW');
    await g.page.keyboard.press('KeyF');
    await g.page.keyboard.press('Escape');
    const a = await radio(g.page);
    await g.page.waitForTimeout(1500);
    const b = await radio(g.page);
    assert.ok(b.time - a.time > 0.8 && !b.paused, `music moved ${b.time - a.time} s in the menu`);
    await g.page.getByRole('button', { name: 'Radio', exact: true }).click();
    await g.page.getByRole('button', { name: 'Favourite Smooth Chill' }).click();
    await g.shot('phase3-menu');
    await g.page.getByLabel('Radio volume').fill('0.2');
    await until(g.page, `__game.radio.element.volume < ${b.volume / 3}`, 5000);
    await g.page.getByLabel('Station keys use favourites only').check();
    await g.page.keyboard.press('Escape');
    await g.page.keyboard.press('KeyE');
    await playing(g.page, 'smooth-chill');
    await g.page.keyboard.press('KeyE');
    await playing(g.page, 'rp-rock');

    await g.page.keyboard.press('KeyM');
    await until(g.page, `__game.radio.tuner.status === 'off'`, 5000);
    assert.equal((await radio(g.page)).paused, true);
    await g.page.keyboard.press('KeyM');
    await playing(g.page, 'rp-rock');
    await g.page.evaluate(() => (window as any).__game.settings.set('camera.mode', 'cockpit'));
    await g.page.waitForTimeout(700);
    await g.shot('phase3-cockpit');
    await g.page.reload();
    await g.ready();
    await playing(g.page, 'rp-rock');
    assert.equal((await radio(g.page)).favourite, true);
    // The aborted requests are expected in the console; nothing else is.
    assert.deepEqual(g.errors.filter((e) => !/Failed to load resource/.test(e)), []);
  } finally { await g.close(); }
});

test('phase 3: real streams over the network: endless, silent, and dropping out', async () => {
  const hits: Record<string, number> = {};
  const server = createServer((req, res) => {
    const kind = req.url!.slice(1);
    hits[kind] = (hits[kind] ?? 0) + 1;
    if (kind === 'silent') return; // accepts the call and never says a word
    if (kind === 'missing') { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': 'audio/wav' });
    // Not MP3: at that data rate Playwright's Chromium 161 takes too long to start. The game's own engine (Electron 45) does not.
    const second = liveWav(1);
    // Real stations (Icecast) send a burst first so players can start at once, then keep to real time.
    // "slow" does not, which must still work: it is alive, just late.
    res.write(liveWav(kind === 'slow' ? 1 : 4, true));
    let sent = 0;
    const timer = setInterval(() => { if (kind === 'drops' && ++sent > 2) { clearInterval(timer); res.destroy(); } else res.write(second); }, 1000);
    res.on('close', () => clearInterval(timer));
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const own = ['endless', 'slow', 'silent', 'missing', 'drops'].map((k) => ({ id: k, name: k, genre: 'Test', colour: '#ffffff', source: { type: 'stream', urls: [`${at}/${k}`] } }));
  const g = await openGame({
    path: '?map=pad', // the radio is timed in real seconds, and this machine draws the city at one frame per second
    before: (c) => c.addInitScript((s: string) => { if (!localStorage.length) localStorage.setItem('endless-drive.settings.v1', s); },
      JSON.stringify({ 'radio.stations': JSON.stringify(own), 'radio.last': 'endless' })),
  });
  try {
    await playing(g.page, 'endless');
    const a = await radio(g.page);
    await g.page.waitForTimeout(5000);
    const b = await radio(g.page);
    assert.ok(b.time - a.time > 3.5 && b.id === 'endless', `endless stream played ${b.time - a.time} s of 5`);
    await g.page.keyboard.press('KeyE');
    await playing(g.page, 'slow');
    // silent -> missing -> drops, all from one key press.
    await g.page.keyboard.press('KeyE');
    await playing(g.page, 'drops');
    assert.ok(hits.silent! >= 1 && hits.missing! >= 1);
    // It drops out, gets one reconnect, drops again, and the radio moves on by itself.
    await playing(g.page, 'swiss-pop', 60000);
    assert.ok(hits.drops! >= 2, `reconnected ${hits.drops} times`);
  } finally { await g.close(); server.closeAllConnections(); server.close(); }
});

test('phase 3: a station from your own folder joins mid-song, carries on while you are away, and is remembered', async () => {
  const g = await openGame({ path: '?map=pad' });
  try {
    await playing(g.page);
    // A real folder in the browser's private storage stands in for the one Zac picks.
    const wav = [...tone(40)];
    await g.page.evaluate(async (bytes: number[]) => {
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle('Night Drive', { create: true });
      const sub = await dir.getDirectoryHandle('Album', { create: true });
      const put = async (d: FileSystemDirectoryHandle, name: string, data: Uint8Array<ArrayBuffer>) => { const f = await (await d.getFileHandle(name, { create: true })).createWritable(); await f.write(data); await f.close(); };
      const data = new Uint8Array(bytes);
      await put(dir, '01 - Artist One - First Song.wav', data);
      await put(dir, '02 - Artist Two - Second Song.wav', data);
      await put(sub, 'Artist Three - Third Song.wav', data);
      await put(dir, 'cover.jpg', new Uint8Array([1, 2, 3]));
      await put(dir, 'Broken.mp3', new Uint8Array([1, 2, 3, 4]));
      window.showDirectoryPicker = async () => dir;
    }, wav);
    await g.page.keyboard.press('Escape');
    await g.page.getByRole('button', { name: 'Radio', exact: true }).click();
    await g.page.getByRole('button', { name: 'Add a music folder' }).click();
    await until(g.page, `__game.radio.display().name === 'Night Drive'`);
    await playing(g.page);
    const first = await radio(g.page);
    const tracks = await g.page.evaluate(() => (window as any).__game.radio.current.source.tracks.map((t: any) => t.name));
    assert.deepEqual(tracks.sort(), ['Artist One - First Song', 'Artist Three - Third Song', 'Artist Two - Second Song', 'Broken']);
    assert.match(first.line, /^Artist (One|Two|Three) - /);
    // Mid-song, unless the shuffle opened on the broken file, which starts the next song from its beginning.
    const opened = await g.page.evaluate(() => { const r = (window as any).__game.radio; return r.broadcasts.get(r.tuner.current).slot; });
    if (opened === 0) assert.ok(first.time > 5, `joined at ${first.time} s`);
    await g.shot('phase3-my-music');

    // From the driver's seat with keys only: folder, five internet stations, and back.
    await g.page.keyboard.press('Escape');
    const left = await radio(g.page), leftAt = Date.now();
    const visited = new Set<string>();
    for (let i = 0; i < 5; i++) { await turn(g.page, 'KeyE'); visited.add((await radio(g.page)).id); }
    assert.equal(visited.size, 5);
    for (let i = 0; i < 5; i++) await turn(g.page, 'KeyQ');
    const back = await radio(g.page), away = (Date.now() - leftAt) / 1000;
    assert.equal(back.name, 'Night Drive');
    if (back.line === left.line) assert.ok(Math.abs(back.time - left.time - away) < 2, `was away ${away} s, song moved ${back.time - left.time} s`);
    else assert.ok(left.time + away > 38, 'a different song is only right if the first one ended');

    // End of a song: the next one starts by itself.
    const song = (await radio(g.page)).line;
    await g.page.evaluate(() => { const r = (window as any).__game.radio; r.element.currentTime = r.element.duration - 0.5; });
    await until(g.page, `__game.radio.tuner.status === 'playing' && __game.radio.display().line !== ${JSON.stringify(song)} && __game.radio.element.currentTime > 0.2`);
    assert.equal((await radio(g.page)).name, 'Night Drive');

    await g.page.reload();
    await g.ready();
    await until(g.page, `__game.radio.display().name === 'Night Drive' && __game.radio.tuner.status === 'playing'`);
    assert.deepEqual(g.errors.filter((e) => !/Failed to load resource/.test(e)), []);
  } finally { await g.close(); }
});

test('phase 3: searching the directory survives a dead server, adds a station and keeps it', async () => {
  const asked: string[] = [];
  const g = await openGame({
    path: '?map=pad', // the radio is timed in real seconds, and this machine draws the city at one frame per second
    before: async (c) => {
      const json = (r: any, body: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
      await c.route('https://all.api.radio-browser.info/**', (r: any) => json(r, [{ name: 'dead1.api.radio-browser.info' }, { name: 'good1.api.radio-browser.info' }]));
      await c.route('https://dead1.api.radio-browser.info/**', (r: any) => r.abort());
      await c.route('https://good1.api.radio-browser.info/**', (r: any) => {
        asked.push(r.request().url());
        return json(r, [{ stationuuid: 'casa-1', name: 'Casablanca House', url: 'https://radio.test/casa', url_resolved: 'https://radio.test/casa', codec: 'MP3', bitrate: 128, hls: 0, lastcheckok: 1, tags: 'house', countrycode: 'MA' }]);
      });
    },
  });
  try {
    await g.page.keyboard.press('Escape');
    await g.page.getByRole('button', { name: 'Radio', exact: true }).click();
    await g.page.getByLabel('Find more stations').fill('house');
    await g.page.keyboard.press('Enter');
    await g.page.getByText('House · MA · 128 kbps').waitFor();
    await g.page.getByText('House · MA · 128 kbps').scrollIntoViewIfNeeded();
    await g.shot('phase3-search');
    await g.page.getByRole('button', { name: 'Add', exact: true }).click();
    await playing(g.page, 'rb-casa-1');
    assert.ok(asked.some((u) => u.includes('tag=house')) && asked.some((u) => u.includes('name=house')));
    await g.page.reload();
    await g.ready();
    await playing(g.page, 'rb-casa-1');
    assert.equal((await radio(g.page)).name, 'Casablanca House');
  } finally { await g.close(); }
});
