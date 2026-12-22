import assert from 'node:assert/strict';
import test from 'node:test';
import { clickUrl, parseSearch, parseServers, searchUrl } from '../../src/sim/radio/directory.ts';
import { goOnAir, listen, nextTrack, trackAt } from '../../src/sim/radio/onAir.ts';
import { AUDIO_FILE, parseStations, STARTER_STATIONS, trackName } from '../../src/sim/radio/stations.ts';
import { DEAD_FOR, failed, newTuner, pick, STEADY, started, turnDial } from '../../src/sim/radio/tuner.ts';

const order = ['a', 'b', 'c', 'd'];

test('starter list: pop, rock and house come first, every station is secure and unique', () => {
  const genres = STARTER_STATIONS.map((s) => s.genre);
  for (const g of ['Pop', 'Rock', 'House', 'Chill', 'Hip-hop', 'Jazz']) assert.ok(genres.filter((x) => x === g).length >= 2, g);
  assert.deepEqual([...new Set(genres)].slice(0, 3), ['Pop', 'Rock', 'House']);
  assert.equal(new Set(STARTER_STATIONS.map((s) => s.id)).size, STARTER_STATIONS.length);
  for (const s of STARTER_STATIONS) assert.ok(s.source.type === 'stream' && s.source.urls.length >= 2 && s.source.urls.every((u) => u.startsWith('https://')), s.name);
});

test('next and previous go round the whole list both ways', () => {
  const t = newTuner();
  pick(t, 'a');
  const visit = (d: 1 | -1) => { turnDial(t, order, d, 0); started(t, 0); return t.current; };
  assert.deepEqual([1, 1, 1, 1].map(() => visit(1)), ['b', 'c', 'd', 'a']);
  assert.deepEqual([1, 1].map(() => visit(-1)), ['d', 'c']);
});

test('a dead stream tries its other addresses, then skips to the next station in the same direction', () => {
  const t = newTuner();
  pick(t, 'c');
  started(t, 0);
  turnDial(t, order, -1, 0);
  assert.equal(t.current, 'b');
  assert.equal(failed(t, order, 2, 0), 'retry');
  assert.deepEqual([t.current, t.address], ['b', 1]);
  assert.equal(failed(t, order, 2, 0), 'skip');
  assert.deepEqual([t.current, t.address, t.status], ['a', 0, 'tuning']);
  started(t, 0);
  turnDial(t, order, 1, 1000);
  assert.equal(t.current, 'c', 'the dead station is passed over for a while');
  turnDial(t, order, -1, DEAD_FOR + 1);
  assert.equal(t.current, 'b', 'and tried again later');
});

test('a station that drops out mid-song is reconnected once before skipping', () => {
  const t = newTuner();
  pick(t, 'a');
  started(t, 0);
  assert.equal(failed(t, order, 1, 0), 'retry');
  assert.equal(t.current, 'a');
  assert.equal(failed(t, order, 1, 0), 'skip');
  assert.equal(t.current, 'b');
});

test('a station that keeps cutting out is skipped, but an old dropout is forgiven', () => {
  const t = newTuner();
  pick(t, 'a');
  started(t, 0);
  assert.equal(failed(t, order, 1, 4000), 'retry');
  started(t, 5000);
  assert.equal(failed(t, order, 1, 9000), 'skip', 'plays four seconds, dies, plays, dies: move on');
  pick(t, 'c');
  started(t, 0);
  assert.equal(failed(t, order, 1, 1000), 'retry');
  started(t, 2000);
  assert.equal(failed(t, order, 1, 2000 + STEADY + 1), 'retry', 'played well for a minute since');
});

test('when everything is dead the radio says so instead of looping forever', () => {
  const t = newTuner();
  pick(t, 'a');
  let steps = 0;
  while (failed(t, order, 2, 0) !== 'nosignal') assert.ok(++steps < 20);
  assert.equal(t.status, 'nosignal');
  assert.deepEqual(t.skipped.sort(), order);
  pick(t, 'b');
  assert.equal(t.status, 'tuning', 'the player can still try one by hand');
});

test('My Music: tuning in lands mid-song, and the station keeps going while you are away', () => {
  const tracks = [180, 240, 200, 300, 150].map((duration, i) => ({ name: `t${i}`, duration }));
  for (let seed = 0; seed < 200; seed++) {
    const b = goOnAir(seed, tracks, 1_000_000);
    const a = listen(b, tracks, 1_000_000), length = tracks[a.track]!.duration;
    assert.ok(a.offset > length * 0.15 && a.offset < length * 0.75, 'starts in the middle');
    const later = listen({ ...b }, tracks, 1_010_000);
    assert.ok(later.track === a.track && Math.abs(later.offset - a.offset - 10) < 1e-6, 'ten seconds later it is ten seconds further');
    const hour = listen({ ...b }, tracks, 1_000_000 + 3_600_000);
    assert.ok(hour.offset >= 0 && hour.offset < tracks[hour.track]!.duration);
  }
});

test('My Music: every song plays once per round, never twice in a row, and rounds differ', () => {
  for (const count of [2, 3, 7, 50]) {
    const slots = Array.from({ length: count * 6 }, (_, s) => trackAt(9, count, s));
    for (let r = 0; r < 6; r++) assert.equal(new Set(slots.slice(r * count, (r + 1) * count)).size, count);
    for (let i = 1; i < slots.length; i++) assert.notEqual(slots[i], slots[i - 1]);
  }
  assert.notDeepEqual(Array.from({ length: 50 }, (_, s) => trackAt(9, 50, s)), Array.from({ length: 50 }, (_, s) => trackAt(9, 50, 50 + s)));
  assert.equal(trackAt(1, 1, 5), 0);
  const b = goOnAir(1, [{ name: 'x', duration: 0 }], 0);
  nextTrack(b, 5000);
  assert.equal(listen(b, [{ name: 'x', duration: 0 }], 6000).offset, 1);
});

test('directory search asks for working secure stations and drops what a browser cannot play', () => {
  const url = new URL(searchUrl('de1.api.radio-browser.info', ' deep house ', 'tag'));
  assert.equal(url.pathname, '/json/stations/search');
  assert.deepEqual(Object.fromEntries(url.searchParams), { tag: 'deep house', hidebroken: 'true', is_https: 'true', order: 'clickcount', reverse: 'true', limit: '40' });
  assert.equal(clickUrl('x', 'a/b'), 'https://x/json/url/a%2Fb');
  assert.deepEqual(parseServers([{ name: 'de1.api.radio-browser.info' }, { name: 'de1.api.radio-browser.info' }, { name: 'evil.example' }, null]), ['de1.api.radio-browser.info']);
  const base = { stationuuid: 'u1', name: ' Rock  FM ', url: 'https://x/rock.pls', url_resolved: 'https://x/rock', codec: 'MP3', bitrate: 128, hls: 0, lastcheckok: 1, tags: 'rock,classic', countrycode: 'MA' };
  const list = parseSearch([base, { ...base, stationuuid: 'u2' }, { ...base, stationuuid: 'u3', url: 'http://y', url_resolved: 'http://y' }, { ...base, stationuuid: 'u4', url_resolved: 'https://z', hls: 1 }, null, 5]);
  assert.equal(list.length, 1);
  assert.deepEqual([list[0]!.station.name, list[0]!.station.genre, list[0]!.detail], ['Rock FM', 'Rock', 'Rock · MA · 128 kbps']);
  assert.deepEqual(parseSearch('nope'), []);
});

test('saved stations survive a round trip and damaged ones are dropped', () => {
  const s = parseSearch([{ stationuuid: 'u', name: 'N', url: 'https://x/s' }])[0]!.station;
  assert.deepEqual(parseStations(JSON.stringify([s, { id: 1 }, null, { ...s, source: { type: 'stream', urls: ['javascript:x'] } }])), [s]);
  assert.deepEqual(parseStations('{'), []);
});

test('file names become song names', () => {
  assert.equal(trackName('Album/03 - Daft Punk - One More Time.mp3'), 'Daft Punk - One More Time');
  assert.equal(trackName('my_song.FLAC'), 'my song');
  assert.ok(AUDIO_FILE.test('a.M4A') && !AUDIO_FILE.test('cover.jpg'));
});
