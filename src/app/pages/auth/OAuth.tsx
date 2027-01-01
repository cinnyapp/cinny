/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { Box, Button, Text } from 'folds';
import { GetAuthMetadataOK } from 'neurone/lib/api/matrix/client/v1/authMetadata';
import React, { useCallback } from 'react';
import { useAutoDiscoveryInfo } from '../../hooks/useAutoDiscoveryInfo';

type OAuthProps = {
  authMetadata: GetAuthMetadataOK;
  redirectUrl: string;
};
export function OAuth({ authMetadata, redirectUrl }: OAuthProps) {
  const discovery = useAutoDiscoveryInfo();
  const baseUrl = discovery['m.homeserver'].base_url;

  const handleContinue = useCallback(async () => {
    const registrationEndpoint = authMetadata.registration_endpoint;

    const clientUri = window.location.origin;

    const registrationPayload = {
      application_type: 'web',
      client_name: 'Cinny',
      client_uri: clientUri,
      grant_types: ['authorization_code', 'refresh_token'],
      redirect_uris: [redirectUrl],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    };

    const response = await fetch(registrationEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(registrationPayload),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Client registration failed (${response.status}): ${errorBody}`);
    }

    const registrationResult = await response.json();

    const clientId = registrationResult.client_id;

    if (!clientId) {
      throw new Error('Server did not return a client_id');
    }
  }, [authMetadata, redirectUrl]);

  return (
    <Box justifyContent="Center" gap="600" wrap="Wrap">
      <Button
        style={{ width: '100%' }}
        onClick={handleContinue}
        size="500"
        variant="Primary"
        fill="Solid"
      >
        <Text align="Center" size="B500" truncate>
          Continue
        </Text>
      </Button>
    </Box>
  );
}
