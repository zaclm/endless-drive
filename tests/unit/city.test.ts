import assert from 'node:assert/strict';
import test from 'node:test';
import { blockAt, type Block } from '../../src/sim/world/blocks.ts';
import { buildGroundMesh, GROUND_INDEX, GROUND_VERTS, GroundBuffer, kerbShape } from '../../src/sim/world/blockMesh.ts';
import { cityChunk, hasSignals, skylineChunk, startPoint, type CityChunk, type Solid } from '../../src/sim/world/city.ts';
import { DISTRICTS, placeAt, type District } from '../../src/sim/world/districts.ts';
import { seedFromText } from '../../src/sim/world/noise.ts';
import { buildRoadMesh, MeshBuffer } from '../../src/sim/world/roadMesh.ts';
import { RoadMap, ROADS, type Vec } from '../../src/sim/world/roads.ts';

const SEEDS = ['zac', 'K7QF2M', 'night drive'].map(seedFromText);
const area = (n: number, at = 0): [number, number][] => Array.from({ length: n * n }, (_, k) => [at + (k % n) - (n >> 1), at + Math.floor(k / n) - (n >> 1)]);
const corners = (s: Solid, grow = 0): Vec[] => {
  const c = Math.cos(s.yaw), k = Math.sin(s.yaw), w = s.hw + grow, d = s.hd + grow;
  return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, z]) => ({ x: s.x + x! * c + z! * k, z: s.z - x! * k + z! * c }));
};
/** All road triangles of a chunk and its neighbours, for asking "is this point on a road?" */
function tarmac(map: RoadMap, cx: number, cz: number): (p: Vec) => boolean {
  const tris: number[][] = [], b = new MeshBuffer();
  for (let x = cx - 1; x <= cx + 1; x++) for (let z = cz - 1; z <= cz + 1; z++) {
    const chunk = map.chunk(x, z), o = chunk.origin;
    buildRoadMesh(map, chunk, b);
    for (let t = 0; t < b.indices; t += 3) tris.push([0, 1, 2].flatMap((k) => { const v = b.index[t + k]! * 3; return [b.pos[v]! + o.x, b.pos[v + 2]! + o.z]; }));
  }
  return (p) => tris.some(([ax, az, bx, bz, cx, cz]) => {
    const e = (x0: number, z0: number, x1: number, z1: number) => (x1 - x0) * (p.z - z0) - (z1 - z0) * (p.x - x0);
    const s = [e(ax!, az!, bx!, bz!), e(bx!, bz!, cx!, cz!), e(cx!, cz!, ax!, az!)];
    return s.every((v) => v < -1e-6) || s.every((v) => v > 1e-6);
  });
}
const inside = (b: Block, p: Vec): boolean => {
  let odd = false;
  b.rim.forEach((a, k) => { const c = b.rim[(k + 1) % b.rim.length]!; if (a.z > p.z !== c.z > p.z && p.x < ((c.x - a.x) * (p.z - a.z)) / (c.z - a.z) + a.x) odd = !odd; });
  return odd;
};
const isBuilding = (s: Solid) => s.hw > 1.3 && s.hd > 1.3 && s.h >= 5;

test('the same seed builds the same city, whatever order it is visited in', () => {
  const a = new RoadMap(SEEDS[0]!), b = new RoadMap(SEEDS[0]!), list = area(7);
  const first = list.map(([x, z]) => JSON.stringify(cityChunk(a, x, z)));
  for (let k = list.length - 1; k >= 0; k--) assert.equal(JSON.stringify(cityChunk(b, ...list[k]!)), first[k]);
  assert.notEqual(JSON.stringify(cityChunk(new RoadMap(SEEDS[1]!), 0, 0)), first[24]);
});

test('pavements meet the road everywhere and never lie on it', () => {
  for (const seed of SEEDS) {
    const map = new RoadMap(seed);
    for (const [cx, cz] of area(3, 5)) {
      const onRoad = tarmac(map, cx, cz), blocks: Block[] = [];
      for (let i = cx * 2 - 2; i < cx * 2 + 4; i++) for (let j = cz - 1; j <= cz + 1; j++) blocks.push(blockAt(map, i, j));
      for (const seg of map.chunk(cx, cz).segments) for (let k = 0; k <= 10; k++) for (const side of [-1, 1]) {
        const p = map.point(seg.axis, seg.line, seg.from + ((seg.to - seg.from) * k) / 10), off = side * (ROADS[seg.roadClass].half + 0.4);
        const q = { x: p.x - p.dz * off, z: p.z + p.dx * off };
        assert.equal(blocks.filter((b) => inside(b, q)).length, 1, `one pavement beside the road at ${q.x},${q.z}`);
      }
      for (const b of blocks.slice(4, 14)) b.rim.forEach((r, k) => {
        const n = b.rim[(k + 1) % b.rim.length]!;
        if (!r.walk || !n.walk) return;
        const m = { x: (r.x + n.x) / 2 + r.nx * 0.45, z: (r.z + n.z) / 2 + r.nz * 0.45 };
        assert.ok(!onRoad(m), `block ${b.i},${b.j} reaches onto the road at ${m.x},${m.z}`);
      });
    }
  }
});

test('buildings stand clear of roads and of each other', () => {
  let count = 0;
  for (const seed of SEEDS) {
    const map = new RoadMap(seed);
    for (const [cx, cz] of area(6)) {
      const city = cityChunk(map, cx, cz), onRoad = tarmac(map, cx, cz), all = city.solids.filter(isBuilding);
      for (const s of all) {
        count++;
        for (const p of corners(s, 1)) assert.ok(!onRoad(p), `building on the road in chunk ${cx},${cz}`);
      }
      for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) assert.ok(!overlap(all[a]!, all[b]!), `buildings overlap in chunk ${cx},${cz}`);
      for (const p of city.props) if (['signal', 'stop', 'lamp', 'tree', 'palm'].includes(p.kind)) assert.ok(!onRoad(p), `${p.kind} on the road in chunk ${cx},${cz}`);
    }
  }
  assert.ok(count > 1500, `${count} buildings`);
});
function overlap(a: Solid, b: Solid): boolean {
  const p = corners(a, -0.35), q = corners(b, -0.35);
  return [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2].every((t) => {
    const f = (v: Vec) => v.x * Math.sin(t) + v.z * Math.cos(t), pa = p.map(f), qa = q.map(f);
    return Math.max(...pa) > Math.min(...qa) && Math.max(...qa) > Math.min(...pa);
  });
}

test('districts are clearly different, and every city has all of them', () => {
  const seen: Record<District, { height: number[]; trees: number; looks: Set<string>; blocks: number; containers: number }> = Object.fromEntries(
    DISTRICTS.map((d) => [d, { height: [], trees: 0, looks: new Set(), blocks: 0, containers: 0 }])) as never;
  for (const seed of SEEDS) {
    const map = new RoadMap(seed), found = new Set<District>();
    for (let u = -4000; u <= 4000; u += 100) for (let v = -4000; v <= 4000; v += 200) found.add(placeAt(seed, u, v).district);
    assert.equal(found.size, DISTRICTS.length, 'all districts within four kilometres');
    for (const [cx, cz] of area(24)) {
      const c = cityChunk(map, cx, cz), [a, b] = c.blocks.map((x) => x.block.place.district);
      if (a !== b) continue;
      const s = seen[a!];
      s.blocks += 2;
      s.height.push(...c.parts.filter((p) => p.y < 0.1 && p.w > 8 && p.d > 6).map((p) => p.h));
      s.trees += c.props.filter((p) => ['tree', 'poplar', 'conifer'].includes(p.kind)).length;
      for (const p of c.parts) if (p.w > 8) s.looks.add(p.look);
      s.containers += c.parts.filter((p) => p.w === 6.1).length;
    }
  }
  const mean = (d: District) => seen[d].height.reduce((x, y) => x + y, 0) / seen[d].height.length, trees = (d: District) => seen[d].trees / seen[d].blocks;
  const table = DISTRICTS.map((d) => `${d}: ${mean(d).toFixed(0)} m high, ${trees(d).toFixed(1)} trees`).join('; ');
  assert.ok(mean('downtown') > 2.5 * mean('midrise') && mean('midrise') > 1.8 * mean('residential'), table);
  assert.ok(trees('residential') > 4 * trees('industrial'), table);
  assert.ok(seen.downtown.looks.has('curtain') && !seen.residential.looks.has('curtain') && !seen.industrial.looks.has('curtain'));
  assert.ok(seen.residential.looks.has('siding') && !seen.downtown.looks.has('siding'));
  assert.ok(seen.industrial.containers > 0 && seen.residential.containers === 0);
});

test('ground meshes fit their buffers and cover every block without holes', () => {
  const b = new GroundBuffer();
  let most = 0, mostIndex = 0, probes = 0;
  for (const seed of SEEDS) for (const [cx, cz] of area(20)) {
    const map = new RoadMap(seed), city: CityChunk = cityChunk(map, cx, cz), o = map.chunk(cx, cz).origin;
    buildGroundMesh(city.blocks, o, b);
    most = Math.max(most, b.verts);
    mostIndex = Math.max(mostIndex, b.indices);
    for (const { block } of city.blocks) assert.ok(kerbShape(block, o).vertices.every(Number.isFinite));
    if ((cx + cz) % 3) continue;
    // Only triangles that face up are drawn, so only those count.
    const covered = (x: number, z: number): boolean => {
      for (let t = 0; t < b.indices; t += 3) {
        const [p, q, r] = [b.index[t]! * 3, b.index[t + 1]! * 3, b.index[t + 2]! * 3], v = b.pos;
        const e = (i: number, j: number) => (v[j + 2]! - v[i + 2]!) * (x - v[i]!) - (v[j]! - v[i]!) * (z - v[i + 2]!);
        if (e(p, q) >= -0.01 && e(q, r) >= -0.01 && e(r, p) >= -0.01) return true;
      }
      return false;
    };
    for (const { block } of city.blocks) block.rim.forEach((r, k) => {
      const n = block.rim[(k + 1) % block.rim.length]!;
      for (const depth of [0.15, 1, 3, 6]) {
        const x = (r.x + n.x) / 2 + r.nx * depth, z = (r.z + n.z) / 2 + r.nz * depth;
        if (!inside(block, { x, z })) continue;
        probes++;
        assert.ok(covered(x - o.x, z - o.z), `hole in the ground at ${x},${z}, block ${block.i},${block.j}`);
      }
    });
  }
  assert.ok(probes > 50000, `${probes}`);
  assert.ok(most < GROUND_VERTS * 0.95 && mostIndex < GROUND_INDEX * 0.95, `${most} vertices, ${mostIndex} indices`);
});

test('the far skyline is made of the same towers that stand there up close', () => {
  const map = new RoadMap(SEEDS[0]!);
  let towers = 0;
  for (const [cx, cz] of area(30)) {
    const near = cityChunk(map, cx, cz).parts.filter((p) => p.detail === 0).map((p) => JSON.stringify(p));
    const far = skylineChunk(map, cx, cz);
    for (const p of far) assert.ok(near.includes(JSON.stringify(p)));
    assert.equal(far.length, near.length);
    towers += far.length;
  }
  assert.ok(towers > 300, `${towers}`);
});

test('traffic lights stand at bigger junctions, one set per road, and every city starts on a downtown avenue', () => {
  for (const seed of SEEDS) {
    const map = new RoadMap(seed);
    for (const [cx, cz] of area(10)) {
      const city = cityChunk(map, cx, cz);
      for (const i of [cx * 2, cx * 2 + 1]) {
        const arms = map.arms(i, cz), mine = new Set(city.signals.filter((s) => s.i === i && s.j === cz).map((s) => s.dir));
        assert.equal(mine.size, hasSignals(map, i, cz) ? arms.length : 0);
      }
    }
    const s = startPoint(map);
    assert.equal(map.lineClass(0, s.line), 'avenue');
    assert.equal(placeAt(seed, map.lineAt(0, s.line) + 40, s.s).district, 'downtown');
  }
});
