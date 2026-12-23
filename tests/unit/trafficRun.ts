/** Drives the traffic rules for many minutes and reports what went wrong. */
import { ROADS, laneOffset, RoadMap } from '../../src/sim/world/roads.ts';
import { startPoint } from '../../src/sim/world/city.ts';
import { stopLine, Traffic, type TrafficCar, type Viewer } from '../../src/sim/traffic/traffic.ts';
import { lightAt } from '../../src/sim/traffic/signals.ts';

type Box = Pick<TrafficCar, 'x' | 'z' | 'yaw' | 'length' | 'width'>;
/** Do two cars overlap by more than 10 cm? */
export function touching(a: Box, b: Box): boolean {
  const dx = b.x - a.x, dz = b.z - a.z;
  if (dx * dx + dz * dz > 80) return false;
  const A = [Math.sin(a.yaw), Math.cos(a.yaw)] as const, B = [Math.sin(b.yaw), Math.cos(b.yaw)] as const;
  for (const [nx, nz] of [A, [A[1], -A[0]], B, [B[1], -B[0]]] as const) {
    const half = (c: Box, f: readonly [number, number]) => Math.abs(f[0] * nx + f[1] * nz) * (c.length / 2 - 0.05) + Math.abs(f[1] * nx - f[0] * nz) * (c.width / 2 - 0.05);
    if (Math.abs(dx * nx + dz * nz) > half(a, A) + half(b, B)) return false;
  }
  return true;
}

export function run(seed: number, minutes: number, speed: number, density = 1) {
  const map = new RoadMap(seed), t = new Traffic(map), at = startPoint(map), v: Viewer = { x: at.x, z: at.z, dx: Math.sin(at.yaw), dz: Math.cos(at.yaw), vx: 0, vz: 0 };
  // Standing: on the pavement. Driving: along the avenue.
  if (!speed) { v.x -= v.dz * 9; v.z += v.dx * 9; }
  Object.assign(t, { density, hour: 8 });
  t.populate(v);
  const hits = new Set<string>(), out = { seed, cars: 0, passed: 0, overtook: 0, stuck: 0, longest: 0, red: 0, hits, meanSpeed: 0, givenUp: 0 };
  const cells = new Map<number, TrafficCar[]>(), was = new Map<number, { turn: boolean; lane: number; link: string; line: number }>();
  let s = at.s, looks = 0, sum = 0;
  for (let k = 0; k < minutes * 3600; k++) {
    if (speed) {
      s += speed / 60 / map.point(0, at.line, s).stretch;
      const p = map.point(0, at.line, s), side = laneOffset('avenue', 1);
      Object.assign(v, { x: p.x - p.dz * side, z: p.z + p.dx * side, dx: p.dx, dz: p.dz, vx: p.dx * speed, vz: p.dz * speed });
    }
    t.step(1 / 60, v);
    if (k % 6) continue;
    looks++;
    out.cars += t.cars.length;
    cells.clear();
    for (const c of t.cars) {
      sum += c.v;
      out.longest = Math.max(out.longest, c.still);
      const b = was.get(c.id);
      // Metres from the front bumper to the stop line.
      const line = c.turn ? -99 : c.link.length - c.d - stopLine(c.link.roadClass) - c.length / 2, e = c.link.end;
      if (b && !b.turn && c.turn) out.passed++;
      if (b && !c.turn && b.link === c.link.key && b.line >= 0 && line < 0 && e.signals && lightAt(map, e.i, e.j, c.link.axis, t.time - 0.1).light === 'red') out.red++;
      if (b && !c.turn && b.link === c.link.key && b.lane !== c.lane && ROADS[c.link.roadClass].lanesPerSide === 3) out.overtook++;
      was.set(c.id, { turn: !!c.turn, lane: c.lane, link: c.link.key, line });
      const key = Math.floor(c.x / 10) * 100003 + Math.floor(c.z / 10), list = cells.get(key);
      if (list) list.push(c); else cells.set(key, [c]);
    }
    for (const [key, list] of cells) for (const step of [0, 100003, 1, 100004, 100002]) for (const b of cells.get(key + step) ?? []) for (const a of list) {
      if ((step || a.id < b.id) && touching(a, b)) hits.add(`${a.id}-${b.id} at ${(k / 60).toFixed(0)} s on ${a.link.key} and ${b.link.key}`);
    }
  }
  out.cars = Math.round(out.cars / looks);
  out.meanSpeed = sum / looks / out.cars;
  out.givenUp = t.givenUp;
  return { ...out, traffic: t, map, viewer: v };
}
