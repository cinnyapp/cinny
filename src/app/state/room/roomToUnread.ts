/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { atom, useSetAtom } from 'jotai';
import { useCallback, useEffect } from 'react';
import { ThreadId } from '../../../types/matrix/room';
import { useObservableValue, useObservableValueListener } from '../../hooks/useObservableValue';
import { getReadReceiptId } from '../../../client/storage/collections';
import { ClientContext } from '../../../client/context';
import { ReadMarker } from '../../../client/ReadMarker';
import { useRoomsNotificationPreferencesContext } from '../../hooks/useRoomsNotificationPreferences';

export const unreadRoomsAtom = atom<Set<string>>(new Set<string>());

export const useBindUnreadRoomsAtom = (ct: ClientContext, unreadRooms: typeof unreadRoomsAtom) => {
  const setUnreadRooms = useSetAtom(unreadRooms);
  const roomToLatestEvent = useObservableValue(ct.roomToLatestEvent);
  const userReadReceipts = useObservableValue(ct.userReadReceipt);
  const roomsNotificationPreferences = useRoomsNotificationPreferencesContext();
  const spaceRooms = useObservableValue(ct.spaceRooms);

  const proccessUnread = useCallback(() => {
    const unreads = new Set<string>();

    Array.from(roomToLatestEvent.entries()).forEach(([roomId, event]) => {
      if (spaceRooms.has(roomId) || roomsNotificationPreferences.mute.has(roomId)) {
        return;
      }

      const receipt = userReadReceipts.find(
        (r) => getReadReceiptId(roomId, ct.session.userId, ThreadId.Main) === r.id
      );
      if (!receipt || !ReadMarker.hasUnread(receipt, event, ct.session.userId)) {
        return;
      }
      unreads.add(roomId);
    });

    setUnreadRooms(unreads);
  }, [
    ct,
    setUnreadRooms,
    userReadReceipts,
    roomToLatestEvent,
    roomsNotificationPreferences,
    spaceRooms,
  ]);

  useEffect(() => {
    if (!ct.firstSync.read) {
      proccessUnread();
    }
  }, [ct.firstSync, proccessUnread]);

  useObservableValueListener(
    ct.firstSync,
    useCallback(() => {
      proccessUnread();
    }, [proccessUnread])
  );
};
