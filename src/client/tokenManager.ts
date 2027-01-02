import { MatrixRequest } from 'neurone/lib/matrix-request';
import { RefreshFailure, refreshLegacy, refreshOAuth } from './refresh';
import {
  CLIENT_SESSIONS_STORE_KEY,
  getMatchingSession,
  Session,
  StoredSession,
  updateSessionTokens,
} from './sessions';

type AccessTokenResult =
  | { type: 'success'; accessToken: string }
  | { type: 'missing_refresh_token' }
  | ({ type: 'failed' } & RefreshFailure);

const pendingRefreshes = new Map<string, Promise<AccessTokenResult>>();

function requireSession(session: Session): StoredSession {
  const stored = getMatchingSession(session);
  if (!stored) throw new Error('Session is no longer available.');
  return stored;
}

function refreshSession(
  request: MatrixRequest,
  session: Session,
  rejectedToken: string
): Promise<AccessTokenResult> {
  return navigator.locks.request(
    `refresh:${session.userId}`,
    async (): Promise<AccessTokenResult> => {
      const stored = requireSession(session);
      const { accessToken, refreshToken, authType, issuer, clientId } = stored;
      if (accessToken !== rejectedToken) return { type: 'success', accessToken };
      if (!refreshToken) return { type: 'missing_refresh_token' };

      let result;
      if (authType === 'oauth') {
        if (!issuer || !clientId) throw new Error('Missing OAuth session details.');
        result = await refreshOAuth(request, issuer, clientId, refreshToken);
      } else {
        result = await refreshLegacy(request, refreshToken);
      }

      return navigator.locks.request(
        CLIENT_SESSIONS_STORE_KEY,
        async (): Promise<AccessTokenResult> => {
          const current = requireSession(session);
          if (current.accessToken !== rejectedToken)
            return { type: 'success', accessToken: current.accessToken };
          if (current.refreshToken !== refreshToken)
            throw new Error('Session credentials changed.');
          if (!('credentials' in result)) return { type: 'failed', ...result };

          updateSessionTokens(session.userId, result.credentials);
          return { type: 'success', accessToken: result.credentials.accessToken };
        }
      );
    }
  );
}

export function refreshAccessToken(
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
