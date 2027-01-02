/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { useEffect } from 'react';
import { Session, getSessionAccessToken } from '../../../client/sessions';

const getServiceWorker = () => {
  if ('serviceWorker' in navigator) {
    return navigator.serviceWorker;
  }
  return undefined;
};

export const useSessionRequest = (sessions: Session[], userId?: string) => {
  useEffect(() => {
    const userSession = sessions.find((s) => s.userId === userId);

    const handleSWMessages = (ev: MessageEvent<any>) => {
      const { type, id, origin } = ev.data ?? {};

      const session =
        userSession && new URL(userSession.baseUrl).origin === origin
          ? userSession
          : sessions.find((s) => new URL(s.baseUrl).origin === origin);

      if (!session) return;

      if (type === 'session-request') {
        const accessToken = getSessionAccessToken(session);
        if (!accessToken) return;

        getServiceWorker()?.controller?.postMessage({
          type: 'session-request',
          id,
          baseUrl: session.baseUrl,
          accessToken,
        });
        // sendSessionToSW();
      }
    };

    getServiceWorker()?.addEventListener('message', handleSWMessages);
    return () => {
      getServiceWorker()?.removeEventListener('message', handleSWMessages);
    };
  }, [sessions, userId]);
};
