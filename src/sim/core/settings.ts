/**
 * The single settings registry. Every feature registers its own switches and
 * sliders; the menu is generated from what is registered here.
 */
export type SettingValue = boolean | number | string;

interface Base {
  id: string;
  group: string;
  label: string;
  hint?: string;
}
export interface ToggleDef extends Base { type: 'toggle'; default: boolean }
export interface SliderDef extends Base {
  type: 'slider'; default: number; min: number; max: number; step: number; unit?: string;
  /** Turns the number into words, for example a clock time. */
  format?: (value: number) => string;
}
export interface ChoiceDef extends Base {
  type: 'choice'; default: string; options: { value: string; label: string }[];
}
/** JSON text owned by a feature with its own menu page, such as key bindings. Not shown as a row. */
export interface DataDef extends Base { type: 'data'; default: string }
export type SettingDef = ToggleDef | SliderDef | ChoiceDef | DataDef;

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

type Listener = (value: SettingValue) => void;

const STORE_KEY = 'endless-drive.settings.v1';

export class SettingsRegistry {
  private defs = new Map<string, SettingDef>();
  private values = new Map<string, SettingValue>();
  private listeners = new Map<string, Set<Listener>>();
  /** Everything read from disk, kept so a value saved by a feature that is not registered yet is not lost. */
  private saved: Record<string, unknown> = {};
  private store: KeyValueStore | null;

  constructor(store: KeyValueStore | null) {
    this.store = store;
    try {
      const parsed: unknown = JSON.parse(store?.getItem(STORE_KEY) ?? '{}');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        this.saved = parsed as Record<string, unknown>;
      }
    } catch {
      this.saved = {};
    }
  }

  register(...defs: SettingDef[]): void {
    for (const def of defs) {
      if (this.defs.has(def.id)) throw new Error(`Setting "${def.id}" is registered twice`);
      this.defs.set(def.id, def);
      this.values.set(def.id, sanitize(def, this.saved[def.id]));
    }
  }

  list(): SettingDef[] { return [...this.defs.values()]; }

  groups(): Map<string, SettingDef[]> {
    const out = new Map<string, SettingDef[]>();
    for (const def of this.defs.values()) {
      const list = out.get(def.group);
      if (list) list.push(def); else out.set(def.group, [def]);
    }
    return out;
  }

  get(id: string): SettingValue {
    const value = this.values.get(id);
    if (value === undefined) throw new Error(`Unknown setting "${id}"`);
    return value;
  }
  bool(id: string): boolean { return this.get(id) as boolean; }
  num(id: string): number { return this.get(id) as number; }
  str(id: string): string { return this.get(id) as string; }

  set(id: string, value: SettingValue): void {
    const def = this.defs.get(id);
    if (!def) throw new Error(`Unknown setting "${id}"`);
    const next = sanitize(def, value);
    if (next === this.values.get(id)) return;
    this.values.set(id, next);
    this.saved[id] = next;
    this.save();
    this.listeners.get(id)?.forEach((fn) => fn(next));
  }

  /** Did somebody ever choose a value for this? */
  chosen(id: string): boolean { return id in this.saved; }

  /** Calls `fn` now with the current value and again on every change. Returns an unsubscribe function. */
  bind(id: string, fn: Listener): () => void {
    let set = this.listeners.get(id);
    if (!set) this.listeners.set(id, (set = new Set()));
    set.add(fn);
    fn(this.get(id));
    return () => set.delete(fn);
  }

  resetGroup(group: string): void {
    for (const def of this.defs.values()) if (def.group === group) this.set(def.id, def.default);
  }

  private save(): void {
    try {
      this.store?.setItem(STORE_KEY, JSON.stringify(this.saved));
    } catch {
      // Storage can be full or blocked. The setting still applies for this session.
    }
  }
}

function sanitize(def: SettingDef, value: unknown): SettingValue {
  switch (def.type) {
    case 'toggle':
      return typeof value === 'boolean' ? value : def.default;
    case 'slider': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return def.default;
      const stepped = def.min + Math.round((value - def.min) / def.step) * def.step;
      return Number(Math.min(def.max, Math.max(def.min, stepped)).toFixed(6));
    }
    case 'choice':
      return def.options.some((o) => o.value === value) ? (value as string) : def.default;
    case 'data':
      return typeof value === 'string' ? value : def.default;
  }
}
