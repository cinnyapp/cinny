import { MatrixRequest } from 'neurone/lib/matrix-request';
import { RefreshFailure, refreshLegacy, refreshOAuth } from './refresh';
import { Session, sessionStore, StoredSession } from './sessions';

type AccessTokenResult =
  | { type: 'success' }
  | { type: 'missing_refresh_token' }
  | ({ type: 'failed' } & RefreshFailure);

const pendingRefreshes = new Map<string, Promise<AccessTokenResult>>();

function requireSession(session: Session): StoredSession {
  const stored = sessionStore.get(session);
  if (!stored || stored.expired) throw new Error('Session is no longer available.');
  return stored;
}

export function withRefreshLock<T>(
  session: Session,
  callback: (stored: StoredSession) => Promise<T>
): Promise<T> {
  return navigator.locks.request(`refresh:${session.userId}`, () =>
    callback(requireSession(session))
  );
}

function refreshSession(
  request: MatrixRequest,
  session: Session,
  rejectedToken: string
): Promise<AccessTokenResult> {
  return withRefreshLock(session, async (stored): Promise<AccessTokenResult> => {
    const { accessToken, refreshToken, authType, issuer, clientId } = stored;
    if (accessToken !== rejectedToken) return { type: 'success' };
    if (!refreshToken) return { type: 'missing_refresh_token' };

    let result;
    if (authType === 'oauth') {
      if (!issuer || !clientId) throw new Error('Missing OAuth session details.');
      result = await refreshOAuth(request, issuer, clientId, refreshToken);
    } else {
      result = await refreshLegacy(request, refreshToken);
    }

    if ('credentials' in result && (await sessionStore.updateTokens(stored, result.credentials))) {
      return { type: 'success' };
    }

    const current = requireSession(session);
    if (current.accessToken !== rejectedToken) {
      return { type: 'success' };
    }
    if ('credentials' in result || current.refreshToken !== refreshToken) {
      throw new Error('Session credentials changed.');
    }
    return { type: 'failed', ...result };
  });
}

function refreshAccessToken(
  request: MatrixRequest,
  session: Session,
  rejectedToken: string
): Promise<AccessTokenResult> {
  const key = JSON.stringify([session.userId, session.deviceId, session.baseUrl, rejectedToken]);
  const pending = pendingRefreshes.get(key);
  if (pending) return pending;

  const refresh = refreshSession(request, session, rejectedToken).finally(() => {
    pendingRefreshes.delete(key);
  });
  pendingRefreshes.set(key, refresh);
  return refresh;
}

export type TokenFailure = 'locked' | 'logout';

export async function resolveTokenFailure(
  request: MatrixRequest,
  session: Session,
  rejectedToken: string,
  softLogout: boolean
): Promise<TokenFailure | 'retry' | 'expired'> {
  const result = await refreshAccessToken(request, session, rejectedToken);
  if (result.type === 'success') return 'retry';
  if (result.type === 'failed') {
    const { status, errcode } = result;
    if (status < 400 || status >= 500 || status === 429) {
      throw new Error(`Token refresh failed (HTTP ${status}).`);
    }
    if (errcode === 'M_USER_LOCKED') return 'locked';
    if (session.authType === 'oauth') return 'logout';
  }

  const shouldSoftLogout = result.type === 'failed' ? result.softLogout : softLogout;
  if (shouldSoftLogout) {
    await sessionStore.expire(session, rejectedToken);
    return 'expired';
  }
  return 'logout';
}
