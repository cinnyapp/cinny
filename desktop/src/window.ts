import { BrowserWindow, screen } from 'electron';

const webPreferences = {
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
  webSecurity: true,
};

export function createMainWindow(url: string) {
  const { workArea } = screen.getPrimaryDisplay();
  const window = new BrowserWindow({
    title: 'Cinny',
    show: false,
    width: Math.min(1200, workArea.width),
    height: Math.min(800, workArea.height),
    webPreferences,
  });

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => {
    if (!event.url.startsWith(url)) event.preventDefault();
  });
  window.loadURL(url);
  window.show();
  return window;
}
