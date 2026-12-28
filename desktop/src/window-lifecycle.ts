import type { BrowserWindow } from 'electron';

export function createWindowLifecycle(createWindow: () => BrowserWindow) {
  let window: BrowserWindow | undefined;
  let quitting = false;

  function show() {
    if (quitting) return undefined;
    if (!window) {
      window = createWindow();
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

  function beginQuit() {
    quitting = true;
  }

  return { show, hide, beginQuit };
}
