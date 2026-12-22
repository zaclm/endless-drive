import { mulberry32 } from '../core/rng.ts';
import type { Track } from './stations.ts';

/** Used for songs whose length is not known yet. */
export const USUAL_LENGTH = 210;

/** Where a folder station's broadcast is: song `slot` of the endless shuffle began at `startedAt` (ms). */
export interface Broadcast { seed: number; slot: number; startedAt: number }

/** The file played in a slot. Each run through the folder is shuffled anew, and never repeats a song back to back. */
export function trackAt(seed: number, count: number, slot: number): number {
  if (count <= 1) return 0;
  if (count === 2) return (slot + seed) & 1; // two songs can only take turns
  const round = Math.floor(slot / count);
  const order = shuffled(seed, count, round);
  // Swapping the first two leaves the last song alone, so the next round's check still holds.
  if (round > 0 && order[0] === shuffled(seed, count, round - 1)[count - 1]) [order[0], order[1]] = [order[1]!, order[0]!];
  return order[slot - round * count]!;
}
function shuffled(seed: number, count: number, round: number): number[] {
  const rand = mulberry32(seed + round * 7919);
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

/** Goes on air as if it had been running all along: the first song is somewhere in its middle. */
export function goOnAir(seed: number, tracks: readonly Track[], now: number): Broadcast {
  const first = tracks[trackAt(seed, tracks.length, 0)];
  const into = 0.2 + mulberry32(seed ^ 0x5bd1)() * 0.5;
  return { seed, slot: 0, startedAt: now - into * (first?.duration || USUAL_LENGTH) * 1000 };
}

/** What is on air right now. Moves the broadcast on past songs that ended while another station was playing. */
export function listen(b: Broadcast, tracks: readonly Track[], now: number): { track: number; offset: number } {
  for (let guard = 0; guard < 5000; guard++) {
    const track = trackAt(b.seed, tracks.length, b.slot);
    const length = (tracks[track]?.duration || USUAL_LENGTH) * 1000;
    if (now - b.startedAt < length) return { track, offset: Math.max(0, now - b.startedAt) / 1000 };
    b.startedAt += length;
    b.slot++;
  }
  b.startedAt = now;
  return { track: trackAt(b.seed, tracks.length, b.slot), offset: 0 };
}

/** The song finished (or could not be read): start the next one now. */
export function nextTrack(b: Broadcast, now: number): void {
  b.slot++;
  b.startedAt = now;
}
