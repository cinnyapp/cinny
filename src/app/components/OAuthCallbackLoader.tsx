import React, { ReactNode, useEffect } from 'react';
import { Box, Button, Text } from 'folds';
import { useAtom } from 'jotai';
import { getOAuthCallbackParams } from '../../client/oauth/callback';
import { useClientConfig } from '../hooks/useClientConfig';
import { getLoginPath, getOriginBaseUrl, withOriginBaseUrl } from '../pages/pathUtils';
import { useUnauthThemeManager } from '../pages/ThemeManager';
import { oauthCallbackAtom } from '../state/oauthCallback';
import { SplashScreen } from './splash-screen';

function OAuthCallbackSplash(props: React.ComponentProps<typeof SplashScreen>) {
  useUnauthThemeManager();
  return <SplashScreen {...props} />;
}

type OAuthCallbackLoaderProps = {
  children: () => ReactNode;
};

export function OAuthCallbackLoader({ children }: OAuthCallbackLoaderProps) {
  const { hashRouter } = useClientConfig();
  const [state, complete] = useAtom(oauthCallbackAtom);
  const baseUrl = getOriginBaseUrl(hashRouter);
  const params = state.status === 'idle' ? getOAuthCallbackParams(getOriginBaseUrl()) : undefined;

  useEffect(() => {
    if (params) complete(params, baseUrl);
  }, [params, complete, baseUrl]);

  if (params || state.status === 'loading') {
    return <OAuthCallbackSplash footer={<Text>Logging in…</Text>} />;
  }

  if (state.status === 'error') {
    return (
      <OAuthCallbackSplash>
        <Box grow="Yes" direction="Column" alignItems="Center" justifyContent="Center" gap="400">
          <Text size="H2">Login failed</Text>
          <Text>{state.message}</Text>
          <Button
            onClick={() => window.location.replace(withOriginBaseUrl(baseUrl, getLoginPath()))}
          >
            Back to login
          </Button>
        </Box>
      </OAuthCallbackSplash>
    );
  }

  return children();
}
