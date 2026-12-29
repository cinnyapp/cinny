import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { platform } from 'node:process';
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
  const window = {
    webContents: sender,
    setBackgroundColor: t.mock.fn(),
    setTitleBarOverlay: t.mock.fn(),
  };
  const main = { window, show: t.mock.fn() };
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

test('rejects malformed title bar colors before changing the window', (t) => {
  const { handlers, event, main } = setup(t);
  const set = handlers.get('desktop:setTitleBarColors');
  const valid = '#1a1916';
  [null, {}, 1, ['#ffffff'], '#fff', '#00000000', '#11223g', 'red'].forEach((value) => {
    assert.throws(() => set(event, { background: value, foreground: valid }), /color/i);
    assert.throws(() => set(event, { background: valid, foreground: value }), /color/i);
  });
  assert.throws(() => set(event, null), /color/i);
  assert.equal(main.window.setBackgroundColor.mock.callCount(), 0);
  assert.equal(main.window.setTitleBarOverlay.mock.callCount(), 0);
});

test('applies only the native title bar colors and leaves macOS controls alone', (t) => {
  const { handlers, event, main } = setup(t);
  const background = '#1a1916';
  const foreground = '#FFFBDE';
  handlers.get('desktop:setTitleBarColors')(event, { background, foreground, height: 90 });
  assert.deepEqual(main.window.setBackgroundColor.mock.calls[0].arguments, [background]);
  const { calls } = main.window.setTitleBarOverlay.mock;
  if (platform === 'darwin') assert.equal(calls.length, 0);
  else assert.deepEqual(calls[0].arguments, [{ color: background, symbolColor: foreground }]);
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
