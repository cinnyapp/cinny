import React, { useState } from 'react';
import { Box, Button, Checkbox, color, Spinner, Text } from 'folds';
import { getJSONRequest } from '../../../../client/request';
import { sessionManager } from '../../../../client/sessionManager';
import { ActionUIA, ActionUIAFlowsLoader } from '../../../components/ActionUIA';
import { SequenceCard } from '../../../components/sequence-card';
import { SettingTile } from '../../../components/setting-tile';
import { useAuthMetadata } from '../../../hooks/useAuthMetadata';
import { useClient } from '../../../hooks/useClient';
import { BreakWord } from '../../../styles/Text.css';
import { AuthResponse } from '../../../utils/matrix-uia';
import { SequenceCardStyle } from '../styles.css';
import { deleteAccount, getDeletionTarget } from './accountDeletion';

type DeletionState =
  | { step: 'idle' | 'checking' | 'confirm' | 'deleting' }
  | { step: 'external'; url: URL }
  | { step: 'authenticate'; authData: AuthResponse }
  | { step: 'error'; message: string };

export function DeleteAccount() {
  const ct = useClient();
  const { userId, baseUrl } = ct.session;
  const metadata = useAuthMetadata();
  const [state, setState] = useState<DeletionState>({ step: 'idle' });
  const cancel = () => setState({ step: 'idle' });

  const handleError = (error: unknown) => {
    setState({
      step: 'error',
      message: error instanceof Error ? error.message : 'Could not confirm account deletion.',
    });
  };

  const handleStart = async () => {
    setState({ step: 'checking' });
    try {
      const url = await getDeletionTarget(getJSONRequest(baseUrl), ct.session.authType, metadata);
      setState(url ? { step: 'external', url } : { step: 'confirm' });
    } catch (error) {
      handleError(error);
    }
  };

  const handleDelete = async (auth?: object) => {
    setState({ step: 'deleting' });
    try {
      const authData = await deleteAccount(
        {
          requestAuthJSON: ct.requestAuthJSON,
          clearSession: () => sessionManager.removeFromDevice(ct.session),
        },
        auth
      );
      if (authData) setState({ step: 'authenticate', authData });
    } catch (error) {
      handleError(error);
    }
  };

  return (
    <Box direction="Column" gap="100">
      <Text size="L400">Delete Account</Text>
      <SequenceCard
        className={SequenceCardStyle}
        variant="SurfaceVariant"
        direction="Column"
        gap="300"
      >
        <SettingTile
          title={<bdi>{userId}</bdi>}
          description="Deleting your Matrix account permanently ends access on all devices, including other Matrix apps. Other people and servers may keep copies of messages you sent."
        />
        {state.step === 'idle' && (
          <Box>
            <Button size="300" variant="Critical" fill="Soft" onClick={handleStart}>
              <Text size="B300">Delete Account</Text>
            </Button>
          </Box>
        )}
        {(state.step === 'checking' || state.step === 'deleting') && (
          <Box role="status" alignItems="Center" gap="200">
            <Spinner size="200" />
            <Text size="T200">
              {state.step === 'checking' ? 'Checking homeserver…' : 'Requesting deletion…'}
            </Text>
          </Box>
        )}
        {state.step === 'external' && (
          <>
            <Text className={BreakWord} size="T200">
              Continue at <bdi>{state.url.host}</bdi> to manage deletion and data erasure. Check
              that you are signed in as <bdi>{userId}</bdi> before confirming.
            </Text>
            <Box wrap="Wrap" gap="200">
              <Button size="300" variant="Secondary" fill="Soft" onClick={cancel}>
                <Text size="B300">Cancel</Text>
              </Button>
              <Button as="a" size="300" href={state.url.href} target="_blank" rel="noreferrer">
                <Text size="B300">Open Account Management</Text>
              </Button>
            </Box>
          </>
        )}
        {state.step === 'confirm' && (
          <Box
            as="form"
            direction="Column"
            gap="300"
            onSubmit={(event) => {
              event.preventDefault();
              handleDelete();
            }}
          >
            <Text size="T200">
              Cinny will ask your homeserver to deactivate this account permanently and erase your
              data. Save anything you need before continuing.
            </Text>
            <Box as="label" alignItems="Center" gap="200">
              <Checkbox size="300" variant="Critical" required />
              <Text size="T300">I understand this cannot be undone.</Text>
            </Box>
            <Box wrap="Wrap" gap="200">
              <Button type="button" size="300" variant="Secondary" fill="Soft" onClick={cancel}>
                <Text size="B300">Cancel</Text>
              </Button>
              <Button type="submit" size="300" variant="Critical">
                <Text size="B300">Permanently Delete Account</Text>
              </Button>
            </Box>
          </Box>
        )}
        {state.step === 'authenticate' && (
          <ActionUIAFlowsLoader
            authData={state.authData}
            onCancel={cancel}
            unsupported={() => <Text size="T200">Unsupported authentication method.</Text>}
          >
            {(ongoingFlow) => (
              <ActionUIA
                authData={state.authData}
                ongoingFlow={ongoingFlow}
                action={handleDelete}
                onCancel={cancel}
              />
            )}
          </ActionUIAFlowsLoader>
        )}
        {state.step === 'error' && (
          <>
            <Text role="alert" size="T200" style={{ color: color.Critical.Main }}>
              {state.message}
            </Text>
            <Box>
              <Button size="300" variant="Secondary" fill="Soft" onClick={cancel}>
                <Text size="B300">Close</Text>
              </Button>
            </Box>
          </>
        )}
      </SequenceCard>
    </Box>
  );
}
