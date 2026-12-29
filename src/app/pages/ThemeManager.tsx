/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { ReactNode, useLayoutEffect } from 'react';
import { configClass, varsClass } from 'folds';
import {
  DarkTheme,
  LightTheme,
  Theme,
  ThemeContextProvider,
  ThemeKind,
  useActiveTheme,
  useSystemThemeKind,
} from '../hooks/useTheme';
import { useSetting } from '../state/hooks/settings';
import { ContainerColor } from '../styles/ContainerColor.css';

function titleBarColor(rgb: string, monochrome: boolean) {
  const channels = rgb.match(/\d+/g)?.map(Number);
  if (channels?.length !== 3) return undefined;
  if (monochrome) {
    const [red, green, blue] = channels;
    channels.fill(Math.round(0.2126 * red + 0.7152 * green + 0.0722 * blue));
  }
  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

function applyTheme(theme: Theme, monochrome = false) {
  const root = document.documentElement;
  root.className = [
    configClass,
    varsClass,
    ContainerColor({ variant: 'Background' }),
    ...theme.classNames,
  ].join(' ');
  root.style.filter = monochrome ? 'grayscale(1)' : '';

  if (!window.cinnyDesktop) return;
  const style = getComputedStyle(root);
  const background = titleBarColor(style.backgroundColor, monochrome);
  const foreground = titleBarColor(style.color, monochrome);
  if (background && foreground) {
    window.cinnyDesktop.setTitleBarColors({ background, foreground }).catch((error) => {
      window.reportError(error);
    });
  }
}

export const useUnauthThemeManager = () => {
  const systemThemeKind = useSystemThemeKind();

  useLayoutEffect(() => {
    applyTheme(systemThemeKind === ThemeKind.Dark ? DarkTheme : LightTheme);
  }, [systemThemeKind]);
};

export function AuthRouteThemeManager({ children }: { children: ReactNode }) {
  const activeTheme = useActiveTheme();
  const [monochromeMode] = useSetting('monochromeMode');

  useLayoutEffect(() => {
    applyTheme(activeTheme, monochromeMode);
  }, [activeTheme, monochromeMode]);

  return <ThemeContextProvider value={activeTheme}>{children}</ThemeContextProvider>;
}
