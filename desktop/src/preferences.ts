import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export type DesktopPreferences = {
  trayEnabled: boolean;
  minimizeToTray: boolean;
  closeToTray: boolean;
};

export function readPreferences(userData: string): DesktopPreferences {
  let stored: Partial<DesktopPreferences> | null;
  try {
    stored = JSON.parse(readFileSync(join(userData, 'preferences.json'), 'utf8'));
  } catch {
    stored = null;
  }
  return {
    trayEnabled: stored?.trayEnabled === true,
    minimizeToTray: stored?.minimizeToTray === true,
    closeToTray: stored?.closeToTray === true,
  };
}

export function writePreferences(userData: string, preferences: DesktopPreferences) {
  const { trayEnabled, minimizeToTray, closeToTray } = preferences;
  if (![trayEnabled, minimizeToTray, closeToTray].every((value) => typeof value === 'boolean')) {
    throw new TypeError('Desktop preferences must be booleans');
  }
  const path = join(userData, 'preferences.json');
  const data = JSON.stringify({ trayEnabled, minimizeToTray, closeToTray });
  writeFileSync(`${path}.tmp`, data);
  renameSync(`${path}.tmp`, path);
}
