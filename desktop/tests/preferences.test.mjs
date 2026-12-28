import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readPreferences, writePreferences } from '../dist/preferences.js';

const defaults = { trayEnabled: false, minimizeToTray: false, closeToTray: false };

function profile(t) {
  const dir = mkdtempSync(join(tmpdir(), 'cinny-preferences-'));
  t.after(() => rmSync(dir, { recursive: true }));
  return dir;
}

test('defaults to disabled for missing, corrupt or invalid preferences', (t) => {
  const dir = profile(t);
  assert.deepEqual(readPreferences(dir), defaults);
  ['{', 'null', '[]', '{"trayEnabled":"true","minimizeToTray":1,"closeToTray":{}}'].forEach(
    (value) => {
      writeFileSync(join(dir, 'preferences.json'), value);
      assert.deepEqual(readPreferences(dir), defaults);
    }
  );
});

test('keeps valid fields and ignores unknown or invalid settings', (t) => {
  const dir = profile(t);
  writeFileSync(
    join(dir, 'preferences.json'),
    '{"trayEnabled":true,"closeToTray":"false","other":1}'
  );
  assert.deepEqual(readPreferences(dir), { ...defaults, trayEnabled: true });
});

test('rejects invalid writes without replacing saved preferences', (t) => {
  const dir = profile(t);
  const saved = { ...defaults, trayEnabled: true };
  writePreferences(dir, saved);
  [null, {}, { ...saved, minimizeToTray: 'true' }, { ...saved, closeToTray: 1 }].forEach((value) =>
    assert.throws(() => writePreferences(dir, value), TypeError)
  );
  assert.deepEqual(readPreferences(dir), saved);
});

test('persists only desktop preferences and keeps profiles independent', (t) => {
  const dir = profile(t);
  const choices = { trayEnabled: true, minimizeToTray: true, closeToTray: false };
  writePreferences(dir, { ...choices, userId: '@alice:test.invalid' });
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'preferences.json'), 'utf8')), choices);
  assert.deepEqual(readPreferences(dir), choices);
  const disabled = { ...choices, trayEnabled: false, closeToTray: true };
  writePreferences(dir, disabled);
  assert.deepEqual(readPreferences(dir), disabled);
  assert.deepEqual(readPreferences(profile(t)), defaults);
});
