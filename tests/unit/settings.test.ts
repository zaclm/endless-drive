import assert from 'node:assert/strict';
import test from 'node:test';
import { SettingsRegistry, type KeyValueStore } from '../../src/sim/core/settings.ts';

function memoryStore(initial?: string): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set('endless-drive.settings.v1', initial);
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}
const defs = (r: SettingsRegistry) => r.register(
  { id: 'a.on', group: 'A', label: 'On', type: 'toggle', default: true },
  { id: 'a.vol', group: 'A', label: 'Volume', type: 'slider', default: 0.5, min: 0, max: 1, step: 0.1 },
  { id: 'b.pick', group: 'B', label: 'Pick', type: 'choice', default: 'x', options: [{ value: 'x', label: 'X' }, { value: 'y', label: 'Y' }] },
);

test('a changed setting survives a reload', () => {
  const store = memoryStore();
  const first = new SettingsRegistry(store);
  defs(first);
  first.set('a.on', false);
  first.set('a.vol', 0.7);
  first.set('b.pick', 'y');
  const second = new SettingsRegistry(store);
  defs(second);
  assert.equal(second.get('a.on'), false);
  assert.equal(second.get('a.vol'), 0.7);
  assert.equal(second.get('b.pick'), 'y');
});

test('bad saved data falls back to defaults and out-of-range values are clamped', () => {
  const broken = new SettingsRegistry(memoryStore('{not json'));
  defs(broken);
  assert.equal(broken.get('a.vol'), 0.5);
  const odd = new SettingsRegistry(memoryStore('{"a.on":"yes","a.vol":99,"b.pick":"zzz"}'));
  defs(odd);
  assert.deepEqual([odd.get('a.on'), odd.get('a.vol'), odd.get('b.pick')], [true, 1, 'x']);
});

test('values of features that are not registered are kept when saving', () => {
  const store = memoryStore('{"later.feature":3}');
  const r = new SettingsRegistry(store);
  defs(r);
  r.set('a.on', false);
  assert.deepEqual(JSON.parse(store.getItem('endless-drive.settings.v1')!), { 'later.feature': 3, 'a.on': false });
});

test('bind fires at once and on change, duplicates are rejected, groups reset', () => {
  const r = new SettingsRegistry(null);
  defs(r);
  const seen: unknown[] = [];
  const stop = r.bind('a.on', (v) => seen.push(v));
  r.set('a.on', false);
  r.set('a.on', false);
  r.resetGroup('A');
  stop();
  r.set('a.on', false);
  assert.deepEqual(seen, [true, false, true]);
  assert.throws(() => defs(r), /registered twice/);
});
