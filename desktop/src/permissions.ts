import {
  BrowserWindow,
  desktopCapturer,
  DesktopCapturerSource,
  dialog,
  Menu,
  systemPreferences,
} from 'electron';
import { platform } from 'node:process';
import { isAppFrame } from './navigation.js';

const appPermissions = new Set([
  'clipboard-sanitized-write',
  'fullscreen',
  'local-network',
  'local-network-access',
  'loopback-network',
  'notifications',
  'persistent-storage',
  'screen-wake-lock',
  'speaker-selection',
]);

type Device = 'audio' | 'video';

async function askForDevices(window: BrowserWindow, devices: Device[]) {
  const names = devices.map((type) => (type === 'audio' ? 'microphone' : 'camera'));
  const { response } = await dialog.showMessageBox(window, {
    type: 'question',
    message: `Allow Cinny to use your ${names.join(' and ')}?`,
    detail: 'Access lasts until you close this window.',
    buttons: ['Deny', 'Allow'],
    defaultId: 0,
    cancelId: 0,
  });
  if (response !== 1) return false;
  if (platform !== 'darwin') return true;
  const permissions = await Promise.all(
    names.map((name) => systemPreferences.askForMediaAccess(name))
  );
  return permissions.every(Boolean);
}

async function chooseSource(window: BrowserWindow) {
  const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
  if (window.isDestroyed() || !sources.length) return undefined;
  if (sources.length === 1) return sources[0];
  return new Promise<DesktopCapturerSource | undefined>((resolve) => {
    const menu = Menu.buildFromTemplate([
      { label: 'Choose a screen or window to share', enabled: false },
      { type: 'separator' },
      ...sources.map((source) => ({
        label: source.name.replaceAll('&', '&&'),
        click: () => resolve(source),
      })),
    ]);
    menu.popup({ window, callback: () => resolve(undefined) });
  });
}

async function shareScreen(
  window: BrowserWindow,
  audioRequested: boolean
): Promise<Electron.Streams | null> {
  const source = await chooseSource(window);
  if (!source || window.isDestroyed()) return null;
  const audio = audioRequested && platform === 'win32';
  const { response, checkboxChecked } = await dialog.showMessageBox(window, {
    type: 'question',
    message: source.id.startsWith('screen:') ? 'Share your entire screen?' : 'Share this window?',
    detail: source.name,
    icon: source.thumbnail,
    buttons: ['Cancel', 'Share'],
    defaultId: 0,
    cancelId: 0,
    ...(audio && { checkboxLabel: 'Share system audio from all apps' }),
  });
  if (response !== 1) return null;
  if (audio && checkboxChecked) return { video: source, audio: 'loopback' };
  return { video: source };
}

export function configurePermissions(window: BrowserWindow, appUrl: string) {
  const contents = window.webContents;
  const { session } = contents;
  const origin = new URL('/', appUrl).href;
  const granted = new Set<Device>();

  session.setPermissionCheckHandler((sender, permission, requestingOrigin, details) => {
    if (window.isDestroyed() || requestingOrigin !== origin) return false;
    if (!sender) return permission === 'notifications';
    if (sender !== contents || !isAppFrame(appUrl, details.requestingUrl, details.isMainFrame)) {
      return false;
    }
    if (permission === 'media') {
      const type = details.mediaType;
      return type === 'audio' || type === 'video' ? granted.has(type) : granted.size > 0;
    }
    return permission === 'display-capture' || appPermissions.has(permission);
  });

  session.setPermissionRequestHandler((sender, permission, callback, details) => {
    if (
      window.isDestroyed() ||
      sender !== contents ||
      !isAppFrame(appUrl, details.requestingUrl, details.isMainFrame)
    ) {
      callback(false);
      return;
    }
    if (permission !== 'media' && permission !== 'display-capture') {
      callback(appPermissions.has(permission));
      return;
    }
    if (
      !('mediaTypes' in details) ||
      details.securityOrigin !== origin ||
      !details.mediaTypes?.length
    ) {
      callback(false);
      return;
    }
    if (permission === 'display-capture') {
      callback(details.mediaTypes.includes('video'));
      return;
    }
    const needed = details.mediaTypes.filter((type) => !granted.has(type));
    if (needed.length === 0) {
      callback(true);
      return;
    }
    askForDevices(window, needed).then(
      (allowed) => {
        if (allowed) needed.forEach((type) => granted.add(type));
        callback(allowed && !window.isDestroyed());
      },
      () => callback(false)
    );
  });

  session.setDisplayMediaRequestHandler((request, callback) => {
    const { frame, securityOrigin, userGesture, videoRequested } = request;
    if (
      !frame ||
      window.isDestroyed() ||
      frame.top !== contents.mainFrame ||
      !userGesture ||
      !videoRequested ||
      securityOrigin !== origin ||
      !isAppFrame(appUrl, frame.url, frame === contents.mainFrame)
    ) {
      callback(null);
      return;
    }
    shareScreen(window, request.audioRequested).then(
      (streams) => callback(request.frame === frame && !window.isDestroyed() ? streams : null),
      () => callback(null)
    );
  });
}
