import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CAST } from '../../src/sim/cast/cast.ts';
import { CHATS, WORDS } from '../../src/sim/cast/chats.ts';
import { Memory } from '../../src/sim/cast/memory.ts';
import { findPlaces, nearestOn, onStrip } from '../../src/sim/cast/neighbourhood.ts';
import { PLACES } from '../../src/sim/cast/places.ts';
import { PAUSE, Talk } from '../../src/sim/cast/talk.ts';
import { Town, whereabouts } from '../../src/sim/cast/town.ts';
import { startPoint } from '../../src/sim/world/city.ts';
import { seedFromText } from '../../src/sim/world/noise.ts';
import { RoadMap } from '../../src/sim/world/roads.ts';

const ids = new Set(CAST.map((s) => s.id)), CALM = { rain: 0, dark: false };
const cityOf = (seed: string) => new RoadMap(seedFromText(seed), true);

test('fifty people, each with a whole life', () => {
  assert.equal(CAST.length, 50);
  assert.equal(ids.size, 50);
  for (const s of CAST) {
    assert.ok(s.age >= 18, `${s.id} is grown up`);
    for (const t of [s.past, s.wants, s.hides, s.manner, s.hello, s.honk, s.fast, s.rain, s.night, s.bye]) assert.ok(t.length > 2, s.id);
    assert.ok(s.past.length > 250, `${s.id} has a past`);
    assert.equal(s.tells.length, 4, s.id);
    assert.equal(s.again.length, 3, s.id);
    assert.ok(Object.keys(s.ties).length >= 4, s.id);
    assert.ok(Object.keys(s.about).length >= 3, s.id);
    for (const other of [...Object.keys(s.ties), ...Object.keys(s.about)]) assert.ok(ids.has(other) && other !== s.id, `${s.id} knows ${other}`);
    for (const [hour, place] of s.day) assert.ok(hour >= 0 && hour < 24 && place in PLACES, s.id);
    assert.ok(s.day.some((h) => h[2] === 'in'), `${s.id} goes home`);
    assert.ok(CHATS.some((c) => c.who.includes(s.id)), `${s.id} talks to somebody`);
  }
  assert.equal(new Set(CAST.flatMap((s) => [s.hello, ...s.tells, ...s.again])).size, 50 * 8, 'nobody repeats somebody else');
});

test('talks and words fit together', () => {
  assert.equal(new Set(CHATS.map((c) => c.id)).size, CHATS.length);
  for (const c of CHATS) {
    assert.ok(ids.has(c.who[0]) && ids.has(c.who[1]) && c.who[0] !== c.who[1], c.id);
    assert.ok(new Set(c.lines.map((l) => l[0])).size === 2, `${c.id}: both speak`);
    if (c.after) assert.ok(WORDS.some((w) => w.id === c.after), c.id);
  }
  for (const w of WORDS) {
    assert.ok(ids.has(w.from) && ids.has(w.to), w.id);
    assert.ok(w.needs >= 1 && w.needs <= 4, w.id);
    assert.ok(CHATS.some((c) => c.after === w.id), `something comes of ${w.id}`);
  }
});

test('the pages in design/people say the same as the game', () => {
  const read = (n: string) => readFileSync(new URL(`../../design/people/${n}`, import.meta.url), 'utf8'), all = ['1-cafe', '2-harbour', '3-downtown', '4-homes', '5-nights'].map((n) => read(`${n}.md`)).join('');
  for (const s of CAST) for (const t of [s.name, s.past, s.hides, ...s.tells]) assert.ok(all.includes(t), `run "node scripts/cast.ts" again: ${s.id}`);
  const looks = JSON.parse(readFileSync(new URL('../../art/cast.json', import.meta.url), 'utf8')) as { id: string; figure: unknown; ink: unknown }[];
  assert.deepEqual(looks.map((l) => [l.id, l.figure, l.ink]), CAST.map((s) => [s.id, JSON.parse(JSON.stringify(s.figure)), JSON.parse(JSON.stringify(s.ink))]));
});

test('the hours of a day run round midnight', () => {
  const day = [[6, 'rosa', 'work'], [20, 'moon', 'sit'], [2, 'home', 'in']] as const;
  assert.equal(whereabouts(day, 7)[1], 'rosa');
  assert.equal(whereabouts(day, 23)[1], 'moon');
  assert.equal(whereabouts(day, 1)[1], 'moon');
  assert.equal(whereabouts(day, 3)[1], 'home');
});

test('every city has room for all their places, and always the same ones', () => {
  for (const seed of ['TESTER', 'ABCDEF', 'K7M2PQ', 'ZZZZZZ']) {
    const map = cityOf(seed), a = findPlaces(map), b = findPlaces(cityOf(seed)), start = startPoint(map);
    assert.equal(Object.keys(a).length, Object.keys(PLACES).length);
    for (const p of Object.values(a)) {
      const q = b[p.name];
      assert.deepEqual([q.x, q.z, q.slots], [p.x, p.z, p.slots], `${seed} ${p.name}`);
      assert.ok(p.slots.length >= 4);
      for (const s of p.slots) { const at = onStrip(p.strip, s.s, s.off); assert.ok(s.off > 0.4 && s.off < at.walk, `${seed} ${p.name}: on the pavement`); assert.ok(nearestOn(p.strip, at.x, at.z).far < at.walk + 0.2); }
    }
    assert.ok(Math.hypot(a.rosa.x - start.x, a.rosa.z - start.z) < 400, `${seed}: the café is close`);
    assert.ok(a.rosa.front && a.moon.front, `${seed}: with a sign over the door`);
  }
});

test('a day in town: nobody appears in view, jumps, or stands in somebody else', () => {
  const map = cityOf('TESTER'), memory = new Memory(), places = findPlaces(map), town = new Town(places, memory, map.seed), { rosa } = places;
  const v = { x: rosa.x + 8, z: rosa.z + 3, dx: 1, dz: 0, vx: 0, vz: 0 }, was = new Map<string, { out: boolean; x: number; z: number }>();
  let together = 0, pairs = 0, most = 0;
  for (let n = 0; n < 60 * 60 * 20; n++) {
    town.hour = (7 + n / 60 / 60 * 0.7) % 24;
    town.dark = town.hour > 19;
    v.dx = Math.sin(n / 900); v.dz = Math.cos(n / 900);
    town.step(1 / 60, v);
    for (const a of town.actors) {
      const w = was.get(a.soul.id);
      if (w && w.out !== a.out) assert.ok(!town.seen(a.out ? a.x : w.x, a.out ? a.z : w.z), `${a.soul.id} pops at ${town.hour}`);
      if (w?.out && a.out && Math.hypot(a.x - w.x, a.z - w.z) > 0.3) assert.ok(!town.seen(a.x, a.z) && !town.seen(w.x, w.z), `${a.soul.id} jumps`);
      was.set(a.soul.id, { out: a.out, x: a.x, z: a.z });
    }
    if (n % 60) continue;
    const out = town.actors.filter((a) => a.out);
    most = Math.max(most, out.length);
    for (const a of out) for (const b of out) if (a.k < b.k) { pairs++; if (Math.hypot(a.x - b.x, a.z - b.z) < 0.55) together++; }
  }
  assert.ok(most > 25, `${most} people out`);
  assert.ok(together / pairs < 0.002, `${together} of ${pairs} too close`);
  assert.ok(memory.heard.length > 8, `${memory.heard.length} talks overheard in twenty minutes`);
});

test('they step aside for the car', () => {
  const map = cityOf('ABCDEF'), places = findPlaces(map), town = new Town(places, new Memory(), 1), v = { x: 9999, z: 9999, dx: 1, dz: 0, vx: 0, vz: 0 };
  town.hour = 12; town.chatty = false;
  town.step(1 / 60, v);
  const a = town.actors.find((x) => x.out && x.slot && x.doing !== 'stroll')!, from = { x: a.x - 20, z: a.z };
  for (let n = 0; n < 60 * 5; n++) {
    Object.assign(v, { x: from.x + (n / 60) * 8, z: from.z, vx: 8 });
    town.step(1 / 60, v);
    const on = a.x - v.x, side = a.z - v.z;
    assert.ok(Math.abs(on) > 2.3 || Math.abs(side) > 0.95, 'never under the car');
  }
});

test('a talk: strangers, then a story in pieces, then words to carry', () => {
  const memory = new Memory(), rosa = CAST.find((s) => s.id === 'rosa')!, marco = CAST.find((s) => s.id === 'marco')!, word = WORDS.find((w) => w.id === 'door')!;
  let saved = '';
  memory.onChange = () => { saved = memory.save(); };
  const visit = (who = rosa) => { memory.minutes += PAUSE + 1; return new Talk(who, memory, CALM); };
  let t = visit();
  assert.equal(t.text, rosa.hello);
  assert.ok(!visit(marco).replies.some((r) => r.kind === 'word'), 'nothing to pass on yet');
  for (let k = 0; k < 4; k++) {
    if (k) { t = visit(); assert.ok(rosa.again.includes(t.text)); }
    const tell = t.replies.findIndex((r) => r.kind === 'tell');
    t.choose(tell);
    assert.equal(t.text, rosa.tells[k]);
    assert.ok(!t.replies.some((r) => r.kind === 'tell'), 'one piece at a time');
  }
  assert.ok(!visit().replies.some((r) => r.kind === 'tell'), 'all told');
  // Saved and read again, nothing is forgotten.
  const later = new Memory(saved);
  assert.equal(later.met.rosa!.told, 4);
  const m = new Talk(marco, later, CALM), at = m.replies.findIndex((r) => r.kind === 'word');
  assert.equal(m.replies[at]!.label, word.say);
  m.choose(at);
  assert.equal(m.text, word.answer);
  assert.equal(new Talk(rosa, later, CALM).text, word.back);
  assert.notEqual(new Talk(rosa, later, CALM).text, word.back, 'said once');
  const end = new Talk(rosa, later, CALM);
  end.choose(end.replies.length - 1);
  assert.ok(end.over);
  assert.equal(end.text, rosa.bye);
  assert.deepEqual(new Memory('{broken').met, {}, 'a broken note is no trouble');
});

test('what the player sets going comes to pass', () => {
  const map = cityOf('TESTER'), memory = new Memory(), places = findPlaces(map), town = new Town(places, memory, 7), { rosa } = places;
  memory.words.door = 1;
  memory.heard = CHATS.filter((c) => !c.after).map((c) => c.id);
  town.hour = 12;
  const v = { x: rosa.x + 8, z: rosa.z + 3, dx: 1, dz: 0, vx: 0, vz: 0 };
  for (let n = 0; n < 60 * 60 * 4 && memory.heard.at(-1) !== 'after-door'; n++) { v.dx = Math.sin(n / 900); v.dz = Math.cos(n / 900); town.step(1 / 60, v); }
  assert.ok(memory.heard.includes('after-door'), 'Marco comes to see his mother');
});
