/** Finding the way: back to the road from anywhere, and to the nearest highway. Plain functions, no drawing. */
import { clamp } from '../core/maths.ts';
import { CITY_GAP, SEA, type City } from './country.ts';
import type { Pool } from './city.ts';
import { laneOffset, ROADS, type Axis, type RoadMap, type RoadPoint, type Vec } from './roads.ts';

export interface Spot extends Vec { y: number; yaw: number }

/** Room to leave before a junction, in metres. */
const CLEAR = 24;

/** In the lane at `s` along a line, on the side for travel in direction `sign`. */
function inLane(map: RoadMap, axis: Axis, line: number, s: number, sign: 1 | -1, lane?: number): Spot {
  const p: RoadPoint = map.point(axis, line, s), c = map.lineClass(axis, line), dx = p.dx * sign, dz = p.dz * sign;
  const off = laneOffset(c, lane ?? Math.max(0, ROADS[c].lanesPerSide - 1));
  return { x: p.x - dz * off, z: p.z + dx * off, y: map.heightOn(axis, line, s), yaw: Math.atan2(dx, dz) };
}

/** The nearest place in a lane, pointing the way the car already looks. `free` says if nobody stands there. */
export function nearestRoad(map: RoadMap, x: number, z: number, yaw: number, free: (p: Vec) => boolean = () => true): Spot {
  const { u, v } = map.unwarp(x, z);
  let best: { axis: Axis; line: number; s: number; lo: number; hi: number; d: number } | null = null;
  for (const axis of [0, 1] as const) {
    const other: Axis = axis === 0 ? 1 : 0, across = axis === 0 ? u : v, along = axis === 0 ? v : u, n0 = map.lineNear(axis, across), m0 = map.lineNear(other, along);
    for (let n = n0 - 3; n <= n0 + 3; n++) for (let m = m0 - 3; m <= m0 + 3; m++) {
      if (!map.edge(axis, n, m)) continue;
      const gap = (k: number) => ROADS[map.lineClass(other, k)].half + CLEAR, a = map.lineAt(other, m) + gap(m), b = map.lineAt(other, m + 1) - gap(m + 1);
      const lo = Math.min(a, (a + b) / 2), hi = Math.max(b, (a + b) / 2), s = clamp(along, lo, hi), d = Math.hypot(map.lineAt(axis, n) - across, s - along);
      if (!best || d < best.d) best = { axis, line: n, s, lo, hi, d };
    }
  }
  // Far out in the country there is only the highway.
  if (!best || best.d > 400) {
    const n = map.country!.nearest(u, v);
    if (!best || Math.abs(n.d) < best.d) best = { axis: n.axis, line: n.line, s: n.s, lo: n.s - 400, hi: n.s + 400, d: Math.abs(n.d) };
  }
  const { axis, line, s, lo, hi } = best, p = map.point(axis, line, s), sign = p.dx * Math.sin(yaw) + p.dz * Math.cos(yaw) < 0 ? -1 : 1;
  for (let k = 0; k < 24; k++) {
    const t = s + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 9;
    if (t < lo || t > hi) continue;
    const spot = inLane(map, axis, line, t, sign);
    if (free(spot)) return spot;
  }
  return inLane(map, axis, line, s, sign);
}

/** Is this place in the water of a harbour basin, a pond or the sea? */
export function inWater(map: RoadMap, x: number, z: number, near: Iterable<Pool>): boolean {
  for (const p of near) if (within(p.points, x, z)) return true;
  if (!map.country) return false;
  const { u, v } = map.unwarp(x, z);
  return map.country.wild(u, v) > 0 && map.country.height(u, v) < SEA - 0.7;
}
export function within(points: readonly Vec[], x: number, z: number): boolean {
  let inside = false;
  for (let k = 0, n = points.length - 1; k < points.length; n = k++) {
    const a = points[k]!, b = points[n]!;
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

export interface Way {
  /** The nearest point of the highway, in the world. */
  x: number; z: number;
  /** Metres to its edge; 0 on it. */
  far: number;
  /** On the highway: the city it leads to in the direction of travel, and metres to its edge. Null in a city without end. */
  to: { city: City; far: number } | null;
}
/** Where the highway is. With open country it is the one that leaves the city. */
export function wayToHighway(map: RoadMap, x: number, z: number, yaw: number): Way {
  const { u, v } = map.unwarp(x, z), c = map.country;
  if (c) {
    const n = c.nearest(u, v), p = map.point(n.axis, n.line, n.s), sign = p.dx * Math.sin(yaw) + p.dz * Math.cos(yaw) < 0 ? -1 : 1;
    const next = sign > 0 ? n.stretch.to : n.stretch.from, at = n.axis === 0 ? next.v : next.u, edge = Math.abs(at - n.s) - next.r;
    // Inside a city the stretch ends right here, so the sign shows the one after it.
    const city = edge > 0 ? next : cityAhead(map, n.axis, n.stretch.axis === 0 ? n.stretch.from.a : n.stretch.from.b, n.s, sign), goal = n.axis === 0 ? city.v : city.u;
    return { x: p.x, z: p.z, far: Math.max(0, Math.abs(n.d) - ROADS.highway.half - 2), to: { city, far: Math.max(0, Math.abs(goal - n.s) - city.r) } };
  }
  let best: Way | null = null;
  for (const axis of [0, 1] as const) {
    const at = axis === 0 ? u : v, s = axis === 0 ? v : u, n0 = map.lineNear(axis, at);
    for (let k = 0; k < 40; k++) {
      const hit = [n0 + k, n0 - k].find((n) => map.lineClass(axis, n) === 'highway');
      if (hit === undefined) continue;
      const p = map.point(axis, hit, s), far = Math.max(0, Math.abs(map.lineAt(axis, hit) - at) - ROADS.highway.half - 2);
      if (!best || far < best.far) best = { x: p.x, z: p.z, far, to: null };
      break;
    }
  }
  return best!;
}
/** The first city whose edge still lies ahead. `row` is the row or column of cities the road runs along. */
export function cityAhead(map: RoadMap, axis: Axis, row: number, s: number, sign: 1 | -1): City {
  const k = Math.round(s / CITY_GAP) + sign;
  return axis === 0 ? map.country!.city(row, k) : map.country!.city(k, row);
}

/** A place on the open highway just outside the city, heading away from it. In a city without end: on its nearest highway. */
export function highwayStart(map: RoadMap, x: number, z: number): Spot {
  const { u, v } = map.unwarp(x, z), c = map.country;
  if (!c) {
    const w = wayToHighway(map, x, z, 0);
    return nearestRoad(map, w.x, w.z, 0);
  }
  const city = c.nearestCity(u, v), ways: { axis: Axis; line: number; s: number; sign: 1 | -1; d: number }[] = [];
  for (const axis of [0, 1] as const) {
    const line = c.trunkLine(axis, axis === 0 ? city.a : city.b), middle = axis === 0 ? city.v : city.u;
    for (const sign of [1, -1] as const) {
      // Past the ring road, where the land begins to open up.
      let s = middle + sign * (city.r + 1500);
      const flat = (): boolean => (axis === 0 ? c.wild(map.lineAt(0, line), s) : c.wild(s, map.lineAt(1, line))) < 0.98;
      for (let k = 0; k < 30 && flat(); k++) s += sign * 200;
      const at = axis === 0 ? { u: map.lineAt(0, line), v: s } : { u: s, v: map.lineAt(1, line) }, t = c.on(axis, line, s);
      // Roads that run along the sea first come first: that is the drive people remember.
      const sea = t.biomes[sign > 0 ? 0 : 2] === 'coast' ? -2500 : 0;
      ways.push({ axis, line, s, sign, d: Math.hypot(at.u - u, at.v - v) + sea });
    }
  }
  const w = ways.sort((a, b) => a.d - b.d)[0]!;
  return inLane(map, w.axis, w.line, w.s, w.sign, 1);
}
