/** Asks every address of every starter station for sound: npm run radio:check */
import { STARTER_STATIONS } from '../src/sim/radio/stations.ts';

let alive = 0;
for (const s of STARTER_STATIONS) {
  if (s.source.type !== 'stream') continue;
  const results = await Promise.all(s.source.urls.map(async (url) => {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
      const type = r.headers.get('content-type') ?? '';
      const reader = r.body!.getReader();
      let bytes = 0;
      while (bytes < 16000) { const { value, done } = await reader.read(); if (done) break; bytes += value.length; }
      await reader.cancel();
      return { ok: r.ok && bytes >= 16000 && /audio|ogg|octet/.test(type), note: `${r.status} ${type}` };
    } catch (e) { return { ok: false, note: (e as Error).message }; }
  }));
  if (results.some((r) => r.ok)) alive++;
  console.log(`${results.some((r) => r.ok) ? 'ON AIR ' : 'DEAD   '} ${s.genre.padEnd(8)} ${s.name}`);
  results.forEach((r, i) => console.log(`         ${r.ok ? 'ok  ' : 'fail'} ${(s.source as { urls: string[] }).urls[i]}  (${r.note})`));
}
console.log(`\n${alive} of ${STARTER_STATIONS.length} stations on air`);
process.exit(alive ? 0 : 1);
