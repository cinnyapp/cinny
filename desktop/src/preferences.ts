import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DesktopPreferences } from '../../src/desktop.js';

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

export function parsePreferences(value: unknown): DesktopPreferences {
  const { trayEnabled, minimizeToTray, closeToTray } = (value ?? {}) as Partial<DesktopPreferences>;
  if (
    typeof trayEnabled !== 'boolean' ||
    typeof minimizeToTray !== 'boolean' ||
    typeof closeToTray !== 'boolean'
  ) {
    throw new TypeError('Desktop preferences must be booleans');
  }
  return { trayEnabled, minimizeToTray, closeToTray };
}

export function writePreferences(userData: string, preferences: DesktopPreferences) {
  const path = join(userData, 'preferences.json');
  const data = JSON.stringify(parsePreferences(preferences));
  writeFileSync(`${path}.tmp`, data);
  renameSync(`${path}.tmp`, path);
}
