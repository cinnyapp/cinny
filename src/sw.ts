/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

/// <reference lib="WebWorker" />

import type { SessionInfo, SessionRequest } from './sw.types';

declare const self: ServiceWorkerGlobalScope;

let requestId = 0;

const pendingSessionRequests = new Map<number, (clientId: string, session?: SessionInfo) => void>();

async function requestSession(
  clientId: string,
  origin: string,
  rejected?: SessionRequest['rejected']
): Promise<SessionInfo | undefined> {
  const client = await self.clients.get(clientId);
  if (!client) return undefined;

  requestId += 1;
  const id = requestId;
  const message: SessionRequest = {
    type: 'session-request',
    id,
    origin,
    rejected,
  };
  return new Promise((resolve) => {
    const timeout = setTimeout(
      () => {
        pendingSessionRequests.delete(id);
        resolve(undefined);
      },
      rejected ? 30000 : 3000
    );

    pendingSessionRequests.set(id, (sourceId, session) => {
      if (sourceId !== clientId) return;
      clearTimeout(timeout);
      pendingSessionRequests.delete(id);
      resolve(session);
    });
    client.postMessage(message);
  });
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event: ExtendableEvent) => {
  event.waitUntil(
    (async () => {
      await self.clients.claim();
    })()
  );
});

/**
 * Receive session updates from clients
 */
self.addEventListener('message', (event: ExtendableMessageEvent) => {
  const client = event.source as Client | null;
  if (!client) return;

  const { type, id, userId, deviceId, baseUrl, accessToken } = event.data ?? {};
  if (type !== 'session-request') return;
  const session = accessToken ? { userId, deviceId, baseUrl, accessToken } : undefined;
  pendingSessionRequests.get(id)?.(client.id, session);
});

const MEDIA_PATHS = ['/_matrix/client/v1/media/download', '/_matrix/client/v1/media/thumbnail'];

function mediaPath(url: string): boolean {
  try {
    const { pathname } = new URL(url);
    return MEDIA_PATHS.some((p) => pathname.startsWith(p));
  } catch {
    return false;
  }
}

function validMediaRequest(url: string, baseUrl: string): boolean {
  return MEDIA_PATHS.some((p) => {
    const validUrl = new URL(p, baseUrl);
    return url.startsWith(validUrl.href);
  });
}

function fetchConfig(token: string): RequestInit {
  return {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    cache: 'default',
  };
}

async function fetchMedia(request: Request, clientId: string): Promise<Response> {
  const { url } = request;
  const { origin } = new URL(url);
  const session = await requestSession(clientId, origin);
  if (!session || !validMediaRequest(url, session.baseUrl)) return fetch(request);
  if (!session.userId || !session.deviceId) return fetch(url, fetchConfig(session.accessToken));

  const send = async (current: SessionInfo) => {
    const response = await fetch(url, fetchConfig(current.accessToken));
    if (response.status !== 401 && response.status !== 403) return { response };

    const error = await response
      .clone()
      .json()
      .catch(() => undefined);
    if (error?.errcode === 'M_USER_LOCKED') {
      await requestSession(clientId, origin, { ...current, error: 'M_USER_LOCKED' });
    }
    return { response, error };
  };

  const { response, error } = await send(session);
  if (response.status !== 401 || error?.errcode !== 'M_UNKNOWN_TOKEN') return response;

  const next = await requestSession(clientId, origin, {
    ...session,
    error: 'M_UNKNOWN_TOKEN',
    softLogout: error.soft_logout === true,
  });
  if (
    !next ||
    next.userId !== session.userId ||
    next.deviceId !== session.deviceId ||
    next.baseUrl !== session.baseUrl
  ) {
    return response;
  }
  return (await send(next)).response;
}

self.addEventListener('fetch', (event: FetchEvent) => {
  const { request, clientId } = event;
  if (!clientId || request.method !== 'GET' || !mediaPath(request.url)) return;
  event.respondWith(fetchMedia(request, clientId));
});
