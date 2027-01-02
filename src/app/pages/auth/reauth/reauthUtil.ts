import { PostLoginBody } from 'neurone/lib/api/matrix/client/v3/login';
import { postLogout } from 'neurone/lib/api/matrix/client/v3/logout';
import { getAuthJSONRequest } from '../../../../client/request';
import { login, LoginError } from '../login/loginUtil';
import { Session, sessionStore } from '../../../../client/sessions';
import { withSearchParam } from '../../pathUtils';

const REAUTH_KEY = 'login-reauth';

export function startReauthentication(path: string, session: Session): string {
  const id = crypto.randomUUID();
  const { userId, deviceId, baseUrl } = session;
  sessionStorage.setItem(REAUTH_KEY, JSON.stringify({ id, userId, deviceId, baseUrl }));
  return withSearchParam(path, { id });
}

export function getReauthSession(id: string, sessions: Session[]): Session | undefined {
  const stored = sessionStorage.getItem(REAUTH_KEY);
  if (!stored) return undefined;
  const pending = JSON.parse(stored);
  if (pending.id !== id) return undefined;
  return sessions.find(
    (session) =>
      session.expired &&
      session.userId === pending.userId &&
      session.deviceId === pending.deviceId &&
      session.baseUrl === pending.baseUrl
  );
}

export async function reauthenticate(session: Session, body: PostLoginBody): Promise<void> {
  const { baseUrl, deviceId, userId } = session;
  const [error, data] = await login(baseUrl, { ...body, device_id: deviceId });
  if (error === LoginError.RateLimited) throw new Error('Too many attempts. Try again later.');
  if (error === LoginError.UserDeactivated) throw new Error('This account has been deactivated.');
  if (error === LoginError.Forbidden) {
    throw new Error(
      body.type === 'm.login.password' ? 'Invalid password.' : 'Invalid login token.'
    );
  }
  if (error) throw new Error('Login failed. Please try again.');

  const { response } = data;
  if (typeof response?.access_token !== 'string' || !response.access_token) {
    throw new Error('The server did not return an access token.');
  }

  const restored =
    response.device_id === deviceId &&
    (await sessionStore.restoreExpired(userId, {
      userId: response.user_id,
      deviceId,
      baseUrl,
      accessToken: response.access_token,
      refreshToken: response.refresh_token,
      expiresInMs: response.expires_in_ms,
    }));
  if (restored) {
    sessionStorage.removeItem(REAUTH_KEY);
    return;
  }

  const request = getAuthJSONRequest(baseUrl, response.access_token);
  const cleanup = await request(postLogout({}));
  if (!cleanup.ok) throw new Error('Could not revoke the new session.');
  throw new Error(
    `Could not restore the expired session for ${userId}. Use the same account to login.`
  );
}
