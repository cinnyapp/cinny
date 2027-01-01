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
import { registerClient } from '../../../client/oauth/registration';
import { AsyncStatus, useAsyncCallback } from '../../hooks/useAsyncCallback';
import { getOriginBaseUrl } from '../pathUtils';
import { FieldError } from './FiledError';

type OAuthProps = {
  authMetadata: GetAuthMetadataOK;
};
export function OAuth({ authMetadata }: OAuthProps) {
  const [state, register] = useAsyncCallback(
    useCallback(
      () => registerClient(authMetadata.registration_endpoint, getOriginBaseUrl()),
      [authMetadata.registration_endpoint]
    )
  );
  const loading = state.status === AsyncStatus.Loading;

  return (
    <Box direction="Column" gap="300">
      {state.status === AsyncStatus.Error && (
        <FieldError
          message={
            state.error instanceof Error ? state.error.message : 'Client registration failed.'
          }
        />
      )}
      <Button
        disabled={loading}
        onClick={() => register().catch(() => undefined)}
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
