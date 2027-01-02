/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { useAuthMetadata } from './useAuthMetadata';
import { useClient } from './useClient';

type AccountManagementAction =
  | 'org.matrix.profile'
  | 'org.matrix.devices_list'
  | 'org.matrix.device_view'
  | 'org.matrix.device_delete'
  | 'org.matrix.account_deactivate'
  | 'org.matrix.cross_signing_reset';

export const useAccountManagement = () => {
  const { session } = useClient();
  const metadata = useAuthMetadata();
  const uri = metadata?.account_management_uri;
  const url = uri && /^https?:\/\//i.test(uri) && URL.canParse(uri) ? uri : undefined;

  const getActionUrl = (action: AccountManagementAction, deviceId?: string): string | undefined => {
    if (!url || !metadata?.account_management_actions_supported?.includes(action)) return undefined;

    const target = new URL(url);
    target.searchParams.set('action', action);
    if (deviceId) target.searchParams.set('device_id', deviceId);
    return target.href;
  };

  return {
    managed: !!metadata || session.authType === 'oauth',
    url,
    getActionUrl,
  };
};
