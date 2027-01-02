/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { useMemo, useState } from 'react';
import { Box, Chip, Text, color, config } from 'folds';
import { Link, useSearchParams } from 'react-router-dom';
import { LoginFlow } from 'neurone/lib/api/types';
import { useAuthFlows } from '../../../hooks/useAuthFlows';
import { useAuthServer } from '../../../hooks/useAuthServer';
import { useParsedLoginFlows } from '../../../hooks/useParsedLoginFlows';
import { PasswordLoginForm } from './PasswordLoginForm';
import { SSOLogin } from '../SSOLogin';
import { TokenLogin } from './TokenLogin';
import { OrDivider } from '../../../components/OrDivider';
import { getLoginPath, getRegisterPath, withSearchParam } from '../../pathUtils';
import { usePathWithOrigin } from '../../../hooks/usePathWithOrigin';
import { LoginPathSearchParams } from '../../paths';
import { useClientConfig } from '../../../hooks/useClientConfig';
import { OAuth, supportsOAuth } from '../OAuth';

const getLoginTokenSearchParam = () => {
  // when using hasRouter query params in existing route
  // gets ignored by react-router, so we need to read it ourself
  // we only need to read loginToken as it's the only param that
  // is provided by external entity. example: SSO login
  const parmas = new URLSearchParams(window.location.search);
  const loginToken = parmas.get('loginToken');
  return loginToken ?? undefined;
};

const useLoginSearchParams = (searchParams: URLSearchParams): LoginPathSearchParams =>
  useMemo(
    () => ({
      username: searchParams.get('username') ?? undefined,
      email: searchParams.get('email') ?? undefined,
      loginToken: searchParams.get('loginToken') ?? undefined,
    }),
    [searchParams]
  );

const LOGIN_METHODS = ['OAuth', 'Legacy'] as const;
type LoginMethod = (typeof LOGIN_METHODS)[number];

const FALLBACK_FLOW: LoginFlow[] = [];

export function Login() {
  const server = useAuthServer();
  const { hashRouter } = useClientConfig();
  const { loginFlows, authMetadata } = useAuthFlows();
  const [searchParams] = useSearchParams();
  const loginSearchParams = useLoginSearchParams(searchParams);
  const ssoRedirectUrl = usePathWithOrigin(getLoginPath(server));
  const loginTokenForHashRouter = getLoginTokenSearchParam();
  const absoluteLoginPath = usePathWithOrigin(getLoginPath(server));

  if (hashRouter?.enabled && loginTokenForHashRouter) {
    window.location.replace(
      withSearchParam(absoluteLoginPath, {
        loginToken: loginTokenForHashRouter,
      })
    );
  }

  const parsedFlows = useParsedLoginFlows(loginFlows.flows ?? FALLBACK_FLOW);
  const hasLegacy = parsedFlows.password || parsedFlows.sso;
  const [loginMethod, setLoginMethod] = useState<LoginMethod>(
    hasLegacy && !supportsOAuth ? 'Legacy' : 'OAuth'
  );
  const showOAuth = authMetadata && loginMethod === 'OAuth';

  return (
    <Box direction="Column" gap="500">
      <Box alignItems="Center" justifyContent="SpaceBetween" gap="200">
        <Text size="H2" priority="400">
          Login
        </Text>
        {authMetadata && hasLegacy && (
          <Box
            role="group"
            aria-label="Login method"
            style={{
              backgroundColor: color.Background.Container,
              borderRadius: config.radii.Pill,
            }}
          >
            {LOGIN_METHODS.map((method) => {
              const selected = loginMethod === method;
              return (
                <Chip
                  key={method}
                  size="400"
                  radii="Pill"
                  variant={selected ? 'Primary' : 'SurfaceVariant'}
                  fill={selected ? 'Soft' : 'None'}
                  aria-pressed={selected}
                  onClick={() => setLoginMethod(method)}
                >
                  <Text size="L400">{method}</Text>
                </Chip>
              );
            })}
          </Box>
        )}
      </Box>
      {parsedFlows.token && loginSearchParams.loginToken && (
        <TokenLogin token={loginSearchParams.loginToken} />
      )}

      {showOAuth && <OAuth authMetadata={authMetadata} hasLegacyLogin={!!hasLegacy} />}
      {!showOAuth && (
        <>
          {parsedFlows.password && (
            <>
              <PasswordLoginForm
                defaultUsername={loginSearchParams.username}
                defaultEmail={loginSearchParams.email}
              />
              <span data-spacing-node />
              {parsedFlows.sso && <OrDivider />}
            </>
          )}
          {parsedFlows.sso && (
            <>
              <SSOLogin
                providers={parsedFlows.sso.identity_providers}
                redirectUrl={ssoRedirectUrl}
                action="login"
                saveScreenSpace={parsedFlows.password !== undefined}
              />
              <span data-spacing-node />
            </>
          )}
          {!hasLegacy && (
            <>
              <Text style={{ color: color.Critical.Main }}>
                {`This client does not support login on "${server}" homeserver. Password and SSO based login method not found.`}
              </Text>
              <span data-spacing-node />
            </>
          )}
        </>
      )}
      <Text size="T300" align="Center">
        Do not have an account? <Link to={getRegisterPath(server)}>Register</Link>
      </Text>
    </Box>
  );
}
