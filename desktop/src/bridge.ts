import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { emitWarning } from 'node:process';
import { parsePreferences, readPreferences, writePreferences } from './preferences.js';
import type { createTray } from './tray.js';
import type { createWindowLifecycle } from './window-lifecycle.js';

export function registerDesktopBridge(
  ipc: IpcMain,
  main: ReturnType<typeof createWindowLifecycle>,
  tray: ReturnType<typeof createTray>,
  appUrl: string,
  userData: string
) {
  let preferences = readPreferences(userData);
  try {
    tray.setPreferences(preferences);
  } catch (error) {
    preferences = { ...preferences, trayEnabled: false };
    emitWarning(`Could not initialize the system tray: ${error}`);
  }

  function checkSender({ sender, senderFrame }: IpcMainInvokeEvent) {
    if (
      sender !== main.window?.webContents ||
      !senderFrame ||
      senderFrame !== sender.mainFrame ||
      !senderFrame.url.startsWith(appUrl)
    ) {
      throw new Error('Untrusted desktop sender');
    }
  }

  ipc.handle('desktop:getPreferences', (event) => {
    checkSender(event);
    return preferences;
  });
  ipc.handle('desktop:setPreferences', (event, value: unknown) => {
    checkSender(event);
    const next = parsePreferences(value);
    try {
      tray.setPreferences(next);
      writePreferences(userData, next);
    } catch (error) {
      emitWarning(`Could not save desktop preferences: ${error}`);
      tray.setPreferences(preferences);
      throw new Error('Could not save desktop preferences');
    }
    preferences = next;
    return preferences;
  });
  ipc.handle('desktop:showWindow', (event) => {
    checkSender(event);
    main.show();
  });
}
