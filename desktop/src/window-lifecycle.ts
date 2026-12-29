import type { BrowserWindow } from 'electron';

export function createWindowLifecycle(createWindow: () => BrowserWindow) {
  let window: BrowserWindow | undefined;
  let quitting = false;

  function beginQuit() {
    quitting = true;
  }

  function show() {
    if (quitting) return undefined;
    if (!window) {
      window = createWindow();
      window.on('session-end', beginQuit);
      window.once('closed', () => {
        window = undefined;
      });
    }
    if (window.isMinimized()) window.restore();
    window.show();
    return window;
  }

  function hide() {
    window?.hide();
  }

  return {
    show,
    hide,
    beginQuit,
    get window() {
      return window;
    },
    get quitting() {
      return quitting;
    },
  };
}
