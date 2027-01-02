/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { getLocalStorageItem, setLocalStorageItem } from './localStorage';

export const CLIENT_SESSIONS_STORE_KEY = 'client-sessions';

const LAST_ACTIVE_USERID = 'last-active-userId';

export type Session = {
  baseUrl: string;
  userId: string;
  deviceId: string;
  authType?: 'oauth';
  clientId?: string;
  issuer?: string;
  fallbackSdkStores?: boolean;
};

export type SessionCredentials = {
  accessToken: string;
  refreshToken?: string;
  expiresInMs?: number;
};

export type StoredSession = Session & SessionCredentials;
export type SessionStoreName = {
  client: string;
  crypto: string;
};

/**
 * Migration code for old session
 */
const FALLBACK_CRYPTO_STORE_NAME = 'matrix-js-sdk';
export const FALLBACK_SYNC_STORE_NAME_FULL = 'matrix-js-sdk:web-sync-store';

export function setFallbackSession(
  accessToken: string,
  deviceId: string,
  userId: string,
  baseUrl: string
) {
  localStorage.setItem('cinny_access_token', accessToken);
  localStorage.setItem('cinny_device_id', deviceId);
  localStorage.setItem('cinny_user_id', userId);
  localStorage.setItem('cinny_hs_base_url', baseUrl);
}
export const removeFallbackSession = () => {
  localStorage.removeItem('cinny_hs_base_url');
  localStorage.removeItem('cinny_user_id');
  localStorage.removeItem('cinny_device_id');
  localStorage.removeItem('cinny_access_token');
};
export const getFallbackSession = (): StoredSession | undefined => {
  const baseUrl = localStorage.getItem('cinny_hs_base_url');
  const userId = localStorage.getItem('cinny_user_id');
  const deviceId = localStorage.getItem('cinny_device_id');
  const accessToken = localStorage.getItem('cinny_access_token');

  if (baseUrl && userId && deviceId && accessToken) {
    const session: StoredSession = {
      baseUrl,
      userId,
      deviceId,
      accessToken,
      fallbackSdkStores: true,
    };

    return session;
  }

  return undefined;
};
/**
 * End of migration code for old session
 */

export const getSessionStoreName = (session: Session): SessionStoreName => {
  if (session.fallbackSdkStores) {
    // if session is recovered from fallback
    // reuse the current crypto store.
    // old sdk uses the same sdk/idb as new one.
    return {
      client: `client${session.userId}`,
      crypto: FALLBACK_CRYPTO_STORE_NAME,
    };
  }

  return {
    client: `client${session.userId}`,
    crypto: `crypto${session.userId}`,
  };
};

export const setLastActiveUserId = (userId: string | undefined) => {
  setLocalStorageItem(LAST_ACTIVE_USERID, userId);
};

export const getLastActiveUserId = (): string | undefined => {
  const userId = getLocalStorageItem<string | undefined>(LAST_ACTIVE_USERID, undefined);
  return userId;
};

export const getStoredSessions = (): StoredSession[] =>
  getLocalStorageItem<StoredSession[]>(CLIENT_SESSIONS_STORE_KEY, []);

export const getStoredSession = (userId: string): StoredSession | undefined =>
  getStoredSessions().find((session) => session.userId === userId);

export const getMatchingSession = (session: Session): StoredSession | undefined => {
  const stored = getStoredSession(session.userId);
  if (!stored || stored.deviceId !== session.deviceId || stored.baseUrl !== session.baseUrl) {
    return undefined;
  }
  return stored;
};

export const getSessionAccessToken = (session: Session): string | undefined =>
  getMatchingSession(session)?.accessToken;

export const userHasSession = (userId: string): boolean => getStoredSession(userId) !== undefined;

export const updateSessionTokens = (userId: string, tokens: SessionCredentials): void => {
  const sessions = getStoredSessions();
  const session = sessions.find((s) => s.userId === userId);
  if (!session) return;

  session.accessToken = tokens.accessToken;
  if (tokens.refreshToken !== undefined) session.refreshToken = tokens.refreshToken;
  if (tokens.expiresInMs !== undefined) session.expiresInMs = tokens.expiresInMs;
  setLocalStorageItem(CLIENT_SESSIONS_STORE_KEY, sessions);
};

export const removeSession = (session: Session): void => {
  const sessions = getStoredSessions();

  const newSessions = sessions.filter((s) => s.userId !== session.userId);

  setLocalStorageItem(CLIENT_SESSIONS_STORE_KEY, newSessions);

  setLastActiveUserId(undefined);
};
