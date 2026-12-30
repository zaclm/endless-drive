import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gesture, PERSON_STUFF, posture } from '../../src/game/personModel.ts';

interface Part { name: string; points: number; indices: number; index: number; wide: boolean; attrs: { name: string; at: number; size: number }[] }
const open = (path: string) => {
  const file = readFileSync(path), length = file.readUInt32LE(0);
  return { file, at: 4 + length, parts: JSON.parse(file.subarray(4, 4 + length).toString('utf8')) as Part[] };
};
const cast = open('public/people/cast.bin'), crowd = open('public/people/people.bin');
const names = (b: typeof cast) => [...new Set(b.parts.map((p) => p.name.slice(0, -1)))];
/** The points of one material of a head, as metres. */
function points(b: typeof cast, name: string, stuff: (typeof PERSON_STUFF)[number]): [number, number, number][] {
  const p = b.parts.find((q) => q.name === name)!, place = b.at + p.attrs.find((a) => a.name === 'position')!.at, paint = b.at + p.attrs.find((a) => a.name === 'aPaint')!.at, out: [number, number, number][] = [];
  for (let k = 0; k < p.points; k++) if (b.file[paint + k * 4 + 1] === PERSON_STUFF.indexOf(stuff)) out.push([0, 4, 8].map((o) => b.file.readFloatLE(place + k * 12 + o)) as [number, number, number]);
  return out;
}

test('fifty neighbours and twelve passers-by, each in three versions, each simpler than the one before', () => {
  assert.equal(names(cast).length, 50);
  assert.equal(names(crowd).length, 12);
  for (const b of [cast, crowd]) for (const n of names(b)) {
    const count = [0, 1, 2].map((k) => b.parts.find((p) => p.name === `${n}${k}`)!.indices / 3);
    assert.ok(count[0]! < 36000 && count[1]! < count[0]! / 4 && count[2]! <= count[1]!, `${n}: ${count.join(', ')} triangles`);
  }
});

test('eyes and mouths are where the rule that moves them expects them', () => {
  for (const b of [cast, crowd]) for (const n of names(b)) {
    const eyes = points(b, `${n}0`, 'iris'), teeth = points(b, `${n}0`, 'tooth'), lips = points(b, `${n}0`, 'lip');
    assert.ok(eyes.length > 100 && teeth.length > 20 && points(b, `${n}0`, 'lash').length > 40, `${n} has eyes, teeth and lashes`);
    for (const [x, y, z] of eyes) assert.ok(Math.abs(Math.hypot(Math.abs(x) - 0.0315, y - 1.654, z - 0.0722) - 0.0122) < 0.0004, `${n}: an eyeball is out of place`);
    const middle = lips.filter((p) => Math.abs(p[0]) < 0.004).map((p) => p[1]);
    assert.ok(Math.min(...middle) < 1.5845 && Math.max(...middle) > 1.5855, `${n}: lips lie on both sides of the line between them`);
    // The two lips do not share points on that line, or the mouth could not open.
    const line = lips.filter(([x, y]) => Math.abs(y - (1.5865 + 2.4 * x * x - 0.0011 * Math.exp(-x * x / 0.00004225))) < 0.0004 && Math.abs(x) < 0.02);
    assert.ok(line.some(([x, y]) => y > 1.5865 + 2.4 * x * x - 0.0011 * Math.exp(-x * x / 0.00004225)) && line.length >= 6, `${n}: the mouth has a seam`);
  }
});

test('what a neighbour does fits into two numbers', () => {
  // The same steps the graphics card takes to read them (personModel.ts).
  for (const sit of [0, 0.5, 1]) for (const mouth of [0, 0.4, 1]) {
    const z = Math.fround(posture(sit, mouth));
    assert.ok(Math.abs((z % 2) - sit) < 0.002 && Math.abs(Math.floor(z * 0.5 - 1) / 15 - mouth) < 0.04 && z > 1.5);
  }
  for (const head of [-1.1, 0, 0.7]) for (const hand of [0, 0.5, 1]) for (const smile of [0, 0.5, 1]) {
    const w = Math.fround(gesture(head, hand, smile));
    assert.ok(Math.abs(((Math.floor(w) % 64) - 32) / 26 - head) < 0.03 && Math.abs((w % 1) - Math.min(hand, 0.99)) < 0.001 && Math.abs(Math.floor(w / 64) / 7 - smile) < 0.08);
  }
});
