import type { Rectangle } from 'electron';
import { readFileSync } from 'node:fs';

export function readWindowState(path: string, displays: Rectangle[]) {
  try {
    const { x, y, width, height, maximized } = JSON.parse(readFileSync(path, 'utf8'));
    if (![x, y, width, height].every(Number.isSafeInteger) || width <= 0 || height <= 0) {
      return undefined;
    }
    const visible = displays.some(
      (area) =>
        x >= area.x &&
        y >= area.y &&
        x + width <= area.x + area.width &&
        y + height <= area.y + area.height
    );
    if (!visible) return undefined;
    return { x, y, width, height, maximized: maximized === true };
  } catch {
    return undefined;
  }
}
