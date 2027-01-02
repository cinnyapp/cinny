/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { postLogout } from 'neurone/lib/api/matrix/client/v3/logout';
import { parseMatrixResp, printMatrixError } from 'neurone/lib/matrix-request';
import { getSessionMetadata } from './oauth/discovery';
import { revokeToken } from './oauth/revocation';
import { getJSONRequest, getSessionJSONRequest } from './request';
import { Session } from './sessions';
import { withRefreshLock } from './tokenManager';

export async function logout(session: Session): Promise<void> {
  if (session.authType === 'oauth') {
    const request = getJSONRequest(session.baseUrl);
    const metadata = await getSessionMetadata(request, session.issuer);
    await withRefreshLock(session, async (stored) => {
      if (!stored.refreshToken || !stored.clientId || stored.issuer !== metadata.issuer) {
        throw new Error('Missing OAuth session details.');
      }
      await revokeToken(metadata.revocation_endpoint, stored.clientId, stored.refreshToken);
    });
    return;
  }

  const request = getSessionJSONRequest(session);
  const response = await request(postLogout({}));
  const [err] = await parseMatrixResp(response);
  if (err) throw new Error(printMatrixError(err));
}
