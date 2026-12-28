import { app, BrowserWindow, dialog, net, protocol } from 'electron';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { emitWarning } from 'node:process';
import { APP_ID, APP_URL, createProtocolHandler } from './protocol.js';
import { createMainWindow } from './window.js';

const devUrl = !app.isPackaged && process.env.CINNY_DEV_URL;

if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_ID,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      allowServiceWorkers: true,
      stream: true,
    },
  },
]);

async function startUpdater(window: BrowserWindow) {
  if (!app.isPackaged || (process.platform === 'linux' && !process.env.APPIMAGE)) return;
  const { cinnyUpdates } = createRequire(import.meta.url)('../package.json');
  if (!cinnyUpdates || !existsSync(join(process.resourcesPath, 'app-update.yml'))) return;

  const { checkForUpdates } = await import('./updater.js');
  const { default: updater } = await import('electron-updater');
  await checkForUpdates(
    updater.autoUpdater,
    cinnyUpdates,
    async (version) => {
      if (window.isDestroyed()) return false;
      const { response } = await dialog.showMessageBox(window, {
        type: 'question',
        message: `Cinny ${version} is available.`,
        detail:
          'Download and install the update now? Cinny will restart when the download finishes.',
        buttons: ['Later', 'Update and restart'],
        defaultId: 0,
        cancelId: 0,
      });
      return response === 1 && !window.isDestroyed();
    },
    (error, approved) => {
      emitWarning(`Cinny update failed: ${error}`);
      if (approved && !window.isDestroyed()) {
        dialog.showMessageBox(window, {
          type: 'error',
          message: 'Cinny could not install the update.',
          detail: 'You can keep using this version and try again next time you start Cinny.',
        });
      }
    }
  );
}

app.whenReady().then(() => {
  if (!devUrl) {
    const root = join(app.getAppPath(), app.isPackaged ? 'renderer' : '../dist');
    protocol.handle(
      APP_ID,
      createProtocolHandler(root, (url) => net.fetch(url))
    );
  }

  const url = devUrl || APP_URL;
  const window = createMainWindow(url);
  window.once('ready-to-show', () => startUpdater(window).catch(emitWarning));

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow(url);
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
