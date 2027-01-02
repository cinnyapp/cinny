/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { ObservableValue } from 'neurone/lib/utils/observable';
import { getLocalStorageItem, setLocalStorageItem } from './localStorage';

const LAST_ACTIVE_USERID = 'last-active-userId';

export type Session = {
  baseUrl: string;
  userId: string;
  deviceId: string;
  expired?: boolean;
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
const removeFallbackSession = () => {
  localStorage.removeItem('cinny_hs_base_url');
  localStorage.removeItem('cinny_user_id');
  localStorage.removeItem('cinny_device_id');
  localStorage.removeItem('cinny_access_token');
};
const getFallbackSession = (): StoredSession | undefined => {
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

const matchesSession = (stored: Session, session: Session): boolean =>
  stored.userId === session.userId &&
  stored.deviceId === session.deviceId &&
  stored.baseUrl === session.baseUrl;

class SessionStore {
  private readonly key = 'client-sessions';

  private readonly publisherKey = 'SESSION_STORE_PUBLISHER';

  readonly sessions = new ObservableValue<Session[]>([], this.publisherKey);

  constructor() {
    this.publishSessions(this.read());

    const onStorage = (event: StorageEvent) => {
      if (event.key === this.key || event.key === null) this.publishSessions(this.read());
    };
    window.addEventListener('storage', onStorage);
    this.sessions.onDispose(this.publisherKey, () => {
      window.removeEventListener('storage', onStorage);
    });
  }

  private read(): StoredSession[] {
    return getLocalStorageItem<StoredSession[]>(this.key, []);
  }

  private publishSessions(storedSessions: StoredSession[]): void {
    const current = this.sessions.read;
    const sessions = storedSessions.map((stored) => {
      const previous = current.find((session) => session.userId === stored.userId);
      if (
        previous &&
        matchesSession(previous, stored) &&
        previous.expired === stored.expired &&
        previous.authType === stored.authType &&
        previous.clientId === stored.clientId &&
        previous.issuer === stored.issuer &&
        previous.fallbackSdkStores === stored.fallbackSdkStores
      ) {
        return previous;
      }

      const { userId, deviceId, baseUrl, expired, authType, clientId, issuer, fallbackSdkStores } =
        stored;
      return { userId, deviceId, baseUrl, expired, authType, clientId, issuer, fallbackSdkStores };
    });
    if (
      sessions.length !== current.length ||
      sessions.some((session, i) => session !== current[i])
    ) {
      this.sessions.publish(this.publisherKey, sessions);
    }
  }

  get(session: string | Session): StoredSession | undefined {
    return this.read().find((stored) =>
      typeof session === 'string' ? stored.userId === session : matchesSession(stored, session)
    );
  }

  getAccessToken(session: Session): string | undefined {
    const stored = this.get(session);
    return stored?.expired ? undefined : stored?.accessToken;
  }

  expire(session: Session, rejectedToken: string): Promise<boolean> {
    return this.update((sessions) => {
      const stored = sessions.find((item) => matchesSession(item, session));
      if (!stored || stored.expired || stored.accessToken !== rejectedToken) return false;
      stored.expired = true;
      return true;
    });
  }

  private async update(change: (sessions: StoredSession[]) => boolean): Promise<boolean> {
    const commit = async () => {
      const sessions = this.read();
      if (!change(sessions)) return false;
      setLocalStorageItem(this.key, sessions);
      this.publishSessions(sessions);
      return true;
    };

    return navigator.locks ? navigator.locks.request(this.key, commit) : commit();
  }

  private static insert(sessions: StoredSession[], session: StoredSession): boolean {
    if (sessions.some((stored) => stored.userId === session.userId)) return false;
    sessions.push(session);
    return true;
  }

  add(session: StoredSession): Promise<boolean> {
    return this.update((sessions) => SessionStore.insert(sessions, session));
  }

  restoreExpired(userId: string, session: StoredSession): Promise<boolean> {
    return this.update((sessions) => {
      const index = sessions.findIndex((stored) => stored.userId === userId);
      const previous = sessions[index];
      if (
        !previous?.expired ||
        !session.accessToken ||
        !matchesSession(previous, session) ||
        previous.authType !== session.authType ||
        previous.issuer !== session.issuer
      ) {
        return false;
      }

      sessions.splice(index, 1, { ...session, fallbackSdkStores: previous.fallbackSdkStores });
      return true;
    });
  }

  async migrate(): Promise<void> {
    if (!getFallbackSession()) return;
    await this.update((sessions) => {
      const fallback = getFallbackSession();
      return fallback ? SessionStore.insert(sessions, fallback) : false;
    });
    removeFallbackSession();
  }

  updateTokens(previous: StoredSession, tokens: SessionCredentials): Promise<boolean> {
    return this.update((sessions) => {
      const session = sessions.find((stored) => matchesSession(stored, previous));
      if (
        !session ||
        session.expired ||
        session.accessToken !== previous.accessToken ||
        session.refreshToken !== previous.refreshToken
      ) {
        return false;
      }

      session.accessToken = tokens.accessToken;
      if (tokens.refreshToken !== undefined) session.refreshToken = tokens.refreshToken;
      if (tokens.expiresInMs !== undefined) session.expiresInMs = tokens.expiresInMs;
      return true;
    });
  }

  async remove(session: Session): Promise<void> {
    const removed = await this.update((sessions) => {
      const index = sessions.findIndex((stored) => matchesSession(stored, session));
      if (index === -1) return false;
      sessions.splice(index, 1);
      return true;
    });
    if (removed && getLastActiveUserId() === session.userId) setLastActiveUserId(undefined);
  }
}

export const sessionStore = new SessionStore();
