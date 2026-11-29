import { MutableRefObject, useCallback } from 'react';
import { isKeyHotkey } from 'is-hotkey';
import { useClient } from '../../../hooks/useClient';
import { useRoom } from '../../../hooks/useRoom';
import { useKeyDown } from '../../../hooks/useKeyDown';
import { editableActiveElement } from '../../../utils/dom';

export const useEscToReadRoom = (
  threadFocusRef: MutableRefObject<boolean>,
  markAsRead: () => void
) => {
  useKeyDown(
    window,
    useCallback(
      (evt) => {
        if (!isKeyHotkey('escape', evt)) return;
        if (editableActiveElement()) return;

        if (!threadFocusRef.current) {
          markAsRead();
        }
      },
      [threadFocusRef, markAsRead]
    )
  );
};

export const useEscToReadThread = (
  threadFocusRef: MutableRefObject<boolean>,
  markAsRead: () => void
) => {
  const ct = useClient();
  const roomId = useRoom();

  useKeyDown(
    window,
    useCallback(
      (evt) => {
        if (!isKeyHotkey('escape', evt)) return;
        if (editableActiveElement()) return;

        if (threadFocusRef.current) {
          markAsRead();
          ct.roomToTimeline.read.get(roomId)?.closeThread();
        }
      },
      [ct, roomId, threadFocusRef, markAsRead]
    )
  );
};
