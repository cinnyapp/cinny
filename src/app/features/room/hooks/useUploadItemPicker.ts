/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { RefObject, useCallback } from 'react';
import { useFileDropZone } from '../../../hooks/useFileDrop';
import { useFilePasteHandler } from '../../../hooks/useFilePasteHandler';
import { useFilePicker } from '../../../hooks/useFilePicker';
import { safeFile } from '../../../utils/mimeTypes';
import { UploadItem } from '../../../state/room/roomInputDrafts';
import { useRoom } from '../../../hooks/useRoom';
import { fulfilledPromiseSettledResult } from '../../../utils/common';
import { encryptFile } from '../../../utils/matrix';
import { useClient } from '../../../hooks/useClient';
import { useClientConfig } from '../../../hooks/useClientConfig';

export const useUploadItemPicker = (
  dropAreaRef: RefObject<HTMLElement>,
  onPick: (uploadItems: UploadItem[]) => void
) => {
  const ct = useClient();
  const roomId = useRoom();
  const { features } = useClientConfig();
  const allowedMimeTypes = features?.attachmentMimeTypes;
  const canAttach = allowedMimeTypes?.length !== 0;

  const handleFiles = useCallback(
    async (files: File[]) => {
      // check the original type, safeFile replaces unknown types with a fallback
      const allowedFiles = allowedMimeTypes
        ? files.filter((f) => allowedMimeTypes.includes(f.type))
        : files;
      if (allowedFiles.length === 0) return;

      const safeFiles = allowedFiles.map(safeFile);
      const uploadItems: UploadItem[] = [];

      if (ct.encryptedRooms.read.has(roomId)) {
        const encryptFiles = fulfilledPromiseSettledResult(
          await Promise.allSettled(safeFiles.map((f) => encryptFile(f)))
        );
        encryptFiles.forEach((ef) =>
          uploadItems.push({
            ...ef,
            metadata: {
              markedAsSpoiler: false,
            },
          })
        );
      } else {
        safeFiles.forEach((f) =>
          uploadItems.push({
            file: f,
            originalFile: f,
            encInfo: undefined,
            metadata: {
              markedAsSpoiler: false,
            },
          })
        );
      }
      onPick(uploadItems);
    },
    [roomId, ct, onPick, allowedMimeTypes]
  );

  const openFilePicker = useFilePicker(handleFiles, true);
  const pickFile = useCallback(
    () => openFilePicker(allowedMimeTypes?.join(',') ?? '*'),
    [openFilePicker, allowedMimeTypes]
  );
  const handlePaste = useFilePasteHandler(handleFiles);
  const dropZoneVisible = useFileDropZone(dropAreaRef, handleFiles);

  return {
    canAttach,
    pickFile,
    handlePaste,
    dropZoneVisible: canAttach && dropZoneVisible,
  };
};
