import { app, BrowserWindow, net, protocol } from 'electron';
import { join } from 'node:path';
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

app.whenReady().then(() => {
  if (!devUrl) {
    const root = join(app.getAppPath(), app.isPackaged ? 'renderer' : '../dist');
    protocol.handle(
      APP_ID,
      createProtocolHandler(root, (url) => net.fetch(url))
    );
  }

  const url = devUrl || APP_URL;
  createMainWindow(url);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow(url);
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
