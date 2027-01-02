/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Avatar, Badge, Box, Button, config, Icon, Icons, Text } from 'folds';
import { Link, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { AuthLayout, AuthLogo } from '../components/auth-layout';
import { SequenceCard } from '../components/sequence-card';
import { SettingTile } from '../components/setting-tile';
import {
  getAppPathFromHref,
  getHomePath,
  getLoginPath,
  getOriginBaseUrl,
  getRegisterPath,
  getRootPath,
} from './pathUtils';
import { startReauthentication } from './auth/reauth/reauthUtil';
import { REAUTH_PATH } from './paths';
import { getMxIdLocalPart, getMxIdServer } from '../utils/matrix';
import { UserAvatar } from '../components/user-avatar';
import { SessionContextProvider, useActiveSession, useSessions } from '../hooks/useSessions';
import { useUnauthThemeManager } from './ThemeManager';
import { sessionManager } from '../../client/sessionManager';
import { useClientConfig } from '../hooks/useClientConfig';
import {
  deleteAfterLoginRedirectPath,
  getAfterLoginRedirectPath,
  setAfterLoginRedirectPath,
} from './afterLoginRedirectPath';
import { getLastActiveUserId, Session, setLastActiveUserId } from '../../client/sessions';
import { OrDivider } from '../components/OrDivider';
import { getSessionJSONRequest } from '../../client/request';
import { useUserProfileRequest } from '../hooks/useUserProfile';
import { mxcToHttp } from '../../client/mxcToHttp';
import { useSessionRequest } from '../hooks/sw/useSessionRequest';
import { useDocumentVisibilityChange } from '../hooks/useDocumentVisibilityChange';
import { useDocumentFocusChange } from '../hooks/useDocumentFocusChange';
import { SplashScreen } from '../components/splash-screen';

function AccountCard({ session }: { session: Session }) {
  const { userId } = session;
  const navigate = useNavigate();
  const lastUserId = getLastActiveUserId();

  const request = useMemo(() => getSessionJSONRequest(session), [session]);

  const profile = useUserProfileRequest(userId, request);

  const username = getMxIdLocalPart(userId) ?? userId;
  const server = getMxIdServer(userId) ?? userId;

  const displayName = profile?.displayName ?? username;
  const avatarUrl = profile?.avatarUrl
    ? mxcToHttp(session.baseUrl, profile.avatarUrl, true).thumbnail({
        width: 96,
        height: 96,
        method: 'crop',
      })
    : undefined;

  const handleClick = () => {
    if (session.expired) {
      navigate(startReauthentication(REAUTH_PATH, session));
      return;
    }
    sessionManager.select(userId);
    const path = getAfterLoginRedirectPath();
    if (path) deleteAfterLoginRedirectPath();
    navigate(path ?? getHomePath());
  };

  return (
    <SequenceCard
      direction="Column"
      style={{ padding: `${config.space.S300} ${config.space.S400}` }}
      variant="SurfaceVariant"
      alignItems="Stretch"
      as="button"
      type="button"
      onClick={handleClick}
    >
      <SettingTile
        before={
          <Avatar size="300" radii="400">
            <UserAvatar
              userId={userId}
              src={avatarUrl}
              alt={userId}
              renderFallback={() => <Icon size="200" src={Icons.User} filled />}
            />
          </Avatar>
        }
      >
        <Box grow="Yes" direction="Column">
          <Box gap="200" justifyContent="SpaceBetween" alignItems="Center">
            <Text truncate>
              <b>{displayName}</b>
            </Text>
            {(session.expired || lastUserId === userId) && (
              <Badge variant="Primary" fill="Soft" outlined radii="300">
                <Text as="span" size="L400">
                  {session.expired ? 'Expired' : 'Last used'}
                </Text>
              </Badge>
            )}
          </Box>
          <Box gap="200" justifyContent="SpaceBetween">
            <Text size="T200" truncate>
              {username}
            </Text>
            <Text size="L400" truncate>
              {server}
            </Text>
          </Box>
        </Box>
      </SettingTile>
    </SequenceCard>
  );
}

export function AccountSelector() {
  useUnauthThemeManager();
  const navigate = useNavigate();

  const sessions = useSessions();
  useSessionRequest(sessions);

  if (sessions.length === 0) {
    return <Navigate to={getLoginPath()} replace />;
  }

  return (
    <AuthLayout>
      <Box style={{ position: 'relative' }} direction="Column" gap="500">
        <span data-spacing-node />
        <Box direction="Column" gap="400" alignItems="Center">
          <AuthLogo large />
          <Box direction="Column" gap="100" alignItems="Center">
            <Text size="H3" priority="400" align="Center">
              Welcome to Cinny
            </Text>
            <Text size="T300" priority="400" align="Center">
              Choose an account to continue.
            </Text>
          </Box>
        </Box>
        <span data-spacing-node />
        <Box direction="Column" gap="100">
          <Text size="L400" priority="400">
            Accounts
          </Text>
          {sessions.map((session) => (
            <AccountCard key={session.userId} session={session} />
          ))}
        </Box>
        <OrDivider />
        <Box direction="Column" gap="300">
          <Button
            type="button"
            variant="Primary"
            size="500"
            before={<Icon size="400" src={Icons.Plus} />}
            onClick={() => navigate(getLoginPath())}
          >
            <Text as="span" size="B500">
              Add Account
            </Text>
          </Button>
        </Box>
        <span data-spacing-node />
        <Text size="T300" align="Center">
          Do not have an account? <Link to={getRegisterPath()}>Register</Link>
        </Text>
      </Box>
    </AuthLayout>
  );
}

export function ClientAccountSelector() {
  const { hashRouter } = useClientConfig();
  const sessions = useSessions();
  const state = useActiveSession();
  const [started, setStarted] = useState(false);
  const userId = state.status === 'active' ? state.session.userId : undefined;
  useSessionRequest(sessions, userId);

  useEffect(() => {
    sessionManager.restore();
    setStarted(true);
    return () => {
      sessionManager.deactivate();
    };
  }, []);

  const handleVisibility = useCallback(
    (visible: boolean) => {
      if (visible && userId) setLastActiveUserId(userId);
    },
    [userId]
  );

  useDocumentVisibilityChange(handleVisibility);
  useDocumentFocusChange(handleVisibility);

  if (!started || state.status === 'opening') return <SplashScreen />;

  if (state.status === 'locked') {
    return (
      <AuthLayout>
        <Box direction="Column" gap="400">
          <Text>Account locked</Text>
          <Link to={getRootPath()}>Choose another account</Link>
        </Box>
      </AuthLayout>
    );
  }

  if (state.status === 'cleanup-failed') {
    return (
      <AuthLayout>
        <Box direction="Column" gap="400">
          <Text>Could not close the previous account. Reload Cinny to continue.</Text>
          <Button onClick={() => window.location.reload()}>
            <Text as="span" size="B500">
              Reload
            </Text>
          </Button>
        </Box>
      </AuthLayout>
    );
  }

  if (state.status === 'blocked') {
    const retry = () => {
      sessionManager.activate(state.userId);
    };

    return (
      <AuthLayout>
        <Box direction="Column" gap="400">
          <Text>Could not open this account. Close the other tab and try again.</Text>
          <Button onClick={retry}>
            <Text as="span" size="B500">
              Retry
            </Text>
          </Button>
          <Link to={getRootPath()}>Choose another account</Link>
        </Box>
      </AuthLayout>
    );
  }

  if (state.status === 'inactive') {
    if (sessions.length === 0) {
      const path = getAppPathFromHref(getOriginBaseUrl(hashRouter), window.location.href);
      if (path) setAfterLoginRedirectPath(path);
      return <Navigate to={getLoginPath()} replace />;
    }

    return <Navigate to={getRootPath()} replace />;
  }

  return (
    <SessionContextProvider key={state.session.userId} value={state.session}>
      <Outlet />
    </SessionContextProvider>
  );
}
