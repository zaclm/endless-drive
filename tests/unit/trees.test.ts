import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const file = readFileSync('public/trees/trees.bin'), length = file.readUInt32LE(0);
const parts = JSON.parse(file.subarray(4, 4 + length).toString('utf8')) as { name: string; points: number; indices: number; at: number }[];
const part = (name: string) => { const p = parts.find((q) => q.name === name); assert.ok(p, `${name} is missing`); return p; };
/** Highest, lowest and widest point of a shape. */
function size(name: string): { top: number; low: number; wide: number } {
  const p = part(name), at = 4 + length + p.at, out = { top: -Infinity, low: Infinity, wide: 0 };
  for (let k = 0; k < p.points; k++) {
    const x = file.readFloatLE(at + k * 12), y = file.readFloatLE(at + k * 12 + 4), z = file.readFloatLE(at + k * 12 + 8);
    out.top = Math.max(out.top, y); out.low = Math.min(out.low, y); out.wide = Math.max(out.wide, Math.hypot(x, z));
  }
  return out;
}

test('every tree has all its versions, each simpler than the one before', () => {
  for (const t of ['tree', 'plane', 'locust', 'poplar', 'conifer', 'palm']) {
    const near = part(`${t}0w`).indices + part(`${t}0l`).indices, versions = [near, part(`${t}1`).indices, part(`${t}2`).indices, part(`${t}3`).indices];
    versions.slice(1).forEach((n, k) => assert.ok(n < versions[k]!, `${t}: version ${k + 1} has ${n / 3} triangles, the one before ${versions[k]! / 3}`));
    assert.ok(near / 3 < 8000 && versions[3]! / 3 <= 6, t);
  }
  for (const p of ['bush0w', 'bush0l', 'bush2', 'hedge0l', 'bed0l', 'bed20l', 'tuft0l', 'paddles0l', 'climber0l', 'climber20l']) part(p);
});

test('a tree keeps its size while its versions change, and stands in the ground', () => {
  for (const t of ['tree', 'plane', 'locust', 'poplar', 'conifer', 'palm']) {
    const leaves = size(`${t}0l`);
    for (const v of ['1', '2', '3']) {
      const s = size(`${t}${v}`);
      assert.ok(Math.abs(s.top - leaves.top) < 0.9 && Math.abs(s.wide - leaves.wide) < 1.1, `${t}${v}: ${s.top.toFixed(1)} high and ${s.wide.toFixed(1)} wide, near ${leaves.top.toFixed(1)} and ${leaves.wide.toFixed(1)}`);
    }
    assert.ok(size(`${t}0w`).low <= 0 && leaves.low > (t === 'conifer' || t === 'poplar' ? 0.1 : 1.2), `${t}: roots in the ground, leaves above it (${leaves.low.toFixed(1)})`);
  }
});
