/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { Box, Button, Spinner, Text } from 'folds';
import { GetAuthMetadataOK } from 'neurone/lib/api/matrix/client/v1/authMetadata';
import React, { useCallback } from 'react';
import { authorize } from '../../../client/oauth/authorization';
import { useAutoDiscoveryInfo } from '../../hooks/useAutoDiscoveryInfo';
import { AsyncStatus, useAsyncCallback } from '../../hooks/useAsyncCallback';
import { getOriginBaseUrl } from '../pathUtils';
import { FieldError } from './FiledError';

type OAuthProps = {
  authMetadata: GetAuthMetadataOK;
  createAccount?: boolean;
};
export function OAuth({ authMetadata, createAccount }: OAuthProps) {
  const baseUrl = useAutoDiscoveryInfo()['m.homeserver'].base_url;
  const [state, start] = useAsyncCallback(
    useCallback(async () => {
      const url = await authorize(authMetadata, baseUrl, getOriginBaseUrl(), createAccount);
      window.location.assign(url);
    }, [authMetadata, baseUrl, createAccount])
  );
  const loading = state.status === AsyncStatus.Loading;

  return (
    <Box direction="Column" gap="300">
      {state.status === AsyncStatus.Error && (
        <FieldError
          message={state.error instanceof Error ? state.error.message : 'Authorization failed.'}
        />
      )}
      <Button
        disabled={loading}
        onClick={() => start().catch(() => undefined)}
        size="500"
        variant="Primary"
        fill="Solid"
      >
        {loading ? (
          <Spinner variant="Primary" fill="Solid" size="200" />
        ) : (
          <Text align="Center" size="B500" truncate>
            Continue
          </Text>
        )}
      </Button>
    </Box>
  );
}

export function OAuthResetPassword({ authMetadata }: Pick<OAuthProps, 'authMetadata'>) {
  const url = authMetadata.account_management_uri;
  if (!url?.startsWith('https://')) return null;

  return (
    <Button onClick={() => window.location.assign(url)} size="500" variant="Primary" fill="Solid">
      <Text align="Center" size="B500" truncate>
        Continue
      </Text>
    </Button>
  );
}
