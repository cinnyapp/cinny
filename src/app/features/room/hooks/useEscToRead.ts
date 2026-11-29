import { MutableRefObject, useCallback } from 'react';
import { isKeyHotkey } from 'is-hotkey';
import { useClient } from '../../../hooks/useClient';
import { useRoom } from '../../../hooks/useRoom';
import { useKeyDown } from '../../../hooks/useKeyDown';
import { editableActiveElement } from '../../../utils/dom';

export const useEscToRead = (
  threadId: string | undefined,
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

        if (threadId && threadFocusRef.current) {
          markAsRead();
          ct.roomToTimeline.read.get(roomId)?.closeThread();
          return;
        }
        markAsRead();
      },
      [ct, roomId, threadId, threadFocusRef, markAsRead]
    )
  );
};
