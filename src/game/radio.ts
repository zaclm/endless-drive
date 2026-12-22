import { mulberry32 } from '../sim/core/rng.ts';
import { clamp } from '../sim/core/maths.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import { clickUrl, KNOWN_SERVERS, parseSearch, parseServers, searchUrl, SERVER_LIST, type Found } from '../sim/radio/directory.ts';
import { goOnAir, listen, nextTrack, type Broadcast } from '../sim/radio/onAir.ts';
import { colourFor, parseIds, parseStations, STARTER_STATIONS, trackName, type Station } from '../sim/radio/stations.ts';
import { failed, newTuner, pick, started, turnDial, tuneTo } from '../sim/radio/tuner.ts';
import type { AudioMix } from './carAudio.ts';
import { forget, pickFolder, rememberedFolders, unlock, type MusicFolder } from './musicFolders.ts';

/** How long a silent address gets before it counts as dead. */
const TUNE_TIMEOUT = 9000;
/** A slow station that is sending something gets longer. */
const SLOW_TIMEOUT = 22000;
const STALL_TIMEOUT = 8000;
const RETRY_ALL_AFTER = 45000;

export interface Display { name: string; line: string; colour: string; status: 'off' | 'tuning' | 'playing' | 'nosignal'; favourite: boolean }

/**
 * Plays the station model through one plain audio element. The element is not routed through
 * Web Audio on purpose: most stations do not allow that and would go silent.
 */
export class Radio {
  readonly tuner = newTuner();
  readonly element = new Audio();
  folders: MusicFolder[] = [];
  added: Station[];
  favourites: string[];
  onChange: (() => void)[] = [];
  /** Short news for the player, such as a station being off air. */
  notice = '';
  private noticeUntil = 0;
  private broadcasts = new Map<string, Broadcast>();
  private folderStations = new Map<string, Station>();
  private settings: SettingsRegistry;
  private hiss: GainNode;
  private mix: AudioMix;
  /** Grows with every tuning attempt, so late events from an old one are ignored. */
  private attempt = 0;
  private attemptAt = 0;
  private quietSince = 0;
  /** When sound data last arrived while tuning. */
  private dataAt = 0;
  private lastTime = 0;
  private needsClick = false;
  private fade = 0;
  private song = '';
  private objectUrl = '';
  private badFiles = 0;
  /** While a music file is being opened, `playFile` deals with errors itself. */
  private openingFile = false;
  private servers: string[] = [];
  private lastTick = performance.now();

  constructor(settings: SettingsRegistry, mix: AudioMix) {
    this.settings = settings;
    this.mix = mix;
    const group = 'Radio';
    settings.register(
      { id: 'radio.on', group, label: 'Radio', type: 'toggle', default: true },
      { id: 'radio.volume', group, label: 'Radio volume', type: 'slider', default: 0.7, min: 0, max: 1, step: 0.05 },
      { id: 'radio.static', group, label: 'Static between stations', type: 'toggle', default: true },
      { id: 'radio.favouritesOnly', group, label: 'Station keys use favourites only', type: 'toggle', default: false },
      { id: 'radio.stations', group, label: 'Added stations', type: 'data', default: '[]' },
      { id: 'radio.favourites', group, label: 'Favourites', type: 'data', default: '[]' },
      { id: 'radio.last', group, label: 'Last station', type: 'data', default: STARTER_STATIONS[0]!.id },
    );
    this.added = parseStations(settings.str('radio.stations'));
    this.favourites = parseIds(settings.str('radio.favourites'));
    this.hiss = this.buildStatic();

    const el = this.element;
    el.preload = 'auto';
    el.addEventListener('playing', () => this.heard());
    el.addEventListener('error', () => {
      if (!el.getAttribute('src') || this.openingFile) return;
      if (this.current?.source.type === 'files') this.ended(); else this.lost();
    });
    el.addEventListener('ended', () => this.ended());
    el.addEventListener('progress', () => { this.dataAt = performance.now(); });
    // Timers, not frames: the radio must keep working while the game is paused or in a background tab.
    setInterval(() => this.tick(), 100);
    const wake = () => {
      if (!this.needsClick) return;
      this.needsClick = false;
      this.play();
    };
    for (const e of ['pointerdown', 'keydown']) addEventListener(e, wake);
    addEventListener('online', () => { if (this.tuner.status === 'nosignal') this.tune(this.tuner.current ?? this.order()[0]!); });

    void this.restoreFolders();
    settings.bind('radio.on', (on) => { if (on) this.powerOn(); else this.powerOff(); });
  }

  // Stations ------------------------------------------------------------------

  /** My Music first, then the player's stations, then the starter list. */
  stations(): Station[] { return [...this.folderStations.values(), ...this.added, ...STARTER_STATIONS]; }
  station(id: string | null): Station | undefined { return this.stations().find((s) => s.id === id); }
  get current(): Station | undefined { return this.station(this.tuner.current); }

  /** What the station keys step through. */
  order(): string[] {
    const all = this.stations().map((s) => s.id);
    if (!this.settings.bool('radio.favouritesOnly')) return all;
    const favourites = all.filter((id) => this.favourites.includes(id));
    return favourites.length ? favourites : all;
  }

  add(found: Found): void {
    if (!this.station(found.station.id)) {
      this.added.push(found.station);
      this.saveStations();
    }
    this.tune(found.station.id);
    if (this.servers[0]) void fetch(clickUrl(this.servers[0], found.uuid)).catch(() => {});
  }
  remove(id: string): void {
    const playing = this.tuner.current === id;
    if (playing) this.turn(1);
    this.added = this.added.filter((s) => s.id !== id);
    if (this.folderStations.delete(id)) {
      this.folders = this.folders.filter((f) => f.id !== id);
      this.broadcasts.delete(id);
      void forget(id);
    }
    this.favourites = this.favourites.filter((f) => f !== id);
    this.saveStations();
    this.changed();
  }
  toggleFavourite(id = this.tuner.current): void {
    if (!id) return;
    const has = this.favourites.includes(id);
    this.favourites = has ? this.favourites.filter((f) => f !== id) : [...this.favourites, id];
    this.settings.set('radio.favourites', JSON.stringify(this.favourites));
    this.changed();
  }
  private saveStations(): void {
    this.settings.set('radio.stations', JSON.stringify(this.added));
    this.settings.set('radio.favourites', JSON.stringify(this.favourites));
  }

  /** Searches the public directory by name and by genre. Throws when no server answers. */
  async search(text: string): Promise<Found[]> {
    if (!this.servers.length) {
      const listed = await getJson(SERVER_LIST).then(parseServers).catch(() => []);
      this.servers = shuffle(listed.length ? listed : KNOWN_SERVERS);
    }
    for (const server of [...this.servers]) {
      try {
        const [byTag, byName] = await Promise.all([getJson(searchUrl(server, text, 'tag')), getJson(searchUrl(server, text, 'name'))]);
        // Stations with the words in their name first, then the genre.
        const seen = new Set<string>();
        return [...parseSearch(byName).slice(0, 15), ...parseSearch(byTag)].filter((f) => !seen.has(f.uuid) && seen.add(f.uuid)).slice(0, 40);
      } catch {
        // This server is down: put it last and ask another.
        this.servers.push(this.servers.shift()!);
      }
    }
    this.servers = [];
    throw new Error('No station directory server answered');
  }

  // My Music --------------------------------------------------------------------

  async addFolder(): Promise<'added' | 'empty' | 'cancelled'> {
    const folder = await pickFolder();
    if (!folder) return 'cancelled';
    if (!folder.files.length) return 'empty';
    this.folders.push(folder);
    this.addFolderStation(folder);
    this.tune(folder.id);
    return 'added';
  }
  async unlockFolder(id: string): Promise<void> {
    const folder = this.folders.find((f) => f.id === id);
    if (!folder || !(await unlock(folder))) return;
    this.addFolderStation(folder);
    this.tune(id);
  }
  private async restoreFolders(): Promise<void> {
    this.folders.push(...(await rememberedFolders()));
    for (const f of this.folders) if (!f.locked) this.addFolderStation(f);
    // If the last session ended on My Music and it is readable again, go back to it.
    const last = this.settings.str('radio.last');
    if (this.wanted === last && this.folderStations.has(last) && this.settings.bool('radio.on')) this.tune(last);
    this.changed();
  }
  private addFolderStation(f: MusicFolder): void {
    this.folderStations.set(f.id, {
      id: f.id, name: f.name, genre: 'My Music', colour: colourFor(f.name),
      source: { type: 'files', tracks: f.files.map((x) => ({ name: trackName(x.path), duration: 0 })) },
    });
    this.changed();
  }

  // Controls ----------------------------------------------------------------------

  private wanted = '';
  private powerOn(): void {
    const last = this.settings.str('radio.last');
    this.wanted = last;
    this.tune(this.station(last) ? last : this.order()[0]!, false);
  }
  private powerOff(): void {
    this.attempt++;
    this.tuner.status = 'off';
    this.silence();
    this.setStatic(false);
    this.changed();
  }
  togglePower(): void { this.settings.set('radio.on', !this.settings.bool('radio.on')); }

  tune(id: string, remember = true): void {
    if (!this.settings.bool('radio.on')) {
      this.settings.set('radio.last', id);
      this.settings.set('radio.on', true); // turning on tunes to the last station
      return;
    }
    pick(this.tuner, id);
    if (remember) this.wanted = id;
    this.begin(remember);
  }
  turn(direction: 1 | -1): void {
    if (!this.settings.bool('radio.on')) { this.settings.set('radio.on', true); return; }
    if (turnDial(this.tuner, this.order(), direction, performance.now())) this.begin();
  }
  changeVolume(by: number): void {
    this.settings.set('radio.volume', this.settings.num('radio.volume') + by);
    this.say(`Volume ${Math.round(this.settings.num('radio.volume') * 100)}%`, 1500);
  }

  display(): Display {
    const s = this.current, { status } = this.tuner;
    const base = { name: s?.name ?? 'Radio', colour: s?.colour ?? '#888888', status, favourite: !!s && this.favourites.includes(s.id) };
    if (status === 'off') return { ...base, name: 'Radio off', line: '', favourite: false };
    if (this.notice) return { ...base, line: this.notice };
    if (this.needsClick) return { ...base, line: 'Press any key to start the radio' };
    if (status === 'nosignal') return { ...base, name: 'No signal', line: 'Checking again soon' };
    if (status === 'tuning') return { ...base, line: 'Tuning…' };
    return { ...base, line: this.song || (s?.genre ?? '') };
  }

  // Playing -------------------------------------------------------------------------

  private begin(remember = true): void {
    const s = this.current;
    if (!s) return;
    const mine = ++this.attempt;
    this.attemptAt = performance.now();
    this.dataAt = 0;
    this.quietSince = 0;
    this.lastTime = 0;
    this.fade = 0;
    this.song = '';
    this.badFiles = 0;
    this.silence();
    this.setStatic(true);
    if (remember) this.settings.set('radio.last', s.id);
    if (s.source.type === 'stream') {
      this.element.src = s.source.urls[Math.min(this.tuner.address, s.source.urls.length - 1)]!;
      this.play();
    } else void this.playFile(mine);
    this.changed();
  }

  private play(): void {
    const mine = this.attempt;
    this.element.play().catch((e: DOMException) => {
      if (mine !== this.attempt) return;
      if (e.name === 'NotAllowedError') { this.needsClick = true; this.setStatic(false); this.changed(); }
      // Anything else also raises the element's error event, or runs into the timeout.
    });
  }

  private async playFile(mine: number): Promise<void> {
    const s = this.current;
    const folder = this.folders.find((f) => f.id === s?.id);
    if (!s || s.source.type !== 'files' || !folder) { this.lost(); return; }
    const { tracks } = s.source;
    let b = this.broadcasts.get(s.id);
    if (!b) this.broadcasts.set(s.id, (b = goOnAir(crypto.getRandomValues(new Uint32Array(1))[0]!, tracks, Date.now())));
    let on = listen(b, tracks, Date.now());
    const el = this.element;
    try {
      // The song's length is only known once the file is opened, and it can move the broadcast on to another song.
      for (let tries = 0; tries < 6; tries++) {
        const track = tracks[on.track]!;
        const url = URL.createObjectURL(await folder.files[on.track]!.open());
        if (mine !== this.attempt) { URL.revokeObjectURL(url); return; }
        this.silence();
        this.objectUrl = url;
        el.src = url;
        this.openingFile = true;
        await new Promise<void>((ok, no) => {
          const settle = (fn: () => void) => () => {
            el.removeEventListener('loadedmetadata', good);
            el.removeEventListener('error', bad);
            el.removeEventListener('emptied', bad);
            fn();
          };
          const good = settle(ok), bad = settle(() => no(new Error('unreadable')));
          el.addEventListener('loadedmetadata', good);
          el.addEventListener('error', bad);
          // Raised when another station is tuned before this file was ready.
          setTimeout(() => el.addEventListener('emptied', bad));
        }).finally(() => { this.openingFile = false; });
        if (mine !== this.attempt) return;
        const known = track.duration > 0;
        if (Number.isFinite(el.duration)) track.duration = el.duration;
        if (!known && b.slot === 0 && on.offset > 0) {
          // First tune-in: the start point was a guess at a usual song length, so place it again.
          const again = goOnAir(b.seed, tracks, Date.now());
          b.startedAt = again.startedAt;
        }
        const now = listen(b, tracks, Date.now());
        if (now.track === on.track) { on = now; break; }
        on = now;
      }
      this.song = tracks[on.track]!.name;
      el.currentTime = Math.min(on.offset, Math.max(0, (el.duration || 0) - 1));
      this.play();
      this.changed();
    } catch {
      if (mine !== this.attempt) return;
      // One broken file is not a dead station: go to the next song, but not forever.
      nextTrack(b, Date.now());
      if (++this.badFiles < Math.min(10, tracks.length)) void this.playFile(mine); else this.lost();
    }
  }

  private heard(): void {
    if (this.tuner.status !== 'tuning') return;
    started(this.tuner, performance.now());
    this.quietSince = 0;
    this.badFiles = 0;
    this.setStatic(false);
    this.changed();
  }

  private ended(): void {
    const s = this.current;
    if (s?.source.type !== 'files') { this.lost(); return; }
    const b = this.broadcasts.get(s.id);
    if (b) nextTrack(b, Date.now());
    void this.playFile(this.attempt);
  }

  /** The current address is dead or went quiet. */
  private lost(): void {
    const { status } = this.tuner;
    if (status === 'off' || status === 'nosignal') return;
    const s = this.current;
    const result = failed(this.tuner, this.order(), s?.source.type === 'stream' ? s.source.urls.length : 1, performance.now());
    if (result === 'nosignal') {
      this.attempt++;
      this.attemptAt = performance.now();
      this.silence();
      this.setStatic(false);
      this.changed();
      return;
    }
    if (result === 'skip' && s) this.say(`${s.name} is off air`, 3500);
    this.begin();
  }

  private silence(): void {
    this.element.pause();
    this.element.removeAttribute('src');
    this.element.load(); // lets go of the network connection
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = '';
  }

  private tick(): void {
    const now = performance.now(), dt = (now - this.lastTick) / 1000;
    this.lastTick = now;
    if (this.notice && now > this.noticeUntil) { this.notice = ''; this.changed(); }
    const { status } = this.tuner;
    this.fade = status === 'playing' ? Math.min(1, this.fade + dt * 2.5) : 0;
    this.element.volume = clamp(this.fade * (this.settings.num('radio.volume') * this.settings.num('sound.master')) ** 1.6, 0, 1);

    if (status === 'nosignal' && now - this.attemptAt > RETRY_ALL_AFTER) {
      this.tuner.dead.clear();
      const id = this.tuner.current ?? this.order()[0]!;
      this.tuner.skipped = [];
      tuneTo(this.tuner, id);
      this.begin();
    }
    if (this.needsClick) return;
    const arriving = this.dataAt > this.attemptAt && now - this.dataAt < 3000;
    if (status === 'tuning' && now - this.attemptAt > (arriving ? SLOW_TIMEOUT : TUNE_TIMEOUT)) this.lost();
    if (status === 'playing') {
      const t = this.element.currentTime;
      if (t !== this.lastTime) { this.lastTime = t; this.quietSince = 0; }
      else if (!this.quietSince) this.quietSince = now;
      else if (now - this.quietSince > STALL_TIMEOUT) { this.quietSince = 0; this.lost(); }
    }
  }

  private say(text: string, ms: number): void {
    this.notice = text;
    this.noticeUntil = performance.now() + ms;
    this.changed();
  }
  private changed(): void { this.onChange.forEach((fn) => fn()); }

  // Static ---------------------------------------------------------------------------

  private buildStatic(): GainNode {
    const { ctx } = this.mix;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0), rand = mulberry32(3);
    let crackle = 0;
    for (let i = 0; i < data.length; i++) {
      if (rand() < 0.0006) crackle = 0.9;
      crackle *= 0.992;
      data[i] = (rand() * 2 - 1) * (0.35 + crackle);
    }
    const noise = new AudioBufferSourceNode(ctx, { buffer, loop: true });
    const gain = new GainNode(ctx, { gain: 0 });
    noise.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 2300, Q: 0.6 })).connect(gain).connect(this.mix.master);
    noise.start();
    return gain;
  }
  /** A burst when the dial moves, then a faint hiss until the station is found. */
  private setStatic(on: boolean): void {
    const g = this.hiss.gain, now = this.mix.ctx.currentTime;
    g.cancelScheduledValues(now);
    if (on && this.settings.bool('radio.static')) {
      const v = this.settings.num('radio.volume') ** 1.6 * 0.5;
      g.setTargetAtTime(v, now, 0.02);
      g.setTargetAtTime(v * 0.25, now + 0.45, 0.15);
    } else g.setTargetAtTime(0, now, 0.12);
  }
}

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`${response.status}`);
  return response.json();
}

/** Spreads players over the directory's servers. Not part of the world, so plain chance is fine. */
function shuffle<T>(list: readonly T[]): T[] { return [...list].sort(() => Math.random() - 0.5); }
