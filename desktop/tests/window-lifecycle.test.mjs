import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { createWindowLifecycle } from '../dist/window-lifecycle.js';

function fixture() {
  const events = [];
  const lifecycle = createWindowLifecycle(() => {
    events.push('create');
    return Object.assign(new EventEmitter(), {
      minimized: false,
      isMinimized() {
        return this.minimized;
      },
      restore() {
        this.minimized = false;
        events.push('restore');
      },
      show: () => events.push('show'),
      hide: () => events.push('hide'),
    });
  });
  return { lifecycle, events };
}

test('ignores activation while quitting, even after the window closes', () => {
  const { lifecycle, events } = fixture();
  const window = lifecycle.show();
  assert.equal(lifecycle.quitting, false);
  lifecycle.beginQuit();
  assert.equal(lifecycle.quitting, true);
  lifecycle.show();
  window.emit('closed');
  lifecycle.show();
  assert.deepEqual(events, ['create', 'show']);
});

test('ending the Windows session allows the window to close', () => {
  const { lifecycle } = fixture();
  const window = lifecycle.show();
  window.emit('session-end');
  assert.equal(lifecycle.quitting, true);
});

test('hiding a closed window does nothing and activation creates a replacement', () => {
  const { lifecycle, events } = fixture();
  const window = lifecycle.show();
  window.emit('closed');
  lifecycle.hide();
  assert.notEqual(lifecycle.show(), window);
  assert.deepEqual(events, ['create', 'show', 'create', 'show']);
});

test('shows the same window after hiding or minimizing it', () => {
  const { lifecycle, events } = fixture();
  const window = lifecycle.show();
  lifecycle.hide();
  assert.equal(lifecycle.show(), window);
  window.minimized = true;
  assert.equal(lifecycle.show(), window);
  assert.deepEqual(events, ['create', 'show', 'hide', 'show', 'restore', 'show']);
});
