/** What the radio does when stations change or die. Knows nothing about sound: it only decides. */
export type Status = 'off' | 'tuning' | 'playing' | 'nosignal';
export interface Tuner {
  status: Status;
  current: string | null;
  /** Which of the station's addresses is being tried. */
  address: number;
  /** 1 forwards, -1 backwards. A dead station is skipped in the direction the player was going. */
  direction: 1 | -1;
  /** Stations found dead, and when (ms) they are worth trying again. */
  dead: Map<string, number>;
  /** Stations given up on since the last one that played. */
  skipped: string[];
  /** When it last started playing (ms), or null while it has not. */
  playingSince: number | null;
  /** Times it cut out without a good stretch of playing in between. */
  dropouts: number;
}
export const DEAD_FOR = 5 * 60_000;
/** After this long a dropout is forgiven. */
export const STEADY = 60_000;

export const newTuner = (): Tuner => ({ status: 'off', current: null, address: 0, direction: 1, dead: new Map(), skipped: [], playingSince: null, dropouts: 0 });

export function tuneTo(t: Tuner, id: string): void {
  Object.assign(t, { status: 'tuning', current: id, address: 0, playingSince: null, dropouts: 0 });
}

/** The player picks a station by hand: always worth a try, even if it was dead before. */
export function pick(t: Tuner, id: string): void {
  t.dead.delete(id);
  t.skipped = [];
  tuneTo(t, id);
}

/** The next living station in `order`, or null when there is none other. */
export function neighbour(t: Tuner, order: readonly string[], direction: 1 | -1, now: number): string | null {
  const n = order.length;
  if (!n) return null;
  const at = t.current ? order.indexOf(t.current) : -1;
  const from = at < 0 ? (direction === 1 ? -1 : 0) : at;
  for (let k = 1; k <= n; k++) {
    const id = order[(((from + k * direction) % n) + n) % n]!;
    if (id === t.current) continue;
    if ((t.dead.get(id) ?? 0) > now) continue;
    return id;
  }
  return null;
}

export function turnDial(t: Tuner, order: readonly string[], direction: 1 | -1, now: number): boolean {
  t.direction = direction;
  t.skipped = [];
  const id = neighbour(t, order, direction, now);
  if (!id) return false;
  tuneTo(t, id);
  return true;
}

export function started(t: Tuner, now: number): void {
  t.status = 'playing';
  t.playingSince = now;
  t.skipped = [];
}

/**
 * The current address failed or went quiet. Tries the station's other addresses first (and
 * a station that was playing gets one fresh start), then moves on to the next station.
 * One that keeps cutting out counts as dead, so it cannot trap the radio in a loop.
 */
export function failed(t: Tuner, order: readonly string[], addresses: number, now: number): 'retry' | 'skip' | 'nosignal' {
  if (t.playingSince !== null) {
    if (now - t.playingSince > STEADY) t.dropouts = 0;
    t.playingSince = null;
    if (t.dropouts++ === 0) {
      t.status = 'tuning';
      return 'retry';
    }
  }
  if (t.address + 1 < addresses) {
    t.address++;
    t.status = 'tuning';
    return 'retry';
  }
  if (t.current) {
    t.dead.set(t.current, now + DEAD_FOR);
    t.skipped.push(t.current);
  }
  const id = neighbour(t, order, t.direction, now);
  if (!id) { t.status = 'nosignal'; return 'nosignal'; }
  tuneTo(t, id);
  return 'skip';
}
