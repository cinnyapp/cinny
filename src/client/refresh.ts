import { getAuthMetadata, GetAuthMetadataOK } from 'neurone/lib/api/matrix/client/v1/authMetadata';
import { postRefresh, PostRefreshOK } from 'neurone/lib/api/matrix/client/v3/refresh';
import { MatrixErrorData, MatrixRequest, parseMatrixResp } from 'neurone/lib/matrix-request';
import { SessionCredentials } from './sessions';

export type RefreshFailure = { status: number; errcode?: string; softLogout?: boolean };

type RefreshResult = { credentials: SessionCredentials } | RefreshFailure;

async function parseOAuthRefresh(response: Response): Promise<RefreshResult> {
  const data = await response.json().catch(() => undefined);
  if (!response.ok) {
    return {
      status: response.status,
      errcode: data?.errcode ?? data?.error,
      softLogout: data?.soft_logout === true,
    };
  }

  const { access_token: accessToken, refresh_token: refreshToken } = data ?? {};
  const expiresIn = data?.expires_in;
  if (
    typeof accessToken !== 'string' ||
    !accessToken ||
    (refreshToken !== undefined && (typeof refreshToken !== 'string' || !refreshToken)) ||
    (expiresIn !== undefined && (!Number.isFinite(expiresIn) || expiresIn <= 0)) ||
    typeof data.token_type !== 'string' ||
    data.token_type.toLowerCase() !== 'bearer'
  ) {
    throw new Error('The server returned an invalid refresh response.');
  }

  const expiresInMs = expiresIn === undefined ? undefined : expiresIn * 1000;
  return { credentials: { accessToken, refreshToken, expiresInMs } };
}

export async function refreshOAuth(
  request: MatrixRequest,
  issuer: string,
  clientId: string,
  refreshToken: string
): Promise<RefreshResult> {
  const response = await request(getAuthMetadata({}));
  const [, metadata] = await parseMatrixResp<GetAuthMetadataOK>(response);
  if (!issuer || metadata?.issuer !== issuer || !metadata.token_endpoint?.startsWith('https://')) {
    throw new Error('Could not verify the authorization server for this session.');
  }

  const result = await fetch(metadata.token_endpoint, {
    method: 'POST',
    redirect: 'error',
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: clientId,
      refresh_token: refreshToken,
    }),
  });
  return parseOAuthRefresh(result);
}

async function parseLegacyRefresh(response: Response): Promise<RefreshResult> {
  const [error, data] = await parseMatrixResp<
    PostRefreshOK,
    MatrixErrorData & { soft_logout?: boolean }
  >(response);
  if (error) {
    return {
      status: error.status,
      errcode: error.data?.errcode,
      softLogout: error.data?.soft_logout === true,
    };
  }

  const {
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_in_ms: expiresInMs,
  } = data ?? {};
  if (
    typeof accessToken !== 'string' ||
    !accessToken ||
    (refreshToken !== undefined && (typeof refreshToken !== 'string' || !refreshToken)) ||
    (expiresInMs !== undefined && (!Number.isFinite(expiresInMs) || expiresInMs <= 0))
  ) {
    throw new Error('The server returned an invalid refresh response.');
  }

  return { credentials: { accessToken, refreshToken, expiresInMs } };
}

export async function refreshLegacy(
  request: MatrixRequest,
  refreshToken: string
): Promise<RefreshResult> {
  const response = await request(postRefresh({ body: { refresh_token: refreshToken } }));
  return parseLegacyRefresh(response);
}
