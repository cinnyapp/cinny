import { app, BrowserWindow, dialog, nativeTheme, type Rectangle, screen, shell } from 'electron';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { emitWarning, platform } from 'node:process';
import { isLoginCallback, isWebURL, navigation } from './navigation.js';
import { configurePermissions } from './permissions.js';
import { readWindowState } from './window-state.js';

const webPreferences = {
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
  webSecurity: true,
};

function guardAuthWindow(
  child: BrowserWindow,
  parent: BrowserWindow,
  appUrl: string,
  callback?: string
) {
  const guard = (event: Electron.Event<{ url: string; isMainFrame: boolean }>) => {
    if (!event.isMainFrame) return;
    if (!event.url.startsWith(appUrl) && isWebURL(new URL(event.url))) return;
    event.preventDefault();
    if (callback && isLoginCallback(event.url, callback)) {
      parent.loadURL(event.url).catch(() => emitWarning('Failed to return to Cinny after sign-in'));
      child.destroy();
    }
  };
  child.webContents.on('will-navigate', guard);
  child.webContents.on('will-redirect', guard);
  child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

function handleNavigation(window: BrowserWindow, appUrl: string) {
  const contents = window.webContents;
  const authOptions = { parent: window, modal: true, width: 600, height: 760, webPreferences };

  contents.on('will-navigate', (event) => {
    const action = navigation(event.url, appUrl, contents.getURL());
    if (action === 'internal') return;
    event.preventDefault();
    if (action === 'external') shell.openExternal(event.url).catch(emitWarning);
    if (typeof action === 'object') {
      const child = new BrowserWindow(authOptions);
      guardAuthWindow(child, window, appUrl, action.callback);
      child.loadURL(event.url).catch(() => {
        if (child.isDestroyed()) return;
        child.destroy();
        dialog.showMessageBox(window, {
          type: 'error',
          message: 'Unable to load the sign-in page. Check your connection and try again.',
        });
      });
    }
  });
  contents.on('will-redirect', (event) => {
    if (event.isMainFrame && !event.url.startsWith(appUrl)) event.preventDefault();
  });
  contents.setWindowOpenHandler(({ url }) => {
    const action = navigation(url, appUrl, contents.getURL());
    if (action === 'verify') {
      return { action: 'allow', overrideBrowserWindowOptions: authOptions };
    }
    if (action === 'internal') window.loadURL(url);
    if (action === 'external') shell.openExternal(url).catch(emitWarning);
    return { action: 'deny' };
  });
  contents.on('did-create-window', (child) => guardAuthWindow(child, window, appUrl));
}

function restoreBounds(window: BrowserWindow, bounds: Rectangle) {
  window.setBounds(bounds);
  if (platform !== 'win32') return;

  let { width, height } = bounds;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const [actualWidth, actualHeight] = window.getSize();
    if (actualWidth <= bounds.width && actualHeight <= bounds.height) break;
    if (actualWidth > bounds.width && width > 1) width -= 1;
    if (actualHeight > bounds.height && height > 1) height -= 1;
    window.setSize(width, height);
  }
}

export function createMainWindow(url: string) {
  const path = join(app.getPath('userData'), 'window-state.json');
  const state = readWindowState(
    path,
    screen.getAllDisplays().map((display) => display.workArea)
  );
  const { workArea } = screen.getPrimaryDisplay();
  const dark = nativeTheme.shouldUseDarkColors;
  const backgroundColor = dark ? '#1a1a1a' : '#f2f2f2';
  const window = new BrowserWindow({
    title: 'Cinny',
    titleBarStyle: 'hidden',
    backgroundColor,
    titleBarOverlay: {
      height: 32,
      color: backgroundColor,
      symbolColor: dark ? '#f2f2f2' : '#000000',
    },
    show: false,
    width: Math.min(1200, workArea.width),
    height: Math.min(800, workArea.height),
    webPreferences: { ...webPreferences, preload: join(app.getAppPath(), 'dist', 'preload.cjs') },
  });

  if (platform !== 'darwin') window.setMenuBarVisibility(false);

  const syncFullscreen = () => window.webContents.send('desktop:fullscreen', window.isFullScreen());
  window.on('enter-full-screen', syncFullscreen);
  window.on('leave-full-screen', syncFullscreen);
  window.webContents.on('dom-ready', syncFullscreen);

  if (state) {
    const { maximized, ...bounds } = state;
    restoreBounds(window, bounds);
    if (maximized) window.maximize();
  }
  window.on('close', () => {
    const next = { ...window.getNormalBounds(), maximized: window.isMaximized() };
    try {
      writeFileSync(path, JSON.stringify(next));
    } catch (error) {
      emitWarning(`Failed to save window state: ${error}`);
    }
  });
  handleNavigation(window, url);
  configurePermissions(window, url);
  window.loadURL(url);
  return window;
}
