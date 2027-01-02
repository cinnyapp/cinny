import React, { FormEventHandler, useCallback, useEffect } from 'react';
import { Box, Button, Chip, Icon, Icons, Input, Spinner, Text } from 'folds';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PostLoginBody } from 'neurone/lib/api/matrix/client/v3/login';
import { LoginFlow } from 'neurone/lib/api/types';
import { GetAuthMetadataOK } from 'neurone/lib/api/matrix/client/v1/authMetadata';
import { authorize } from '../../../../client/oauth/authorization';
import { Session } from '../../../../client/sessions';
import { sessionManager } from '../../../../client/sessionManager';
import { AuthLayout, AuthLogo } from '../../../components/auth-layout';
import { AuthFlowsLoader } from '../../../components/AuthFlowsLoader';
import { OrDivider } from '../../../components/OrDivider';
import { PasswordInput } from '../../../components/password-input';
import { AsyncStatus, useAsyncCallback } from '../../../hooks/useAsyncCallback';
import { AutoDiscoveryInfoProvider } from '../../../hooks/useAutoDiscoveryInfo';
import { useParsedLoginFlows } from '../../../hooks/useParsedLoginFlows';
import { usePathWithOrigin } from '../../../hooks/usePathWithOrigin';
import { useSessions } from '../../../hooks/useSessions';
import { getMxIdLocalPart } from '../../../utils/matrix';
import {
  deleteAfterLoginRedirectPath,
  getAfterLoginRedirectPath,
} from '../../afterLoginRedirectPath';
import { REAUTH_PATH } from '../../paths';
import { getHomePath, getOriginBaseUrl, getRootPath, withSearchParam } from '../../pathUtils';
import { useUnauthThemeManager } from '../../ThemeManager';
import { FieldError } from '../FiledError';
import { SSOLogin } from '../SSOLogin';
import { getReauthSession, reauthenticate } from './reauthUtil';

function OAuthReauth({ session, metadata }: { session: Session; metadata?: GetAuthMetadataOK }) {
  const [state, start] = useAsyncCallback(
    useCallback(async () => {
      if (!metadata || metadata.issuer !== session.issuer) {
        throw new Error('Could not verify the authorization server for this account.');
      }
      const url = await authorize(metadata, session.baseUrl, getOriginBaseUrl(), false, session);
      window.location.assign(url);
    }, [metadata, session])
  );

  return (
    <>
      {state.status === AsyncStatus.Error && (
        <FieldError
          message={state.error instanceof Error ? state.error.message : 'Authorization failed.'}
        />
      )}
      <Button
        variant="Primary"
        size="500"
        disabled={state.status === AsyncStatus.Loading}
        onClick={() => start().catch(() => undefined)}
      >
        {state.status === AsyncStatus.Loading ? (
          <Spinner variant="Primary" fill="Solid" size="200" />
        ) : (
          <Text size="B500">Continue</Text>
        )}
      </Button>
    </>
  );
}

type LegacyReauthProps = {
  session: Session;
  flows: LoginFlow[];
  id: string;
};

function LegacyReauth({ session, flows, id }: LegacyReauthProps) {
  const navigate = useNavigate();
  const { password, sso, token } = useParsedLoginFlows(flows);
  const redirectUrl = usePathWithOrigin(withSearchParam(REAUTH_PATH, { id }));
  const [params] = useSearchParams();
  const loginToken =
    params.get('loginToken') ?? new URLSearchParams(window.location.search).get('loginToken');

  const [state, submit] = useAsyncCallback(
    useCallback(
      async (body: PostLoginBody) => {
        await reauthenticate(session, body);
        sessionManager.select(session.userId);
        const path = getAfterLoginRedirectPath() ?? getHomePath();
        deleteAfterLoginRedirectPath();
        navigate(path, { replace: true });
      },
      [navigate, session]
    )
  );

  useEffect(() => {
    if (!token || !loginToken) return;
    window.history.replaceState(window.history.state, '', redirectUrl);
    submit({ type: 'm.login.token', token: loginToken }).catch(() => undefined);
  }, [token, loginToken, redirectUrl, submit]);

  const handleSubmit: FormEventHandler<HTMLFormElement> = (event) => {
    event.preventDefault();
    const input = new FormData(event.currentTarget).get('passwordInput');
    if (typeof input !== 'string' || !input) return;
    submit({
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user: getMxIdLocalPart(session.userId) ?? session.userId },
      password: input,
    }).catch(() => undefined);
  };

  if (state.status === AsyncStatus.Loading) return <Spinner size="400" />;
  if (!password && !sso) return <FieldError message="Password and SSO login are unavailable." />;

  return (
    <>
      {state.status === AsyncStatus.Error && (
        <FieldError
          message={state.error instanceof Error ? state.error.message : 'Login failed.'}
        />
      )}
      {password && (
        <Box as="form" direction="Column" gap="400" onSubmit={handleSubmit}>
          <Box direction="Column" gap="100">
            <Text as="label" size="L400" priority="300">
              Password
            </Text>
            <PasswordInput name="passwordInput" size="500" variant="Background" outlined required />
          </Box>
          <Button type="submit" variant="Primary" size="500">
            <Text size="B500">Continue</Text>
          </Button>
        </Box>
      )}
      {password && sso && <OrDivider />}
      {sso && (
        <SSOLogin
          providers={sso.identity_providers}
          redirectUrl={redirectUrl}
          action="login"
          saveScreenSpace={!!password}
        />
      )}
    </>
  );
}

export function Reauth() {
  useUnauthThemeManager();
  const navigate = useNavigate();
  const sessions = useSessions();
  const [params] = useSearchParams();
  const id = params.get('id') ?? '';
  const session = getReauthSession(id, sessions);
  const showAccounts = () => navigate(getRootPath(), { replace: true });

  return (
    <AuthLayout
      header={
        <Box grow="Yes" direction="Row" gap="300" alignItems="Center">
          <AuthLogo />
          <Box grow="Yes">
            <Text size="H3">Cinny</Text>
          </Box>
          <Chip
            variant="Surface"
            fill="None"
            radii="Pill"
            before={<Icon src={Icons.ArrowUpDown} size="50" />}
            onClick={showAccounts}
          >
            <Text size="L400">Accounts</Text>
          </Chip>
        </Box>
      }
    >
      <Box direction="Column" gap="500">
        <Text size="H2" priority="400">
          Authenticate
        </Text>
        {session && (
          <Box direction="Column" gap="100">
            <Text as="label" size="L400" priority="300" htmlFor="matrixId">
              Matrix ID
            </Text>
            <Input
              id="matrixId"
              value={session.userId}
              variant="Background"
              size="500"
              outlined
              readOnly
            />
          </Box>
        )}
        {session ? (
          <AutoDiscoveryInfoProvider value={{ 'm.homeserver': { base_url: session.baseUrl } }}>
            <AuthFlowsLoader
              fallback={() => <Spinner size="400" />}
              error={() => <FieldError message="Could not load login options." />}
            >
              {({ loginFlows, authMetadata }) =>
                session.authType === 'oauth' ? (
                  <OAuthReauth session={session} metadata={authMetadata} />
                ) : (
                  <LegacyReauth session={session} id={id} flows={loginFlows.flows ?? []} />
                )
              }
            </AuthFlowsLoader>
          </AutoDiscoveryInfoProvider>
        ) : (
          <>
            <FieldError message="This login request is no longer valid. Choose the account again." />
            <Button variant="Primary" size="500" onClick={showAccounts}>
              <Text size="B500">Choose Account</Text>
            </Button>
          </>
        )}
      </Box>
    </AuthLayout>
  );
}
