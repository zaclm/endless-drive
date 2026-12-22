import assert from 'node:assert/strict';
import test from 'node:test';
import { hash01, seedFromText } from '../../src/sim/world/noise.ts';
import { buildRoadMesh, MAX_INDEX, MAX_VERTS, MeshBuffer } from '../../src/sim/world/roadMesh.ts';
import { CHUNK, RoadMap, ROADS, type Axis, type Segment } from '../../src/sim/world/roads.ts';

const SEEDS = ['zac', 'K7QF2M', 'a', 'night drive', '0', 'ENDLESS'].map(seedFromText);
/** Chunks near the start and very far away, where rounding errors would show. */
const PLACES: [number, number][] = [[0, 0], [-40, 25], [5000, -3000], [-100000, 70000]];

test('the same seed gives the same roads, whatever order chunks are made in', () => {
  const a = new RoadMap(seedFromText('zac')), b = new RoadMap(seedFromText(' ZAC '));
  const list: [number, number][] = [];
  for (let x = -6; x < 6; x++) for (let z = -6; z < 6; z++) list.push([x, z]);
  const first = new Map(list.map(([x, z]) => [`${x},${z}`, JSON.stringify(a.chunk(x, z))]));
  for (const [x, z] of list.reverse()) assert.equal(JSON.stringify(b.chunk(x, z)), first.get(`${x},${z}`));
});

test('different seeds give different cities', () => {
  const one = JSON.stringify(new RoadMap(seedFromText('one')).chunk(0, 0)), two = JSON.stringify(new RoadMap(seedFromText('two')).chunk(0, 0));
  assert.notEqual(one, two);
});

test('every road that reaches a chunk border carries on in the next chunk at the same spot, width and direction', () => {
  let checked = 0;
  for (const seed of SEEDS) {
    const map = new RoadMap(seed);
    for (const [px, pz] of PLACES) for (let x = px; x < px + 12; x++) for (let z = pz; z < pz + 12; z++) {
      const here = map.chunk(x, z);
      for (const [axis, there] of [[1, map.chunk(x + 1, z)], [0, map.chunk(x, z + 1)]] as const) {
        const border = ((axis === 1 ? x : z) + 1) * CHUNK;
        const out = here.segments.filter((s) => s.axis === axis && s.toJunction === 0);
        const into = there.segments.filter((s) => s.axis === axis && s.fromJunction === 0);
        const key = (s: Segment) => `${s.line}/${s.roadClass}`;
        assert.deepEqual(out.map(key).sort(), into.map(key).sort(), `chunk ${x},${z} axis ${axis}`);
        for (const s of out) { assert.equal(s.to, border); checked++; }
        for (const s of into) assert.equal(s.from, border);
      }
    }
  }
  assert.ok(checked > 5000, `${checked} crossings`);
});

test('no dead ends anywhere: every junction has at least two ways out, and every segment ends at a junction or a border', () => {
  const sizes = [0, 0, 0, 0, 0];
  for (const seed of SEEDS) {
    const map = new RoadMap(seed);
    for (const [px, pz] of PLACES) for (let i = px * 2; i < px * 2 + 60; i++) for (let j = pz; j < pz + 40; j++) {
      const arms = map.arms(i, j);
      assert.ok(arms.length >= 2, `dead end at ${i},${j}`);
      sizes[arms.length]!++;
    }
    for (let x = -10; x < 10; x++) for (let z = -10; z < 10; z++) for (const s of map.chunk(x, z).segments) {
      const lo = (s.axis === 0 ? z : x) * CHUNK;
      assert.ok(s.to - s.from > 5, 'segment too short');
      if (!s.fromJunction) assert.equal(s.from, lo);
      if (!s.toJunction) assert.equal(s.to, lo + CHUNK);
    }
  }
  assert.ok(sizes[3]! > 0.2 * sizes[4]!, `plenty of T junctions: ${sizes}`);
});

test('the whole network is connected: any street can be reached from any other', () => {
  for (const seed of SEEDS) {
    const map = new RoadMap(seed), W = 60, H = 40;
    // Explore in a slightly larger area than is checked, because a way round may leave the area.
    const seen = new Set<string>(['0,0']), queue: [number, number][] = [[0, 0]];
    while (queue.length) {
      const [i, j] = queue.pop()!;
      for (const d of map.arms(i, j)) {
        const [a, b] = d === 0 ? [i + 1, j] : d === 1 ? [i, j + 1] : d === 2 ? [i - 1, j] : [i, j - 1];
        if (a < -6 || b < -6 || a > W + 6 || b > H + 6 || seen.has(`${a},${b}`)) continue;
        seen.add(`${a},${b}`);
        queue.push([a, b]);
      }
    }
    for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) assert.ok(seen.has(`${i},${j}`), `${i},${j} cut off`);
  }
});

test('highways, avenues and streets all exist, and highways only meet big roads', () => {
  for (const seed of SEEDS) {
    const map = new RoadMap(seed);
    for (const axis of [0, 1] as Axis[]) {
      const count = { street: 0, avenue: 0, highway: 0 };
      for (let n = -300; n < 300; n++) {
        const c = map.lineClass(axis, n);
        count[c]++;
        if (c !== 'highway') continue;
        for (let m = -40; m < 40; m++) if (map.lineClass(axis === 0 ? 1 : 0, m) === 'street') assert.ok(!map.edge(axis === 0 ? 1 : 0, m, n) && !map.edge(axis === 0 ? 1 : 0, m, n - 1));
      }
      assert.ok(count.highway > 20 && count.avenue > count.highway && count.street > count.avenue, JSON.stringify(count));
    }
  }
});

test('curves stay gentle, crossings stay square enough, and neighbouring roads never touch', () => {
  let tightest = Infinity, sharpest = 1, closest = Infinity;
  for (const seed of SEEDS) {
    const map = new RoadMap(seed);
    for (let n = 0; n < 40; n++) for (let s = 0; s < 8000; s += 40) for (const axis of [0, 1] as Axis[]) {
      const a = map.point(axis, n, s), b = map.point(axis, n, s + 20), side = map.point(axis, n + 1, s);
      const turn = Math.acos(Math.min(1, a.dx * b.dx + a.dz * b.dz));
      tightest = Math.min(tightest, (20 * a.stretch) / Math.max(turn, 1e-6));
      closest = Math.min(closest, Math.abs((side.x - a.x) * a.dz - (side.z - a.z) * a.dx) - ROADS[map.lineClass(axis, n)].half - ROADS[map.lineClass(axis, n + 1)].half);
      const plan = map.unwarp(a.x, a.z);
      assert.ok(Math.abs((axis === 0 ? plan.v : plan.u) - s) < 0.01, 'unwarp finds the way back');
      const across = axis === 0 ? map.warp(plan.u + 1, plan.v) : map.warp(plan.u, plan.v + 1);
      const len = Math.hypot(across.x - a.x, across.z - a.z);
      sharpest = Math.min(sharpest, Math.abs((across.x - a.x) * a.dz - (across.z - a.z) * a.dx) / len);
    }
  }
  assert.ok(tightest > 250, `tightest curve radius ${tightest.toFixed(0)} m`);
  assert.ok(sharpest > 0.75, `sharpest crossing sin ${sharpest.toFixed(2)}`);
  assert.ok(closest > 30, `roads as close as ${closest.toFixed(0)} m`);
});

test('road surface has no holes: random points on every road are covered by drawn triangles facing up', () => {
  const buf = new MeshBuffer();
  let maxV = 0, maxI = 0;
  for (const seed of SEEDS) {
    const map = new RoadMap(seed);
    for (const [px, pz] of PLACES) for (let k = 0; k < 14; k++) {
      const cx = px + (k % 4), cz = pz + Math.floor(k / 4);
      // This chunk and its neighbours, because a point near a border may belong to either.
      const tris: number[][] = [];
      for (const [x, z] of [[cx, cz], [cx + 1, cz], [cx - 1, cz], [cx, cz + 1], [cx, cz - 1]] as const) {
        const chunk = map.chunk(x, z);
        buildRoadMesh(map, chunk, buf);
        maxV = Math.max(maxV, buf.verts); maxI = Math.max(maxI, buf.indices);
        for (let t = 0; t < buf.indices; t += 3) {
          const v = [0, 1, 2].flatMap((q) => { const n = buf.index[t + q]!; return [buf.pos[n * 3]! + chunk.origin.x, buf.pos[n * 3 + 2]! + chunk.origin.z]; });
          const up = (v[3]! - v[1]!) * (v[4]! - v[0]!) - (v[2]! - v[0]!) * (v[5]! - v[1]!);
          assert.ok(up > -1e-3, 'triangle faces down');
          tris.push(v);
        }
      }
      const covered = (x: number, z: number) => tris.some((v) => {
        const e = (a: number, b: number) => (v[b]! - v[a]!) * (z - v[a + 1]!) - (v[b + 1]! - v[a + 1]!) * (x - v[a]!);
        const [p, q, r] = [e(0, 2), e(2, 4), e(4, 0)];
        const tol = 0.05; // chunk positions are 32-bit, so allow hairline rounding
        return (p <= tol && q <= tol && r <= tol) || (p >= -tol && q >= -tol && r >= -tol);
      });
      for (const axis of [0, 1] as Axis[]) for (const line of axis === 0 ? [cx * 2, cx * 2 + 1] : [cz]) {
        const lo = (axis === 0 ? cz : cx) * CHUNK, half = ROADS[map.lineClass(axis, line)].half;
        for (let q = 0; q <= 40; q++) {
          const s = lo + (q / 40) * CHUNK;
          const cross = map.lineNear(axis === 0 ? 1 : 0, s);
          const c = map.lineAt(axis === 0 ? 1 : 0, cross);
          if (!map.edge(axis, line, s >= c ? cross : cross - 1)) continue;
          const p = map.point(axis, line, s), off = (hash01(seed, q, line) * 2 - 1) * (half - 0.1);
          const near = map.arms(axis === 0 ? line : cross, axis === 0 ? cross : line).length === 2 && Math.abs(s - c) < 40;
          if (near) continue; // a bend cuts the corner on purpose; its mesh is checked by the arm ends
          assert.ok(covered(p.x - p.dz * off, p.z + p.dx * off), `hole on axis ${axis} line ${line} at s ${s} offset ${off.toFixed(1)}`);
        }
      }
    }
  }
  assert.ok(maxV < MAX_VERTS * 0.9 && maxI < MAX_INDEX * 0.9, `largest chunk uses ${maxV} vertices, ${maxI} indices`);
});
