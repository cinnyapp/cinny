/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { useEffect } from 'react';
import { Session, sessionStore } from '../../../client/sessions';
import { getJSONRequest } from '../../../client/request';
import { sessionManager } from '../../../client/sessionManager';
import { resolveTokenFailure } from '../../../client/tokenManager';
import type { SessionInfo, SessionRequest } from '../../../sw.types';

function getMediaSession(session: Session): SessionInfo | undefined {
  const { userId, deviceId, baseUrl } = session;
  const accessToken = sessionStore.getAccessToken(session);
  return accessToken ? { userId, deviceId, baseUrl, accessToken } : undefined;
}

async function retryMediaSession(
  session: Session,
  rejected: NonNullable<SessionRequest['rejected']>
): Promise<SessionInfo | undefined> {
  const { userId, deviceId, baseUrl, accessToken, error, softLogout } = rejected;
  if (session.userId !== userId || session.deviceId !== deviceId || session.baseUrl !== baseUrl) {
    return undefined;
  }

  const active = sessionManager.activeSession.read;
  const result =
    error === 'M_USER_LOCKED'
      ? 'locked'
      : await resolveTokenFailure(
          getJSONRequest(baseUrl),
          session,
          accessToken,
          softLogout === true
        );
  if (sessionManager.activeSession.read !== active) return undefined;
  if (result === 'retry') return getMediaSession(session);
  if (result === 'expired' || active.status !== 'active' || active.session !== session)
    return undefined;

  if (sessionStore.getAccessToken(session) === accessToken) await sessionManager.deactivate(result);
  return undefined;
}

export const useSessionRequest = (sessions: Session[], userId?: string) => {
  useEffect(() => {
    const worker = navigator.serviceWorker;
    if (!worker) return undefined;

    const handleSWMessages = async (ev: MessageEvent<SessionRequest>) => {
      if (ev.data?.type !== 'session-request' || !ev.source || ev.source !== worker.controller)
        return;

      const { id, origin, rejected } = ev.data;
      const matches = (s: Session) => !s.expired && new URL(s.baseUrl).origin === origin;
      const session =
        sessions.find((s) => s.userId === userId && matches(s)) ?? sessions.find(matches);
      let info;
      if (session) {
        info = rejected
          ? await retryMediaSession(session, rejected).catch(() => undefined)
          : getMediaSession(session);
      }
      if (!info && !('rejected' in ev.data)) return;
      ev.source.postMessage({ type: 'session-request', id, ...info });
    };

    worker.addEventListener('message', handleSWMessages);
    return () => {
      worker.removeEventListener('message', handleSWMessages);
    };
  }, [sessions, userId]);
};
