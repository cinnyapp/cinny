/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { ReactNode, useCallback, useEffect, useMemo } from 'react';
import { getLogin, GetLoginOK } from 'neurone/lib/api/matrix/client/v3/login';
import { postRegister } from 'neurone/lib/api/matrix/client/v3/register';
import { MatrixErrorData, parseMatrixResp, printMatrixError } from 'neurone/lib/matrix-request';
import { discoverOAuth } from '../../client/oauth/discovery';
import { AsyncStatus, useAsyncCallback } from '../hooks/useAsyncCallback';
import { useAutoDiscoveryInfo } from '../hooks/useAutoDiscoveryInfo';
import {
  AuthFlows,
  RegisterFlowStatus,
  RegisterFlowsResponse,
  parseRegisterErrResp,
} from '../hooks/useAuthFlows';
import { getJSONRequest } from '../../client/request';
import { AuthResponse } from '../utils/matrix-uia';

type AuthFlowsLoaderProps = {
  fallback?: () => ReactNode;
  error?: (err: unknown) => ReactNode;
  children: (authFlows: AuthFlows) => ReactNode;
};
export function AuthFlowsLoader({ fallback, error, children }: AuthFlowsLoaderProps) {
  const autoDiscoveryInfo = useAutoDiscoveryInfo();
  const baseUrl = autoDiscoveryInfo['m.homeserver'].base_url;

  const requestJSON = useMemo(() => getJSONRequest(baseUrl), [baseUrl]);

  const [state, load] = useAsyncCallback(
    useCallback(async () => {
      const [login, register, metadata] = await Promise.allSettled([
        requestJSON(getLogin({})).then(parseMatrixResp<GetLoginOK>),
        requestJSON(postRegister({})).then(
          parseMatrixResp<undefined, AuthResponse | MatrixErrorData>
        ),
        discoverOAuth(requestJSON),
      ]);

      const authMetadata = metadata.status === 'fulfilled' ? metadata.value : undefined;
      const [loginError, loginFlows] = login.status === 'fulfilled' ? login.value : [];
      if (!authMetadata && !loginFlows) {
        if (loginError) {
          throw new Error(`Failed to load auth flow! ${printMatrixError(loginError)}`);
        }
        throw new Error('Missing auth flow!');
      }

      const [registerError] = register.status === 'fulfilled' ? register.value : [];
      const registerFlows: RegisterFlowsResponse = registerError
        ? parseRegisterErrResp(registerError)
        : { status: RegisterFlowStatus.InvalidRequest };

      return { loginFlows: loginFlows ?? { flows: [] }, registerFlows, authMetadata };
    }, [requestJSON])
  );

  useEffect(() => {
    load();
  }, [load]);

  if (state.status === AsyncStatus.Idle || state.status === AsyncStatus.Loading) {
    return fallback?.();
  }

  if (state.status === AsyncStatus.Error) {
    return error?.(state.error);
  }

  return children(state.data);
}
