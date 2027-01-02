/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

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

async function readTokenError(
  response: Response
): Promise<(MatrixErrorData & { soft_logout?: boolean }) | undefined> {
  if (response.status !== 401 && response.status !== 403) return undefined;
  return response
    .clone()
    .json()
    .catch(() => undefined);
}

export function getSessionJSONRequest(
  session: Session,
  onFailure?: (failure: TokenFailure) => void
): MatrixRequest {
  const request = getJSONRequest(session.baseUrl);
  return getJSONRequest(session.baseUrl, async (input, init) => {
    const send = async () => {
      init?.signal?.throwIfAborted();
      const token = requireAccessToken(session);
      const headers = new Headers(init?.headers);
      headers.set('Authorization', `Bearer ${token}`);
      const response = await fetch(input, { ...init, headers });
      const error = await readTokenError(response);
      if (error?.errcode === 'M_USER_LOCKED' && sessionStore.getAccessToken(session) === token) {
        onFailure?.('locked');
      }
      return { token, response, error };
    };

    const { token, response, error } = await send();
    if (response.status !== 401 || error?.errcode !== 'M_UNKNOWN_TOKEN') return response;

    init?.signal?.throwIfAborted();
    const result = await resolveTokenFailure(request, session, token, error.soft_logout === true);
    if (result === 'retry') return (await send()).response;
    if (result !== 'expired' && sessionStore.getAccessToken(session) === token) onFailure?.(result);
    return response;
  });
}

export type UploadProgress = {
  loaded: number;
  total: number;
};

export type UploadProgressCallback = (progress: UploadProgress) => void;

type MediaRequest<D extends object, ED = MatrixErrorData> = (
  matrixEndpointStruct: MatrixEndpointStruct,
  abortSignal?: AbortSignal
) => Promise<MatrixResponseResult<D, ED>>;

export function getAuthUploadRequest<D extends object, ED = MatrixErrorData>(
  session: Session,
  onProgress?: UploadProgressCallback
): MediaRequest<D, ED> {
  const request: MediaRequest<D, ED> = (endpoint, signal) =>
    new Promise((resolve, reject) => {
      const { path, body } = endpoint;
      const xhr = new XMLHttpRequest();

      if (body instanceof Blob === false && body instanceof FormData === false) {
        reject(
          TypeError(`Invalid body type. Requires Blob or FormData but received ${typeof body}`)
        );
        return;
      }

      const contentType: string =
        'type' in body && typeof body.type === 'string' ? body.type : 'application/octet-stream';

      let url: URL;

      try {
        const accessToken = requireAccessToken(session);
        url = new URL(path, session.baseUrl);
        xhr.open(endpoint.method, url);
        xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
        xhr.setRequestHeader('Content-Type', contentType);
      } catch (e) {
        reject(e);
        return;
      }

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          onProgress?.({
            loaded: event.loaded,
            total: event.total,
          });
        }
      };

      xhr.onload = () => {
        const respContentType = xhr.getResponseHeader('Content-Type');
        if (respContentType !== 'application/json') {
          reject(
            new TypeError(`Expected JSON response but received "${respContentType || 'unknown'}"`)
          );
          return;
        }

        const jsonResponse = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve([undefined, jsonResponse as D]);
          return;
        }
        resolve([
          {
            status: xhr.status,
            url: url.href,
            data: jsonResponse as ED,
          },
          undefined,
        ]);
      };

      xhr.onerror = () => {
        reject(new Error('Network Error'));
      };

      xhr.onabort = () => {
        reject(new DOMException('The request was aborted!', 'AbortError'));
      };

      xhr.ontimeout = () => {
        reject(new DOMException(`Request timed out after ${xhr.timeout}ms`, 'TimeoutError'));
      };

      xhr.send(body);

      signal?.addEventListener('abort', () => xhr.abort());
    });

  return request;
}
