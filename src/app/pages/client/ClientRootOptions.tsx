/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import {
  Box,
  config,
  Icon,
  IconButton,
  Icons,
  Menu,
  MenuItem,
  Overlay,
  OverlayBackdrop,
  OverlayCenter,
  PopOut,
  RectCords,
  Text,
} from 'folds';
import React, { MouseEventHandler, useState } from 'react';
import FocusTrap from 'focus-trap-react';
import { ClientContext } from '../../../client/context';
import { LogoutDialog } from '../../components/LogoutDialog';
import { InfoCard } from '../../components/info-card';
import { stopPropagation } from '../../utils/keyboard';
import { deleteClientStorage } from '../../../client/storage';
import { clearNavToActivePathStore } from '../../state/navToActivePath';
import { useSession } from '../../hooks/useSessions';

export function ClientRootOptions({ ct }: { ct?: ClientContext }) {
  const session = useSession();
  const [showLogout, setShowLogout] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<RectCords>();

  const handleToggle: MouseEventHandler<HTMLButtonElement> = (evt) => {
    const cords = evt.currentTarget.getBoundingClientRect();
    setMenuAnchor((currentState) => {
      if (currentState) return undefined;
      return cords;
    });
  };

  const handleClearCache = async () => {
    clearNavToActivePathStore(session.userId);
    if (ct) {
      ct.clearCacheAndReload();
      return;
    }
    await deleteClientStorage(session);
    window.location.reload();
  };

  if (showLogout) {
    const handleClose = () => setShowLogout(false);
    return (
      <Overlay open backdrop={<OverlayBackdrop />}>
        <OverlayCenter>
          <FocusTrap
            focusTrapOptions={{
              onDeactivate: handleClose,
              clickOutsideDeactivates: true,
              escapeDeactivates: stopPropagation,
            }}
          >
            <LogoutDialog
              handleClose={handleClose}
              warning={
                <InfoCard
                  variant="Critical"
                  title="Encrypted Messages"
                  description="If you haven’t backed up your encryption keys, you may lose access to your messages."
                />
              }
            />
          </FocusTrap>
        </OverlayCenter>
      </Overlay>
    );
  }

  return (
    <IconButton
      style={{
        position: 'absolute',
        top: config.space.S100,
        right: config.space.S100,
      }}
      variant="Background"
      fill="None"
      onClick={handleToggle}
    >
      <Icon size="200" src={Icons.VerticalDots} />
      <PopOut
        anchor={menuAnchor}
        position="Bottom"
        align="End"
        offset={6}
        content={
          <FocusTrap
            focusTrapOptions={{
              initialFocus: false,
              returnFocusOnDeactivate: false,
              onDeactivate: () => setMenuAnchor(undefined),
              clickOutsideDeactivates: true,
              isKeyForward: (evt: KeyboardEvent) => evt.key === 'ArrowDown',
              isKeyBackward: (evt: KeyboardEvent) => evt.key === 'ArrowUp',
              escapeDeactivates: stopPropagation,
            }}
          >
            <Menu>
              <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
                <MenuItem onClick={handleClearCache} size="300" radii="300">
                  <Text as="span" size="T300" truncate>
                    Clear Cache and Reload
                  </Text>
                </MenuItem>
                <MenuItem
                  onClick={() => setShowLogout(true)}
                  size="300"
                  radii="300"
                  variant="Critical"
                  fill="None"
                >
                  <Text as="span" size="T300" truncate>
                    Logout
                  </Text>
                </MenuItem>
              </Box>
            </Menu>
          </FocusTrap>
        }
      />
    </IconButton>
  );
}
