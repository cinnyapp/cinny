import { getWhoami, GetWhoamiOK } from 'neurone/lib/api/matrix/client/v3/account';
import { parseMatrixResp } from 'neurone/lib/matrix-request';
import { getAuthJSONRequest } from '../request';
import { revokeToken } from './revocation';
import { PENDING_OAUTH_KEY, PendingOAuth } from './authorization';

type OAuthTokens = {
  accessToken: string;
  refreshToken: string;
  expiresInMs: number;
};

type OAuthCallbackResult = OAuthTokens & {
  authType: 'oauth';
  reauthUserId?: string;
  revocationEndpoint: string;
  userId: string;
  baseUrl: string;
  deviceId: string;
  clientId: string;
  issuer: string;
};

async function exchangeCode(
  pending: PendingOAuth,
  code: string,
  redirectUri: string
): Promise<OAuthTokens> {
  const { tokenEndpoint, clientId, verifier } = pending;
  if (!tokenEndpoint?.startsWith('https://')) {
    throw new Error('Invalid token endpoint. Please sign in again.');
  }

  const response = await fetch(tokenEndpoint, {
    method: 'POST',
    redirect: 'error',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: clientId,
      redirect_uri: redirectUri,
      code,
      code_verifier: verifier,
    }),
  });

  const result = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw new Error(
      result?.error_description ||
        result?.error ||
        `Token exchange failed (HTTP ${response.status}).`
    );
  }
  const {
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_in: expiresIn,
    token_type: tokenType,
  } = result ?? {};
  if (
    typeof tokenType !== 'string' ||
    tokenType.toLowerCase() !== 'bearer' ||
    typeof accessToken !== 'string' ||
    !accessToken ||
    typeof refreshToken !== 'string' ||
    !refreshToken ||
    !Number.isFinite(expiresIn) ||
    expiresIn <= 0
  ) {
    throw new Error('The server returned an invalid token response.');
  }

  return { accessToken, refreshToken, expiresInMs: expiresIn * 1000 };
}

export function getOAuthCallbackParams(redirectUri: string): URLSearchParams | undefined {
  const { hash, href } = window.location;
  if (!hash || hash.startsWith('#/') || href.split('#')[0] !== redirectUri) return undefined;

  const params = new URLSearchParams(hash.slice(1));
  return params.has('code') || params.has('error') ? params : undefined;
}

export async function handleOAuthCallback(
  redirectUri: string,
  params: URLSearchParams
): Promise<OAuthCallbackResult> {
  window.history.replaceState(window.history.state, '', redirectUri);
  const stored = sessionStorage.getItem(PENDING_OAUTH_KEY);
  const pending: PendingOAuth | null = stored ? JSON.parse(stored) : null;
  const state = params.get('state');
  if (!pending || !state || params.getAll('state').length !== 1 || pending.state !== state) {
    throw new Error('This sign-in request does not match the one started in this tab.');
  }

  sessionStorage.removeItem(PENDING_OAUTH_KEY);
  if (!Number.isFinite(pending.expiresAt) || pending.expiresAt <= Date.now()) {
    throw new Error('This sign-in request expired. Please sign in again.');
  }
  const { issuer, baseUrl, deviceId, clientId } = pending;
  if (params.getAll('iss').length > 1 || (params.has('iss') && params.get('iss') !== issuer)) {
    throw new Error('The authorization server does not match the one used to start sign-in.');
  }
  if (params.has('error')) {
    throw new Error(params.get('error_description') || params.get('error') || 'Sign-in failed.');
  }

  const code = params.get('code');
  if (!code || params.getAll('code').length !== 1) {
    throw new Error('Invalid authorization code.');
  }

  const tokens = await exchangeCode(pending, code, redirectUri);
  const request = getAuthJSONRequest(baseUrl, tokens.accessToken);
  let userId: string;
  try {
    const [error, account] = await parseMatrixResp<GetWhoamiOK>(await request(getWhoami({})));
    if (error || typeof account?.user_id !== 'string' || !account.user_id) {
      throw new Error(error?.data.error || 'Could not verify your Matrix account.');
    }
    if (
      (pending.reauthUserId || account.device_id !== undefined) &&
      account.device_id !== deviceId
    ) {
      throw new Error('The server returned a different device ID.');
    }
    userId = account.user_id;
  } catch (error) {
    if (pending.reauthUserId) {
      await revokeToken(pending.revocationEndpoint, clientId, tokens.refreshToken);
    }
    throw error;
  }

  return {
    authType: 'oauth',
    userId,
    reauthUserId: pending.reauthUserId,
    baseUrl,
    deviceId,
    clientId,
    issuer,
    revocationEndpoint: pending.revocationEndpoint,
    ...tokens,
  };
}
