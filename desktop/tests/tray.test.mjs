import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { basename } from 'node:path';
import { platform } from 'node:process';
import { test } from 'node:test';
import { createTray } from '../dist/tray.js';

const enabled = { trayEnabled: true, minimizeToTray: false, closeToTray: false };
const disabled = { ...enabled, trayEnabled: false };
const both = { trayEnabled: true, minimizeToTray: true, closeToTray: true };

function fixture() {
  const events = [];
  const app = Object.assign(new EventEmitter(), {
    getAppPath: () => 'desktop',
    quit: () => events.push('quit'),
  });
  const window = Object.assign(new EventEmitter(), { getParentWindow: () => null });
  const main = {
    quitting: false,
    show: () => events.push('show'),
    hide: () => events.push('hide'),
  };
  const icons = [];
  const Menu = { buildFromTemplate: (items) => items };
  class Tray extends EventEmitter {
    constructor(file) {
      super();
      this.file = file;
      icons.push(this);
      events.push('create');
    }

    setToolTip(name) {
      this.tooltip = name;
    }

    setContextMenu(menu) {
      this.menu = menu;
    }

    popUpContextMenu(menu) {
      this.menu = menu;
    }

    destroy() {
      this.removeAllListeners();
      events.push('destroy');
    }
  }
  const items = () => {
    const icon = icons.at(-1);
    if (platform === 'darwin') icon.emit('right-click');
    return icon.menu;
  };
  const tray = createTray({ app, Tray, Menu }, main);
  app.emit('browser-window-created', {}, window);
  window.emit('show');
  return { tray, app, main, window, icons, events, Tray, items };
}

function close(window) {
  const event = new Event('close', { cancelable: true });
  window.emit('close', event);
  return event.defaultPrevented;
}

test('disabled tray ignores saved minimize and close choices', () => {
  const { tray, window, events } = fixture();
  tray.setPreferences({ ...both, trayEnabled: false });
  window.emit('minimize');
  assert.equal(close(window), false);
  assert.deepEqual(events, []);
});

test('leaves the window accessible if tray setup fails and permits retry', () => {
  const { tray, Tray, events, window } = fixture();
  const { setToolTip } = Tray.prototype;
  Tray.prototype.setToolTip = () => {
    throw new Error('Tray unavailable');
  };
  assert.throws(() => tray.setPreferences(both), /Tray unavailable/);
  window.emit('minimize');
  assert.equal(close(window), false);
  assert.equal(events.at(-1), 'destroy');
  Tray.prototype.setToolTip = setToolTip;
  tray.setPreferences(enabled);
  assert.equal(events.filter((event) => event === 'create').length, 2);
});

test('starts disabled, creates one icon and restores a hidden window before disabling', () => {
  const { tray, icons, window, events } = fixture();
  tray.setPreferences(disabled);
  assert.deepEqual(events, []);
  tray.setPreferences(enabled);
  tray.setPreferences(enabled);
  const names = { win32: 'icon.ico', darwin: 'trayTemplate.png', linux: 'icon.png' };
  assert.equal(basename(icons[0].file), names[platform]);
  assert.equal(icons[0].tooltip, 'Cinny');
  icons[0].emit('click');
  window.emit('hide');
  tray.setPreferences(disabled);
  tray.setPreferences(disabled);
  assert.deepEqual(events, ['create', 'show', 'show', 'destroy']);
});

test('ignores sign-in window events', () => {
  const { tray, app, window, items } = fixture();
  tray.setPreferences(both);
  const child = Object.assign(new EventEmitter(), { getParentWindow: () => window });
  app.emit('browser-window-created', {}, child);
  assert.equal(close(child), false);
  child.emit('closed');
  assert.equal(items()[1].enabled, true);
});

test('quit bypasses both tray preferences', () => {
  const { tray, main, window, events } = fixture();
  tray.setPreferences(both);
  main.quitting = true;
  window.emit('minimize');
  assert.equal(close(window), false);
  assert.deepEqual(events, ['create']);
});

test('minimize and close can change independently without recreating the tray', () => {
  const { tray, window, events } = fixture();
  tray.setPreferences({ ...enabled, minimizeToTray: true });
  window.emit('minimize');
  assert.equal(close(window), false);
  assert.deepEqual(events, ['create', 'hide']);
  window.emit('restore');
  tray.setPreferences({ ...enabled, closeToTray: true });
  window.emit('minimize');
  assert.deepEqual(events, ['create', 'hide']);
  window.emit('restore');
  assert.equal(close(window), true);
  assert.deepEqual(events, ['create', 'hide', 'hide']);
});

test('updates menu actions for the main window and exits without reopening it', () => {
  const { tray, window, app, items, events } = fixture();
  tray.setPreferences(enabled);
  const [show, hide, separator, quit] = items();
  assert.deepEqual(
    [show.label, hide.label, separator.type, quit.label],
    ['Show Cinny', 'Hide Cinny', 'separator', 'Quit Cinny']
  );
  assert.equal(show.enabled, false);
  assert.equal(hide.enabled, true);
  hide.click();
  window.emit('hide');
  assert.equal(items()[0].enabled, true);
  assert.equal(items()[1].enabled, false);
  items()[0].click();
  window.emit('show');
  window.emit('minimize');
  assert.equal(items()[0].enabled, true);
  window.emit('restore');
  assert.equal(items()[1].enabled, true);
  window.emit('closed');
  assert.equal(items()[0].enabled, true);
  items()[3].click();
  app.emit('will-quit');
  assert.deepEqual(events, ['create', 'hide', 'show', 'quit', 'destroy']);
});
