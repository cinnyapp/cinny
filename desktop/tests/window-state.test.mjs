import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { readWindowState } from '../dist/window-state.js';

const dir = mkdtempSync(join(tmpdir(), 'cinny-window-'));
after(() => rmSync(dir, { recursive: true }));
const path = join(dir, 'window.json');
const screen = { x: 0, y: 0, width: 1366, height: 768 };
const state = { x: -1200, y: 50, width: 900, height: 640, maximized: true };

test('ignores missing, corrupt, malformed and off-screen window state', () => {
  assert.equal(readWindowState(path, [screen]), undefined);
  [
    '{',
    'null',
    JSON.stringify(state),
    JSON.stringify({ ...state, x: 0, width: -1 }),
    JSON.stringify({ ...state, x: '0' }),
  ].forEach((value) => {
    writeFileSync(path, value);
    assert.equal(readWindowState(path, [screen]), undefined);
  });
});

test('restores bounds and maximization on a connected secondary display', () => {
  writeFileSync(path, JSON.stringify({ ...state, title: 'ignored' }));
  assert.deepEqual(readWindowState(path, [screen, { ...screen, x: -1366 }]), state);
});
