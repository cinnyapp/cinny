/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { atom } from 'jotai';
import { atomWithLocalStorage } from './utils/atomWithLocalStorage';
import {
  CLIENT_SESSIONS_STORE_KEY,
  getFallbackSession,
  getLastActiveUserId,
  getStoredSessions,
  removeFallbackSession,
  Session,
  StoredSession,
  userHasSession,
} from '../../client/sessions';
import { setLocalStorageItem } from '../../client/localStorage';

const baseStoredSessionsAtom = atomWithLocalStorage<StoredSession[]>(
  CLIENT_SESSIONS_STORE_KEY,
  (key) => {
    const sessions = getStoredSessions();

    // Before multi account support session was stored
    // as multiple item in local storage.
    // So we need these migration code.
    const fallbackSession = getFallbackSession();
    if (fallbackSession) {
      sessions.push(fallbackSession);
      setLocalStorageItem(key, sessions);
      removeFallbackSession();
    }
    return sessions;
  },
  (key, value) => {
    setLocalStorageItem(key, value);
  }
);

export type SessionsAction = {
  type: 'PUT';
  session: StoredSession;
};

export const storedSessionsAtom = atom<StoredSession[], [SessionsAction], undefined>(
  (get) => get(baseStoredSessionsAtom),
  (_, set, action) => {
    if (action.type === 'PUT') {
      const sessions = getStoredSessions();
      const sessionIndex = sessions.findIndex(
        (session) => session.userId === action.session.userId
      );
      if (sessionIndex === -1) {
        sessions.push(action.session);
      } else {
        sessions.splice(sessionIndex, 1, action.session);
      }
      set(baseStoredSessionsAtom, sessions);
    }
  }
);

export const sessionsAtom = atom<Session[]>((get) =>
  get(storedSessionsAtom).map((session) => ({
    userId: session.userId,
    deviceId: session.deviceId,
    baseUrl: session.baseUrl,
    authType: session.authType,
    clientId: session.clientId,
    issuer: session.issuer,
    fallbackSdkStores: session.fallbackSdkStores,
  }))
);

export const sessionUserIdAtom = atom<string | undefined>(getLastActiveUserId());

export const saveLoginSessionAtom = atom(null, (_, set, session: StoredSession) => {
  const duplicate = userHasSession(session.userId);
  if (!duplicate) set(storedSessionsAtom, { type: 'PUT', session });
  set(sessionUserIdAtom, session.userId);
  return { duplicate };
});
