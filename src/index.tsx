/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

/* eslint-disable import/first */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { enableMapSet } from 'immer';
import '@fontsource/inter/variable.css';
import 'folds/dist/style.css';
import { configClass, varsClass } from 'folds';

enableMapSet();

import './index.css';

import { trimTrailingSlash } from './app/utils/common';
import App from './app/pages/App';
import { sessionStore } from './client/sessions';

// import i18n (needs to be bundled ;))
import './app/i18n';
import { ContainerColor } from './app/styles/ContainerColor.css';

document.documentElement.classList.add(
  configClass,
  varsClass,
  ...ContainerColor({ variant: 'Background' }).split(' ')
);

// Register Service Worker
if ('serviceWorker' in navigator) {
  const swUrl =
    import.meta.env.MODE === 'production'
      ? `${trimTrailingSlash(import.meta.env.BASE_URL)}/sw.js`
      : `/dev-sw.js?dev-sw`;

  navigator.serviceWorker.register(swUrl);
}

const mountApp = async () => {
  const rootContainer = document.getElementById('root');

  if (rootContainer === null) {
    console.error('Root container element not found!');
    return;
  }

  try {
    await sessionStore.migrate();
  } catch {
    rootContainer.textContent =
      'Cinny could not migrate your session. Check your browser storage and reload the page.';
    return;
  }

  const root = createRoot(rootContainer);
  root.render(<App />);
};

mountApp();
