import type { Tray as TrayIcon } from 'electron';
import { join } from 'node:path';
import { platform } from 'node:process';
import type { createWindowLifecycle } from './window-lifecycle.js';

function iconName() {
  if (platform === 'win32') return 'icon.ico';
  if (platform === 'darwin') return 'trayTemplate.png';
  return 'icon.png';
}

export function createTray(
  { app, Menu, Tray }: Pick<typeof import('electron'), 'app' | 'Menu' | 'Tray'>,
  main: ReturnType<typeof createWindowLifecycle>
) {
  let icon: TrayIcon | undefined;
  let visible = false;

  function buildMenu() {
    return Menu.buildFromTemplate([
      { label: 'Show Cinny', enabled: !visible, click: main.show },
      { label: 'Hide Cinny', enabled: visible, click: main.hide },
      { type: 'separator' },
      { label: 'Quit Cinny', click: () => app.quit() },
    ]);
  }

  function updateVisibility(next: boolean) {
    if (visible === next) return;
    visible = next;
    if (platform !== 'darwin') icon?.setContextMenu(buildMenu());
  }

  app.on('browser-window-created', (_, window) => {
    if (window.getParentWindow()) return;
    window.on('show', () => updateVisibility(true));
    window.on('restore', () => updateVisibility(true));
    window.on('hide', () => updateVisibility(false));
    window.on('minimize', () => updateVisibility(false));
    window.on('closed', () => updateVisibility(false));
  });

  function destroy() {
    icon?.destroy();
    icon = undefined;
  }

  app.on('will-quit', destroy);

  function setEnabled(enabled: boolean) {
    if (enabled === Boolean(icon)) return;
    if (!enabled) {
      if (!visible) main.show();
      destroy();
      return;
    }

    const root = app.isPackaged ? process.resourcesPath : app.getAppPath();
    icon = new Tray(join(root, 'build', iconName()));
    try {
      icon.setToolTip('Cinny');
      icon.on('click', main.show);
      if (platform === 'darwin') {
        icon.on('right-click', () => icon?.popUpContextMenu(buildMenu()));
      } else {
        icon.setContextMenu(buildMenu());
      }
    } catch (error) {
      destroy();
      throw error;
    }
  }

  return { setEnabled };
}
