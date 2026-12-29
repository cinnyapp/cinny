import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { registerDesktopBridge } from '../dist/bridge.js';
import { readPreferences, writePreferences } from '../dist/preferences.js';
import { APP_URL } from '../dist/protocol.js';

const defaults = { trayEnabled: false, minimizeToTray: false, closeToTray: false };
const enabled = { ...defaults, trayEnabled: true };

function setup(t, { saved, setPreferences = t.mock.fn() } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'cinny-bridge-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const handlers = new Map();
  const ipc = { handle: (name, handler) => handlers.set(name, handler) };
  const senderFrame = { url: `${APP_URL}home/` };
  const sender = { mainFrame: senderFrame };
  const event = { sender, senderFrame };
  const main = { window: { webContents: sender }, show: t.mock.fn() };
  const tray = { setPreferences };
  if (saved) writePreferences(dir, saved);
  registerDesktopBridge(ipc, main, tray, APP_URL, dir);
  return { handlers, main, tray, event, dir };
}

test('rejects foreign windows, nested frames, detached frames and untrusted URLs', (t) => {
  const { handlers, main, event } = setup(t);
  handlers.forEach((handler) => {
    assert.throws(() => handler({ ...event, sender: { ...event.sender } }), /sender/);
    assert.throws(() => handler({ ...event, senderFrame: { ...event.senderFrame } }), /sender/);
    assert.throws(() => handler({ ...event, senderFrame: null }), /sender/);
  });
  event.senderFrame.url = APP_URL.replace('app/', 'app.invalid/');
  handlers.forEach((handler) => assert.throws(() => handler(event), /sender/));
  assert.equal(main.show.mock.callCount(), 0);
});

test('invalid settings never reach the tray or replace preferences', (t) => {
  const { handlers, tray, event, dir } = setup(t);
  const set = handlers.get('desktop:setPreferences');
  set(event, enabled);
  tray.setPreferences.mock.resetCalls();
  [null, {}, { ...enabled, trayEnabled: 'false' }].forEach((value) =>
    assert.throws(() => set(event, value), TypeError)
  );
  assert.equal(tray.setPreferences.mock.callCount(), 0);
  assert.deepEqual(readPreferences(dir), enabled);
});

test('keeps the previous settings if the tray or file write fails', (t) => {
  const { handlers, tray, event, dir } = setup(t);
  const set = handlers.get('desktop:setPreferences');
  tray.setPreferences.mock.mockImplementationOnce(() => {
    throw new Error('Tray unavailable');
  });
  assert.throws(() => set(event, enabled));
  assert.deepEqual(readPreferences(dir), defaults);
  mkdirSync(join(dir, 'preferences.json.tmp'));
  assert.throws(() => set(event, enabled));
  assert.deepEqual(tray.setPreferences.mock.calls.at(-1).arguments, [defaults]);
  assert.deepEqual(handlers.get('desktop:getPreferences')(event), defaults);
});

test('a failed tray startup keeps saved choices and allows a retry', (t) => {
  const saved = { ...enabled, closeToTray: true, minimizeToTray: true };
  const setPreferences = t.mock.fn();
  setPreferences.mock.mockImplementationOnce(() => {
    throw new Error('Tray unavailable');
  });
  const { handlers, event, dir } = setup(t, { saved, setPreferences });
  const get = handlers.get('desktop:getPreferences');
  assert.deepEqual(get(event), { ...saved, trayEnabled: false });
  assert.deepEqual(readPreferences(dir), saved);
  setPreferences.mock.resetCalls();
  handlers.get('desktop:setPreferences')(event, saved);
  assert.deepEqual(setPreferences.mock.calls.at(-1).arguments, [saved]);
  assert.deepEqual(get(event), saved);
});
