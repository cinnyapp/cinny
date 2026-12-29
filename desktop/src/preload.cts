import { contextBridge, ipcRenderer } from 'electron';
import type { CinnyDesktop } from '../../src/desktop.js';

if (process.isMainFrame) {
  const desktop: CinnyDesktop = {
    getPreferences: () => ipcRenderer.invoke('desktop:getPreferences'),
    setPreferences: (preferences) => ipcRenderer.invoke('desktop:setPreferences', preferences),
    showWindow: () => ipcRenderer.invoke('desktop:showWindow'),
  };
  contextBridge.exposeInMainWorld('cinnyDesktop', desktop);
}
