import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

const files = globSync('src/sim/**/*.ts');

test('src/sim has no rendering, physics-engine or DOM code (it is ported to Godot)', () => {
  assert.ok(files.length > 0);
  for (const file of files) {
    const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.doesNotMatch(text, /from\s+['"](three|@dimforge)/, `${file} imports an engine`);
    assert.doesNotMatch(text, /from\s+['"][^'"]*\/(game|ui)\//, `${file} imports game or ui code`);
    // What people say may well mention a window; code may not. Quoted words are left out, imports were checked above.
    const code = text.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, "''");
    assert.doesNotMatch(code, /\b(document|window|localStorage|navigator)\s*\./, `${file} touches the browser`);
  }
});

test('src/sim never uses unseeded randomness or the wall clock', () => {
  for (const file of files) {
    const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.doesNotMatch(text, /Math\.random|Date\.now|performance\.now|crypto\./, `${file} is not deterministic`);
  }
});
