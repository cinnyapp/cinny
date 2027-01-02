/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { PostUploadOK } from 'neurone/lib/api/matrix/media/v3/upload';
import { MatrixEndpointStruct } from 'neurone/lib/api/MatrixEndpoint';
import {
  makeRequest,
  MatrixErrorData,
  MatrixRequest,
  MatrixResponseResult,
} from 'neurone/lib/matrix-request';
import { resolveTokenFailure, TokenFailure } from './tokenManager';
import { Session, sessionStore } from './sessions';

export function getJSONRequest(baseUrl: string, fetchFn: typeof fetch = fetch): MatrixRequest {
  const request = makeRequest(fetchFn, baseUrl, {
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
  });

  return request;
}

export function getAuthJSONRequest(baseUrl: string, accessToken: string): MatrixRequest {
  const request = makeRequest(fetch, baseUrl, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
  });

  return request;
}

function requireAccessToken(session: Session): string {
  const accessToken = sessionStore.getAccessToken(session);
  if (!accessToken) throw new Error('Session is no longer available.');
  return accessToken;
}

type TokenError = MatrixErrorData & { soft_logout?: boolean };
type FailureHandler = (failure: TokenFailure) => void;

function waitForRefresh<T>(refresh: Promise<T>, signal?: AbortSignal | null): Promise<T> {
  if (!signal) return refresh;

  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    refresh.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

async function requestWithToken<T>(
  session: Session,
  signal: AbortSignal | null | undefined,
  onFailure: FailureHandler | undefined,
  send: (token: string) => Promise<{ response: T; status?: number; error?: TokenError }>
): Promise<T> {
  const attempt = async () => {
    signal?.throwIfAborted();
    const token = requireAccessToken(session);
    const result = await send(token);
    if (
      (result.status === 401 || result.status === 403) &&
      result.error?.errcode === 'M_USER_LOCKED' &&
      sessionStore.getAccessToken(session) === token
    ) {
      onFailure?.('locked');
    }
    return { ...result, token };
  };

  const { response, token, status, error } = await attempt();
  if (status !== 401 || error?.errcode !== 'M_UNKNOWN_TOKEN') return response;

  signal?.throwIfAborted();
  const request = getJSONRequest(session.baseUrl);
  const refresh = resolveTokenFailure(request, session, token, error.soft_logout === true);
  const result = await waitForRefresh(refresh, signal);
  if (result === 'retry') return (await attempt()).response;
  if (result !== 'expired' && sessionStore.getAccessToken(session) === token) onFailure?.(result);
  return response;
}

async function readTokenError(response: Response): Promise<TokenError | undefined> {
  if (response.status !== 401 && response.status !== 403) return undefined;
  return response
    .clone()
    .json()
    .catch(() => undefined);
}

export function getSessionJSONRequest(session: Session, onFailure?: FailureHandler): MatrixRequest {
  return getJSONRequest(session.baseUrl, (input, init) =>
    requestWithToken(session, init?.signal, onFailure, async (token) => {
      const headers = new Headers(init?.headers);
      headers.set('Authorization', `Bearer ${token}`);
      const response = await fetch(input, { ...init, headers });
      return { response, status: response.status, error: await readTokenError(response) };
    })
  );
}

export type UploadProgress = {
  loaded: number;
  total: number;
};

export type UploadProgressCallback = (progress: UploadProgress) => void;

export type UploadRequest = (
  endpoint: MatrixEndpointStruct,
  signal?: AbortSignal,
  onProgress?: UploadProgressCallback
) => Promise<MatrixResponseResult<PostUploadOK>>;

function sendUpload(
  url: URL,
  endpoint: MatrixEndpointStruct,
  token: string,
  signal?: AbortSignal,
  onProgress?: UploadProgressCallback
): Promise<MatrixResponseResult<PostUploadOK, TokenError>> {
  return new Promise((resolve, reject) => {
    const { body } = endpoint;
    if (!(body instanceof Blob) && !(body instanceof FormData)) {
      reject(TypeError(`Invalid body type. Requires Blob or FormData but received ${typeof body}`));
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open(endpoint.method, url);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    const contentType =
      'type' in body && typeof body.type === 'string' ? body.type : 'application/octet-stream';
    xhr.setRequestHeader('Content-Type', contentType);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.({ loaded: event.loaded, total: event.total });
    };

    xhr.onload = () => {
      const type = xhr.getResponseHeader('Content-Type');
      if (type?.split(';')[0].trim().toLowerCase() !== 'application/json') {
        reject(new TypeError(`Expected JSON response but received "${type || 'unknown'}"`));
        return;
      }

      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) resolve([undefined, data]);
        else resolve([{ status: xhr.status, url: url.href, data }, undefined]);
      } catch (error) {
        reject(error);
      }
    };

    xhr.onerror = () => reject(new Error('Network Error'));
    xhr.onabort = () => reject(new DOMException('The request was aborted!', 'AbortError'));
    xhr.ontimeout = () =>
      reject(new DOMException(`Request timed out after ${xhr.timeout}ms`, 'TimeoutError'));

    const abort = () => xhr.abort();
    xhr.onloadend = () => signal?.removeEventListener('abort', abort);
    xhr.send(body);
    signal?.addEventListener('abort', abort);
  });
}

export function getAuthUploadRequest(session: Session, onFailure: FailureHandler): UploadRequest {
  return (endpoint, signal, onProgress) =>
    requestWithToken(session, signal, onFailure, async (token) => {
      const url = new URL(endpoint.path, session.baseUrl);
      const response = await sendUpload(url, endpoint, token, signal, onProgress);
      const [error] = response;
      return { response, status: error?.status, error: error?.data };
    });
}
