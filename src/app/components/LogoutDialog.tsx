/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { forwardRef, ReactNode, useCallback } from 'react';
import { Dialog, Header, config, Box, Text, Button, Spinner, color } from 'folds';
import { sessionManager } from '../../client/sessionManager';
import { useSession } from '../hooks/useSessions';
import { AsyncStatus, useAsyncCallback } from '../hooks/useAsyncCallback';
import { useClient } from '../hooks/useClient';
import { InfoCard } from './info-card';
import { useCrossSigning } from '../hooks/useCrossSigning';
import {
  useDeviceVerificationStatus,
  VerificationStatus,
} from '../hooks/useDeviceVerificationStatus';

function EncryptionWarning() {
  const ct = useClient();
  const crossSigning = useCrossSigning();
  const verificationStatus = useDeviceVerificationStatus(ct.session.userId, ct.session.deviceId);

  if (ct.encryptedRooms.read.size === 0) return null;
  if (!crossSigning) {
    return (
      <InfoCard
        variant="Critical"
        title="Alert"
        description="Enable device verification or export your encrypted data from settings to avoid losing access to your messages."
      />
    );
  }
  if (verificationStatus !== VerificationStatus.Unverified) return null;
  return (
    <InfoCard
      variant="Critical"
      title="Unverified Device"
      description="Verify your device before logging out to save your encrypted messages."
    />
  );
}

type LogoutDialogProps = {
  handleClose: () => void;
  warning?: ReactNode;
};
export const LogoutDialog = forwardRef<HTMLDivElement, LogoutDialogProps>(
  ({ handleClose, warning = <EncryptionWarning /> }, ref) => {
    const session = useSession();
    const [logoutState, logout] = useAsyncCallback(
      useCallback(() => sessionManager.logout(session), [session])
    );

    const ongoingLogout = logoutState.status === AsyncStatus.Loading;

    return (
      <Dialog variant="Surface" ref={ref}>
        <Header
          style={{
            padding: `0 ${config.space.S200} 0 ${config.space.S400}`,
            borderBottomWidth: config.borderWidth.B300,
          }}
          variant="Surface"
          size="500"
        >
          <Box grow="Yes">
            <Text size="H4">Logout</Text>
          </Box>
        </Header>
        <Box style={{ padding: config.space.S400 }} direction="Column" gap="400">
          {warning}
          {logoutState.status === AsyncStatus.Error ? (
            <>
              <Text style={{ color: color.Critical.Main }} size="T300">
                Logout failed. {logoutState.error instanceof Error && logoutState.error.message}
              </Text>
              <Text size="T300">
                Removing this account from this device will delete its local data and encryption
                keys. The session may remain active on the server.
              </Text>
            </>
          ) : (
            <Text priority="400">You’re about to log out. Are you sure?</Text>
          )}
          <Box direction="Column" gap="200">
            <Button
              variant="Critical"
              onClick={() => logout().catch(() => undefined)}
              disabled={ongoingLogout}
              before={ongoingLogout && <Spinner variant="Critical" fill="Solid" size="200" />}
            >
              <Text size="B400">
                {logoutState.status === AsyncStatus.Error ? 'Retry Logout' : 'Logout'}
              </Text>
            </Button>
            {logoutState.status === AsyncStatus.Error && (
              <Button
                variant="Critical"
                fill="Soft"
                onClick={() => sessionManager.removeFromDevice(session)}
              >
                <Text size="B400">Remove from This Device</Text>
              </Button>
            )}
            <Button variant="Secondary" fill="Soft" onClick={handleClose} disabled={ongoingLogout}>
              <Text size="B400">Cancel</Text>
            </Button>
          </Box>
        </Box>
      </Dialog>
    );
  }
);
