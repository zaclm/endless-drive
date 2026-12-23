/** A patient test driver for city traffic: follows one avenue, keeps its distance and stops at red lights. */
import type { Page } from './helpers.ts';

export const driver = (page: Page, top = 17): Promise<void> => page.evaluate((top: number) => {
  const G = (window as any).__game, map = G.roads.map;
  const line = map.lineNear(0, map.unwarp(G.where.x, G.where.z).u);
  const lane = 5.45, spec = G.car.spec;
  let wait = 0;
  G.autopilot = () => {
    const at = G.where, plan = map.unwarp(at.x, at.z), speed = G.car.speed;
    const a = map.point(0, line, plan.v + 6 + speed * 0.5), ax = a.x - a.dz * lane - at.x, az = a.z + a.dx * lane - at.z;
    const angle = Math.atan((4 * spec.halfWheelbase * Math.sin(Math.atan2(ax, az) - G.car.yaw)) / Math.hypot(ax, az));
    const limit = Math.min(0.6, (2 * spec.halfWheelbase * 11) / Math.max(1, speed * speed) + 0.035);
    let gap = Infinity, ahead = 0;
    const p = map.point(0, line, plan.v);
    for (const c of G.traffic?.on ? G.traffic.sim.cars : []) {
      const dx = c.x - at.x, dz = c.z - at.z, on = dx * p.dx + dz * p.dz;
      if (on < 1 || on > 70 || Math.abs(-dx * p.dz + dz * p.dx) > 2.1) continue;
      const g = on - 2.3 - (Math.abs(c.dx * p.dx + c.dz * p.dz) > 0.7 ? c.length : c.width) / 2;
      if (g < gap) { gap = g; ahead = Math.max(0, c.dx * p.dx + c.dz * p.dz) * c.v; }
    }
    // The next junction with lights on this avenue.
    const j = Math.floor(plan.v / 200), next = map.lineAt(1, j) > plan.v ? j : j + 1, link = G.traffic?.sim.lanes.crossing(line, next);
    if (link?.signals) {
      const stop = map.junction(line, next).arms.find((x: any) => x.dir === 3).s, left = (stop - plan.v) * p.stretch - 5.9 - 2.3;
      if (left > -2.5 && left < 80 && G.lightFor(line, next) !== 'green' && left > (speed * speed) / 14 - 3 && left < gap) { gap = Math.max(0.2, left); ahead = 0; }
    }
    wait = speed < 0.5 ? wait + 1 / 60 : 0;
    G.waited = Math.max(G.waited ?? 0, wait);
    const want = 3 + speed * 1.3 + (speed * Math.max(0, speed - ahead)) / 6, pull = (1 - (speed / top) ** 2) - (want / Math.max(0.3, gap)) ** 2;
    return { throttle: Math.max(0, Math.min(1, pull)), brake: pull < 0 && speed > 0.05 ? Math.min(1, -pull * 0.6) : 0, handbrake: pull < 0 && speed < 0.4 ? 1 : 0, steer: Math.max(-1, Math.min(1, -angle / limit)) };
  };
}, top);

/** Puts the car on a highway out of the first city and lets it keep one lane at a set speed, or slower behind others. */
export const highway = (page: Page, axis: 0 | 1, from: number, top: number): Promise<void> => page.evaluate(([axis, from, top]: number[]) => {
  const G = (window as any).__game, map = G.roads.map, line = map.country.trunkLine(axis, 0), spec = G.car.spec, lane = 7.05;
  G.view.renderer.setAnimationLoop(null);
  // Axis 1 roads count their side the other way round.
  G.spot = (s: number, d: number) => { const p = map.point(axis, line, s); return { x: p.x - p.dz * d, z: p.z + p.dx * d, dx: p.dx, dz: p.dz }; };
  G.along = () => { const q = map.unwarp(G.where.x, G.where.z); return axis === 0 ? q.v : q.u; };
  const p = G.spot(from, lane);
  G.roads.shift(p.x, p.z);
  G.roads.update(p.x, p.z, Infinity);
  G.city.update(p.x, p.z, Infinity);
  G.car.place(0, 0, Math.atan2(p.dx, p.dz), map.heightAt(p.x, p.z) + 0.75);
  G.settle();
  G.top = top;
  G.autopilot = () => {
    const at = G.where, speed = G.car.speed, a = G.spot(G.along() + 7 + speed * 0.45, lane), ax = a.x - at.x, az = a.z - at.z;
    const angle = Math.atan((4 * spec.halfWheelbase * Math.sin(Math.atan2(ax, az) - G.car.yaw)) / Math.hypot(ax, az));
    const limit = Math.min(0.6, (2 * spec.halfWheelbase * 11) / Math.max(1, speed * speed) + 0.035);
    let gap = Infinity, ahead = 0;
    for (const c of G.traffic?.on ? G.traffic.sim.cars : []) {
      const dx = c.x - at.x, dz = c.z - at.z, on = dx * a.dx + dz * a.dz;
      if (on < 1 || on > 160 || Math.abs(-dx * a.dz + dz * a.dx) > 2.2) continue;
      const g = on - 2.3 - c.length / 2;
      if (g < gap) { gap = g; ahead = Math.max(0, c.dx * a.dx + c.dz * a.dz) * c.v; }
    }
    // Red lights where the highway crosses a city.
    if (axis === 0 && G.traffic?.on) {
      const v = G.along(), j = map.lineNear(1, v), next = map.lineAt(1, j) > v ? j : j + 1, link = G.traffic.sim.lanes.crossing(line, next);
      if (link?.signals && map.lineAt(1, next) - v < 260) {
        const stop = map.junction(line, next).arms.find((x: any) => x.dir === 3)!.s, left = stop - v - 2.2 - 2.3;
        if (left > -2.5 && G.lightFor(line, next) !== 'green' && left > (speed * speed) / 14 - 3 && left < gap) { gap = Math.max(0.2, left); ahead = 0; }
      }
    }
    const want = 3 + speed * 1.3 + (speed * Math.max(0, speed - ahead)) / 6, pull = (gap < Infinity ? 1 - (speed / G.top) ** 2 : (G.top - speed) * 0.4) - (want / Math.max(0.3, gap)) ** 2;
    return { throttle: Math.max(0, Math.min(1, pull)), brake: pull < -0.05 ? Math.min(1, -pull * 0.6) : 0, steer: Math.max(-1, Math.min(1, -angle / limit)) };
  };
}, [axis, from, top]);
