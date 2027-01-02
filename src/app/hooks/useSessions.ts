/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { createContext, useContext } from 'react';
import { sessionManager } from '../../client/sessionManager';
import { Session, sessionStore } from '../../client/sessions';
import { useObservableValue } from './useObservableValue';

export const useActiveSession = () => useObservableValue(sessionManager.activeSession);

export const useSessions = () => useObservableValue(sessionStore.sessions);

const SessionContext = createContext<Session | null>(null);
export const SessionContextProvider = SessionContext.Provider;

export const useSession = () => {
  const session = useContext(SessionContext);

  if (!session) {
    throw new Error('Session is not provided!');
  }

  return session;
};
