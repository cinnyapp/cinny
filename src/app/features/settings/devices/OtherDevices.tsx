/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { useCallback, useState } from 'react';
import { Box, Button, config, Menu, Spinner, Text } from 'folds';
import { MatrixResponseResult, parseMatrixResp } from 'neurone/lib/matrix-request';
import { Device } from 'neurone/lib/api/types';
import { postDeleteDevices } from 'neurone/lib/api/matrix/client/v3/deleteDevices';
import { SequenceCard } from '../../../components/sequence-card';
import { SequenceCardStyle } from '../styles.css';
import { ActionUIA, ActionUIAFlowsLoader } from '../../../components/ActionUIA';
import { DeviceDeleteBtn, DeviceTile } from './DeviceTile';
import { AsyncState, AsyncStatus, useAsync } from '../../../hooks/useAsyncCallback';
import { useUIAMatrixError } from '../../../hooks/useUIAFlows';
import { DeviceVerificationStatus } from '../../../components/DeviceVerificationStatus';
import { VerifyOtherDeviceTile } from './Verification';
import { VerificationStatus } from '../../../hooks/useDeviceVerificationStatus';
import { useAccountManagement } from '../../../hooks/useAccountManagement';
import { SettingTile } from '../../../components/setting-tile';
import { useClient } from '../../../hooks/useClient';

type OtherDevicesProps = {
  devices: Device[];
  refreshDeviceList: () => Promise<void>;
  showVerification?: boolean;
};
export function OtherDevices({ devices, refreshDeviceList, showVerification }: OtherDevicesProps) {
  const ct = useClient();
  const { managed, url, getActionUrl } = useAccountManagement();
  const dashboardUrl = getActionUrl('org.matrix.devices_list') ?? url;

  const [deleted, setDeleted] = useState<Set<string>>(new Set());

  const handleToggleDelete = useCallback((deviceId: string) => {
    setDeleted((deviceIds) => {
      const newIds = new Set(deviceIds);
      if (newIds.has(deviceId)) {
        newIds.delete(deviceId);
      } else {
        newIds.add(deviceId);
      }
      return newIds;
    });
  }, []);

  const [deleteState, setDeleteState] = useState<
    AsyncState<MatrixResponseResult<unknown>, unknown>
  >({
    status: AsyncStatus.Idle,
  });

  const deleteDevices = useAsync(
    useCallback(
      async (authDict?: object) => {
        const resp = await ct.requestAuthJSON(
          postDeleteDevices({ body: { auth: authDict, devices: Array.from(deleted) } })
        );
        return parseMatrixResp(resp);
      },
      [ct, deleted]
    ),
    useCallback(
      (state: typeof deleteState) => {
        if (state.status === AsyncStatus.Success) {
          const [err] = state.data;
          if (!err) {
            setDeleted(new Set());
            refreshDeviceList();
          }
        }
        setDeleteState(state);
      },
      [refreshDeviceList]
    )
  );

  const deleteError = deleteState.status === AsyncStatus.Error ? deleteState.error : undefined;
  const [deleteRespError] = deleteState.status === AsyncStatus.Success ? deleteState.data : [];
  const [authData, deleteMatrixError] = useUIAMatrixError(deleteRespError);
  const deleting = deleteState.status === AsyncStatus.Loading || authData !== undefined;

  const handleCancelDelete = () => setDeleted(new Set());
  const handleCancelAuth = useCallback(() => {
    setDeleteState({ status: AsyncStatus.Idle });
  }, []);

  const renderDeleteButton = (deviceId: string) => {
    const deleteUrl = getActionUrl('org.matrix.device_delete', deviceId);
    if (managed && !deleteUrl) return null;

    return (
      <DeviceDeleteBtn
        deviceId={deviceId}
        deleted={deleted.has(deviceId)}
        onDeleteToggle={
          deleteUrl ? () => window.open(deleteUrl, '_blank', 'noopener') : handleToggleDelete
        }
        disabled={deleting}
      />
    );
  };

  return devices.length > 0 || dashboardUrl ? (
    <>
      <Box direction="Column" gap="100">
        {devices.length > 0 && <Text size="L400">Others</Text>}
        {dashboardUrl && (
          <SequenceCard
            className={SequenceCardStyle}
            variant="SurfaceVariant"
            direction="Column"
            gap="400"
          >
            <SettingTile
              title="Device Dashboard"
              description="Manage your devices on your account dashboard."
              after={
                <Button
                  size="300"
                  variant="Secondary"
                  fill="Soft"
                  radii="300"
                  outlined
                  onClick={() => window.open(dashboardUrl, '_blank', 'noopener')}
                >
                  <Text size="B300">Open</Text>
                </Button>
              }
            />
          </SequenceCard>
        )}
        {devices
          .sort((d1, d2) => {
            if (!d1.last_seen_ts || !d2.last_seen_ts) return 0;
            return d1.last_seen_ts < d2.last_seen_ts ? 1 : -1;
          })
          .map((device) => (
            <SequenceCard
              key={device.device_id}
              className={SequenceCardStyle}
              variant={deleted.has(device.device_id) ? 'Critical' : 'SurfaceVariant'}
              direction="Column"
              gap="400"
            >
              <DeviceTile
                device={device}
                deleted={deleted.has(device.device_id)}
                refreshDeviceList={refreshDeviceList}
                disabled={deleting}
                options={renderDeleteButton(device.device_id)}
              />
              {showVerification && crypto && (
                <DeviceVerificationStatus userId={ct.session.userId} deviceId={device.device_id}>
                  {(status) =>
                    status === VerificationStatus.Unverified && (
                      <VerifyOtherDeviceTile deviceId={device.device_id} />
                    )
                  }
                </DeviceVerificationStatus>
              )}
            </SequenceCard>
          ))}
      </Box>
      {deleted.size > 0 && (
        <Menu
          style={{
            position: 'sticky',
            padding: config.space.S200,
            paddingLeft: config.space.S400,
            bottom: config.space.S400,
            left: config.space.S400,
            right: 0,
            zIndex: 1,
          }}
          variant="Critical"
        >
          <Box alignItems="Center" gap="400">
            <Box grow="Yes" direction="Column">
              {deleteError || deleteMatrixError ? (
                <Text size="T200">
                  <b>
                    Failed to logout devices! Please try again.{' '}
                    {deleteError instanceof Error
                      ? deleteError.message
                      : deleteMatrixError?.data.error ?? 'Unkonwn Error'}
                  </b>
                </Text>
              ) : (
                <Text size="T200">
                  <b>Logout from selected devices. ({deleted.size} selected)</b>
                </Text>
              )}
              {authData && (
                <ActionUIAFlowsLoader
                  authData={authData}
                  onCancel={handleCancelAuth}
                  unsupported={() => (
                    <Text size="T200">
                      Authentication steps to perform this action are not supported by client.
                    </Text>
                  )}
                >
                  {(ongoingFlow) => (
                    <ActionUIA
                      authData={authData}
                      ongoingFlow={ongoingFlow}
                      action={deleteDevices}
                      onCancel={handleCancelAuth}
                    />
                  )}
                </ActionUIAFlowsLoader>
              )}
            </Box>
            <Box shrink="No" gap="200">
              <Button
                size="300"
                variant="Critical"
                fill="None"
                radii="300"
                disabled={deleting}
                onClick={handleCancelDelete}
              >
                <Text size="B300">Cancel</Text>
              </Button>
              <Button
                size="300"
                variant="Critical"
                radii="300"
                disabled={deleting}
                before={deleting && <Spinner variant="Critical" fill="Solid" size="100" />}
                onClick={() => deleteDevices()}
              >
                <Text size="B300">Logout</Text>
              </Button>
            </Box>
          </Box>
        </Menu>
      )}
    </>
  ) : null;
}
