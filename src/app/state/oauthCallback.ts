import { atom } from 'jotai';
import { handleOAuthCallback } from '../../client/oauth/callback';
import { revokeToken } from '../../client/oauth/revocation';
import { sessionManager } from '../../client/sessionManager';
import { sessionStore } from '../../client/sessions';
import {
  deleteAfterLoginRedirectPath,
  getAfterLoginRedirectPath,
} from '../pages/afterLoginRedirectPath';
import { getHomePath, getOriginBaseUrl, withOriginBaseUrl } from '../pages/pathUtils';

type CallbackState =
  | { status: 'idle' | 'loading' | 'success' }
  | { status: 'error'; message: string };

const callbackStateAtom = atom<CallbackState>({ status: 'idle' });

export const oauthCallbackAtom = atom(
  (get) => get(callbackStateAtom),
  async (get, set, params: URLSearchParams, baseUrl: string) => {
    if (get(callbackStateAtom).status !== 'idle') return;
    set(callbackStateAtom, { status: 'loading' });

    try {
      const result = await handleOAuthCallback(getOriginBaseUrl(), params);
      const { revocationEndpoint, reauthUserId, ...session } = result;
      const added = reauthUserId
        ? await sessionStore.restoreExpired(reauthUserId, session)
        : await sessionStore.add(session);
      if (!added) {
        await revokeToken(revocationEndpoint, session.clientId, session.refreshToken);
        if (reauthUserId) {
          throw new Error(
            `Could not restore the expired session for ${reauthUserId}. Use the same account to login.`
          );
        }
      }

      sessionManager.select(session.userId);
      const path = getAfterLoginRedirectPath() ?? getHomePath();
      deleteAfterLoginRedirectPath();
      window.history.replaceState(window.history.state, '', withOriginBaseUrl(baseUrl, path));
      set(callbackStateAtom, { status: 'success' });
    } catch (error) {
      const message =
        error instanceof Error && error.message ? error.message : 'Login failed.';
      set(callbackStateAtom, { status: 'error', message });
    }
  }
);
