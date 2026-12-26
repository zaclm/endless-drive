/**
 * The fifty in their town: where everybody is at each hour, who comes by to talk to whom, and what they
 * make of the player's car. Plain rules on plain data, like the traffic: no drawing, no physics engine.
 *
 * Nobody ever appears or vanishes in view. Whoever has to be somewhere else walks out of sight first.
 */
import { approach, clamp } from '../core/maths.ts';
import { mulberry32 } from '../core/rng.ts';
import { stepAside } from '../people/people.ts';
import type { Viewer } from '../traffic/traffic.ts';
import { CAST } from './cast.ts';
import { CHATS, type Chat } from './chats.ts';
import type { Memory } from './memory.ts';
import { nearestOn, onStrip, type Place, type Places, type Slot, type Strip } from './neighbourhood.ts';
import type { Doing, Hour, PlaceName, Soul } from './soul.ts';

export interface Actor {
  soul: Soul; k: number;
  /** Out in the town, or behind a door. */
  out: boolean;
  x: number; z: number; yaw: number; lastX: number; lastZ: number; lastYaw: number;
  /** The run of pavement they are on, metres along it and from the kerb. */
  strip: Strip | null; s: number; off: number;
  place: PlaceName; slot: Slot | null; doing: Doing;
  /** Where on this pavement they are going, and whether they mean to leave once nobody looks. */
  goal: Slot | null; leaving: boolean;
  v: number; walked: number; ox: number; oz: number;
  /** 0 on their feet, 1 sitting down. */
  sit: number;
  /** Which way the head turns against the body, radians, and how high a hand is raised, 0..1. */
  head: number; hand: number;
  /** Who they talk to right now: another of the fifty, or the player. */
  with: Actor | 'player' | null;
  /** On the way to somebody for a talk. */
  visiting: Actor | null;
  /** The line in the air. */
  says: { text: string; until: number } | null;
  /** When the horn or a fast car last drew a word from them, and when they last waved. */
  startled: number; waved: number;
  /** The next look at the clock, and until when they stay for the player's sake. */
  think: number; until: number;
}
export interface Overheard { chat: Chat; a: Actor; b: Actor; line: number; until: number; wait: number }

/** Seconds a line stays: long enough to read it without hurry. */
export const readTime = (text: string): number => 1.7 + text.length * 0.052;
/** Where somebody is at an hour, from their day. The last entry lasts until the first one of the next morning. */
export function whereabouts(day: readonly Hour[], hour: number): Hour {
  let at = day[0]!, late = day[0]!, best = -1;
  for (const h of day) { if (h[0] > late[0]) late = h; if (h[0] <= hour && h[0] > best) { best = h[0]; at = h; } }
  return best < 0 ? late : at;
}

const PACE = 1.25, NEAR_TALK = 1.15;
/** Within this distance of the player two of them may meet. */
const EARSHOT = 70;

export class Town {
  readonly actors: Actor[];
  readonly places: Places;
  readonly memory: Memory;
  time = 0;
  hour = 12; rain = 0; dark = false;
  /** Which way the player looks, if not straight ahead over the bonnet. */
  gaze: { dx: number; dz: number } | null = null;
  /** Whether they talk to each other. */
  chatty = true;
  /** The talks going on right now. */
  readonly talks: Overheard[] = [];
  private rand: () => number;
  private viewer: Viewer = { x: 0, z: 0, dx: 0, dz: 1, vx: 0, vz: 0 };
  private taken = new Map<Slot, Actor>();
  private nextTalk = 6;
  private point = { x: 0, z: 0, dx: 0, dz: 1, nx: 0, nz: 0, walk: 0 };
  private fresh = true;

  constructor(places: Places, memory: Memory, seed: number) {
    this.places = places;
    this.memory = memory;
    this.rand = mulberry32(seed ^ 0x50f7);
    this.actors = CAST.map((soul, k) => ({
      soul, k, out: false, x: 0, z: 0, yaw: 0, lastX: 0, lastZ: 0, lastYaw: 0, strip: null, s: 0, off: 0, place: 'home', slot: null, doing: 'in', goal: null, leaving: false,
      v: 0, walked: k, ox: 0, oz: 0, sit: 0, head: 0, hand: 0, with: null, visiting: null, says: null, startled: -99, waved: -99, think: k * 0.02, until: 0,
    }));
  }
  actor(id: string): Actor { return this.actors.find((a) => a.soul.id === id)!; }
  /** Everybody goes to where they belong at this hour, whoever is watching. For the start and after a jump. */
  settle(): void { this.fresh = true; }

  step(dt: number, viewer: Viewer): void {
    this.time += dt;
    this.viewer = viewer;
    if (this.fresh) {
      this.fresh = false;
      this.talks.length = 0;
      for (const a of this.actors) { a.with = a.visiting = a.says = null; a.leaving = false; this.vanish(a); this.arrive(a, true); }
    }
    for (const a of this.actors) {
      if (a.says && this.time > a.says.until) a.says = null;
      if (this.time > a.think) { a.think = this.time + 0.5; this.decide(a); }
      if (a.out) this.move(a, dt);
    }
    this.converse();
    if (this.chatty && this.time > this.nextTalk) { this.nextTalk = this.time + (this.arrange() ? 22 + this.rand() * 26 : 4); }
    this.notice();
  }

  // Coming and going ---------------------------------------------------------------

  /** Could the player see somebody appear or vanish here? */
  seen(x: number, z: number): boolean {
    const v = this.viewer, look = this.gaze ?? v, dx = x - v.x, dz = z - v.z, d = Math.hypot(dx, dz);
    return d < 30 || (d < 135 && (dx * look.dx + dz * look.dz) / d > 0.25);
  }
  private wish(a: Actor): Hour { return whereabouts(a.soul.day, this.hour); }
  private busy(a: Actor): boolean { return a.with !== null || a.visiting !== null || this.actors.some((b) => b.visiting === a); }

  private decide(a: Actor): void {
    if (a.visiting && a.strip !== a.visiting.strip) return this.roundTheCorner(a);
    if (this.busy(a)) return;
    const [, place, doing] = this.wish(a), belongs = doing !== 'in';
    if (!a.out) { if (belongs) this.arrive(a, false); return; }
    if (this.wish(a)[1] === a.place) a.until = this.time + 45;
    if (belongs && a.place === place && a.strip === this.places[place].strip) {
      a.leaving = false;
      // Came over for a talk and belongs here anyway: look for a spot of their own.
      if (!a.slot) { const free = this.freeSlot(this.places[place], doing === 'sit'); if (!free) return; a.slot = a.goal = free; this.taken.set(free, a); }
      if (a.doing !== doing) { a.doing = doing; a.goal = a.slot; }
      if (doing === 'stroll' && !a.goal) a.goal = { s: clamp(a.slot!.s + (this.rand() - 0.5) * 70, 3, a.strip!.length - 3), off: a.off };
      return;
    }
    // Somebody you have stopped beside gives you a moment, whatever the clock says.
    if (a.slot && a.until > this.time && Math.hypot(a.x - this.viewer.x, a.z - this.viewer.z) < 12 && Math.hypot(this.viewer.vx, this.viewer.vz) < 2) return;
    if (!this.seen(a.x, a.z)) { this.vanish(a); if (belongs) this.arrive(a, false); return; }
    if (!a.leaving || !a.goal) { a.leaving = true; this.walkOff(a); }
  }
  /** Away from the player, to the far end of the pavement; there it turns out whether anybody still looks. */
  private walkOff(a: Actor): void {
    const { strip } = a, here = Math.hypot(a.x - this.viewer.x, a.z - this.viewer.z), on = onStrip(strip!, clamp(a.s + 6, 0, strip!.length), 2, this.point), ahead = Math.hypot(on.x - this.viewer.x, on.z - this.viewer.z) >= here;
    const end = ahead ? strip!.length - 2 - (a.k % 8) * 1.3 : 2 + (a.k % 8) * 1.3;
    a.goal = { s: Math.abs(end - a.s) < 4 ? strip!.length - end : end, off: a.off };
  }
  private vanish(a: Actor): void {
    if (a.slot) this.taken.delete(a.slot);
    Object.assign(a, { out: false, slot: null, goal: null, leaving: false, strip: null, sit: 0, hand: 0, head: 0, ox: 0, oz: 0, v: 0 });
  }
  /** Turns up at the place of the hour: right there if nobody can see it, otherwise from round the corner. */
  private arrive(a: Actor, anyway: boolean): void {
    const [, name, doing] = this.wish(a);
    if (doing === 'in') return;
    const place = this.places[name], slot = this.freeSlot(place, doing === 'sit');
    if (!slot) return;
    const p = onStrip(place.strip, slot.s, slot.off, this.point);
    let from: Slot = slot;
    if (!anyway && this.seen(p.x, p.z)) {
      const way = this.entrance(place.strip, slot);
      if (!way) return;
      from = way;
    }
    this.appear(a, name, place.strip, from);
    this.taken.set(slot, a);
    a.slot = slot;
    a.doing = doing;
    a.goal = from === slot ? null : slot;
    if (!a.goal && doing === 'sit') a.sit = 1;
  }
  private appear(a: Actor, name: PlaceName, strip: Strip, at: Slot): void {
    const p = onStrip(strip, at.s, at.off, this.point);
    Object.assign(a, { out: true, place: name, strip, s: at.s, off: at.off, x: p.x, z: p.z, lastX: p.x, lastZ: p.z, ox: 0, oz: 0, v: 0, sit: 0 });
    a.yaw = a.lastYaw = Math.atan2(-p.nx, -p.nz);
  }
  private freeSlot(place: Place, seat: boolean): Slot | null {
    // Places on the same pavement share it, and a bench needs elbow room.
    for (const s of place.slots) if (![...this.taken].some(([q, who]) => who.strip === place.strip && Math.abs(q.s - s.s) < (seat || who.doing === 'sit' ? 1.95 : 1.2))) return s;
    return null;
  }
  /** The nearest point of the same pavement that the player cannot see. */
  private entrance(strip: Strip, to: Slot): Slot | null {
    for (let d = 12; d < 170; d += 8) for (const way of [1, -1]) {
      const s = to.s + d * way;
      if (s < 2 || s > strip.length - 2) continue;
      const off = onStrip(strip, s, 0, this.point).walk * 0.6, p = onStrip(strip, s, off, this.point);
      if (!this.seen(p.x, p.z)) return { s, off };
    }
    return null;
  }

  // On their feet ---------------------------------------------------------------------

  private move(a: Actor, dt: number): void {
    a.lastX = a.x; a.lastZ = a.z; a.lastYaw = a.yaw;
    const strip = a.strip!, talking = a.with !== null && !a.visiting, goal = talking ? null : a.goal, wantsSeat = !goal && !a.visiting && a.doing === 'sit' && (a.with !== 'player' || a.sit > 0.5);
    a.sit = approach(a.sit, wantsSeat ? 1 : 0, dt * 1.4);
    let want = 0, dir = 0;
    if (goal && a.sit < 0.05) {
      const left = goal.s - a.s;
      dir = Math.sign(left);
      want = Math.abs(left) < 0.05 ? 0 : PACE * (a.soul.age > 72 ? 0.8 : 1) * (1 + 0.25 * this.rain) * (a.soul.id === 'maud' ? 1.6 : 1) * Math.min(1, 0.35 + Math.abs(left));
      if (Math.abs(left) < 0.08) {
        a.s = goal.s;
        if (Math.abs(goal.off - a.off) < 0.06) { a.goal = null; if (a.leaving && !this.seen(a.x, a.z)) { this.vanish(a); return; } }
      }
    }
    if (a.visiting && !goal && a.visiting.strip === strip) this.meet(a);
    a.v = approach(a.v, want, dt * 3);
    const by = Math.min(a.v * dt, goal ? Math.abs(goal.s - a.s) : 0);
    a.s = clamp(a.s + by * dir, 0, strip.length);
    // On the way they keep to the kerb side of those who stand about, each direction in its own lane.
    if (goal) { const wide = onStrip(strip, a.s, 0, this.point).walk, far = Math.abs(goal.s - a.s) > 2.2 && !a.visiting; a.off = approach(a.off, far ? Math.max(1.55, wide * 0.42) + dir * 0.24 : goal.off, dt * 0.9); }
    const p = onStrip(strip, a.s, a.off, this.point);
    stepAside(a, p, this.viewer, dt);
    a.x = p.x + a.ox; a.z = p.z + a.oz;
    const moved = Math.hypot(a.x - a.lastX, a.z - a.lastZ);
    a.walked += moved;
    // Turned to whoever they talk to, along the way when walking, and otherwise towards the street.
    const other = a.with === 'player' ? this.viewer : a.with ?? null;
    let yaw = moved > dt * 0.3 ? Math.atan2(a.x - a.lastX, a.z - a.lastZ) : other ? Math.atan2(other.x - a.x, other.z - a.z) : a.doing === 'work' ? Math.atan2(p.dx, p.dz) + 0.5 * Math.sin(this.time * 0.13 + a.k) : Math.atan2(-p.nx, -p.nz);
    if (a.sit > 0.3) yaw = Math.atan2(-p.nx, -p.nz);
    a.yaw += turn(yaw - a.yaw) * Math.min(1, dt * 4.5);
    // Eyes follow a talk, or the car when it is close and slow; otherwise they wander.
    const v = this.viewer, near = Math.hypot(v.x - a.x, v.z - a.z), slow = Math.hypot(v.vx, v.vz) < 9;
    const look = other ?? (near < 16 && slow && a.soul.temper[0] > 0.3 ? v : null);
    const face = look ? clamp(turn(Math.atan2(look.x - a.x, look.z - a.z) - a.yaw), -1.15, 1.15) : 0.5 * Math.sin(this.time * 0.21 + a.k * 2.4) * Math.sin(this.time * 0.083 + a.k);
    a.head += (face - a.head) * Math.min(1, dt * 3.5);
    const speaking = a.says !== null, wave = this.time - a.waved < 1.8 ? 1 : 0;
    a.hand = approach(a.hand, Math.max(wave, speaking ? (0.25 + 0.25 * a.soul.temper[1]) * (0.6 + 0.4 * Math.sin(this.time * 2.7 + a.k)) : 0), dt * 3);
  }

  // Talking to each other ----------------------------------------------------------------

  /** Picks two who could meet near the player, and sends one of them over. */
  private arrange(): boolean {
    if (this.talks.length > 1) return false;
    const v = this.viewer, far = (a: Actor) => Math.hypot(a.x - v.x, a.z - v.z), { memory } = this;
    const list: { chat: Chat; host: Actor; guest: Actor; score: number }[] = [];
    for (const chat of CHATS) {
      if (chat.after && !memory.words[chat.after]) continue;
      if ((chat.when === 'rain' && this.rain < 0.25) || (chat.when === 'night' && !this.dark) || (chat.when === 'day' && this.dark)) continue;
      const pair = chat.who.map((id) => this.actor(id)) as [Actor, Actor];
      if (pair.some((a) => this.busy(a) || a.leaving || this.wish(a)[2] === 'in')) continue;
      const hosts = pair.filter((a) => a.out && a.slot && !a.goal && far(a) < EARSHOT).sort((p, q) => far(p) - far(q));
      if (!hosts.length) continue;
      const host = hosts[0]!, guest = pair[0] === host ? pair[1] : pair[0], told = memory.heard.lastIndexOf(chat.id);
      // New ones first, above all what the player has set going; then whatever was heard longest ago.
      const score = (told < 0 ? 100 : -told) + (chat.after ? 60 : 0) - far(host) * 0.4 + (guest.out && guest.strip === host.strip && Math.abs(guest.s - host.s) < 20 ? 14 : 0) + this.rand() * 12;
      list.push({ chat, host, guest, score });
    }
    list.sort((a, b) => b.score - a.score);
    if (!list.length || (list[0]!.score < 0 && this.rand() < 0.6)) return false;
    return list.slice(0, 5).some((q) => this.send(q.guest, q.host, q.chat));
  }
  /** Walks `guest` over to `host`, round the corner first if they are on another street. False if there is no way to do it unseen. */
  send(guest: Actor, host: Actor, chat: Chat): boolean {
    const strip = host.strip!;
    if (!(guest.out && guest.strip === strip)) {
      if (guest.out && this.seen(guest.x, guest.z)) {
        guest.visiting = host;
        guest.doing = 'stand';
        guest.until = this.time + 90;
        this.pending.set(guest, chat);
        this.walkOff(guest);
        return true;
      }
      const from = this.entrance(strip, { s: host.s, off: host.off });
      if (!from) return false;
      this.vanish(guest);
      this.appear(guest, host.place, strip, from);
    }
    guest.doing = 'stand';
    // Face to face, on the street side, so nobody else is in the way.
    guest.goal = { s: clamp(host.s + (guest.s > host.s ? 0.4 : -0.4), 1, strip.length - 1), off: Math.max(0.75, host.off - NEAR_TALK) };
    guest.visiting = host;
    guest.leaving = false;
    this.pending.set(guest, chat);
    return true;
  }
  /** Out of sight, somebody on the way to another street gets there at once. If the player keeps looking, they think better of it. */
  private roundTheCorner(guest: Actor): void {
    const host = guest.visiting!, chat = this.pending.get(guest), seen = this.seen(guest.x, guest.z);
    if (chat && host.out && !host.with && !seen && this.time < guest.until) { guest.visiting = null; if (this.send(guest, host, chat)) return; }
    if (seen && this.time < guest.until) { if (!guest.goal) this.walkOff(guest); return; }
    guest.visiting = null;
    guest.goal = null;
    this.pending.delete(guest);
  }
  private pending = new Map<Actor, Chat>();
  private meet(guest: Actor): void {
    const host = guest.visiting!, chat = this.pending.get(guest);
    guest.visiting = null;
    this.pending.delete(guest);
    if (!chat || !host.out || host.with) return;
    guest.with = host;
    host.with = guest;
    this.talks.push({ chat, a: this.actor(chat.who[0]), b: this.actor(chat.who[1]), line: -1, until: this.time + 0.8, wait: 0 });
  }
  private converse(): void {
    for (let k = this.talks.length - 1; k >= 0; k--) {
      const t = this.talks[k]!, next = t.chat.lines[t.line + 1];
      if (this.time < t.until) continue;
      if (next && t.a.with === t.b) {
        t.line++;
        const who = next[0] ? t.b : t.a, long = readTime(next[1]);
        who.says = { text: next[1], until: this.time + long };
        t.until = this.time + long + 0.35;
        continue;
      }
      this.talks.splice(k, 1);
      if (Math.min(this.distance(t.a), this.distance(t.b)) < 30 && !next) this.memory.hear(t.chat.id);
      for (const a of [t.a, t.b]) { if (a.with !== 'player') a.with = null; a.think = this.time + 1.5 + this.rand(); if (!a.slot) a.goal = null; }
    }
  }
  distance(a: Actor): number { return a.out ? Math.hypot(a.x - this.viewer.x, a.z - this.viewer.z) : Infinity; }

  // The player ------------------------------------------------------------------------------

  /** Who would talk to somebody in a car standing here. */
  beside(): Actor | null {
    const v = this.viewer;
    if (Math.hypot(v.vx, v.vz) > 1.6) return null;
    const look = this.gaze ?? v;
    let best: Actor | null = null, least = Infinity;
    for (const a of this.actors) {
      const d = this.distance(a);
      if (d > 9.5 || a.with === 'player') continue;
      // Of several people, the one you look at.
      const score = d - (3 * ((a.x - v.x) * look.dx + (a.z - v.z) * look.dz)) / (d || 1);
      if (score < least) { least = score; best = a; }
    }
    return best;
  }
  /** They turn to the car. Whoever they were talking to waits, and goes on with their day. */
  attend(a: Actor): void {
    for (let k = this.talks.length - 1; k >= 0; k--) { const t = this.talks[k]!; if (t.a === a || t.b === a) { this.talks.splice(k, 1); t.a.with = t.b.with = null; t.a.says = t.b.says = null; } }
    for (const b of this.actors) if (b.visiting === a) { b.visiting = null; b.goal = null; this.pending.delete(b); }
    if (a.visiting) { a.visiting = null; this.pending.delete(a); }
    a.goal = null;
    a.with = 'player';
  }
  release(a: Actor): void { if (a.with === 'player') a.with = null; a.think = this.time + 4; a.goal = a.doing === 'sit' ? a.slot : null; }

  /** The horn: whoever is close looks up, and somebody has a word to say about it. */
  honk(): Actor | null { return this.exclaim((a) => a.soul.honk, 24, 0.25); }
  private exclaim(line: (a: Actor) => string, reach: number, calm: number): Actor | null {
    let best: Actor | null = null, top = 0;
    for (const a of this.actors) {
      const d = this.distance(a);
      if (d > reach || a.with || a.says || this.time - a.startled < 25) continue;
      const score = calm + a.soul.temper[2] + (1 - d / reach);
      if (score > top) { top = score; best = a; }
    }
    if (!best || this.actors.some((a) => a.says && this.time - a.startled < 4)) return null;
    best.startled = this.time;
    const text = line(best);
    best.says = { text, until: this.time + readTime(text) };
    return best;
  }
  private notice(): void {
    const v = this.viewer, speed = Math.hypot(v.vx, v.vz);
    if (speed > 21) this.exclaim((a) => a.soul.fast, 13, 0.1);
    // A face they know, going by slowly, gets a wave.
    else if (speed > 1 && speed < 13) for (const a of this.actors) {
      if (this.time - a.waved < 45 || a.with || !this.memory.met[a.soul.id] || this.distance(a) > 15) continue;
      if ((v.x - a.x) * v.vx + (v.z - a.z) * v.vz < 0) a.waved = this.time + a.soul.temper[2];
    }
  }
  /** Where the strip of a place lies nearest to a point, for tests. */
  static gap(p: Place, x: number, z: number): number { return nearestOn(p.strip, x, z).far; }
}
const turn = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
