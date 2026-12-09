/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { getSync, GetSyncOK } from 'neurone/lib/api/matrix/client/v3/sync';
import { parseMatrixResp, printMatrixError } from 'neurone/lib/matrix-request';
import { getLatestEventSyncFilter } from './filter';
import { writeJoinRoomLatestEvent } from './syncWriter/utils';
import { ClientContext } from './context';

export const syncLatestEvent = async (ct: ClientContext, since?: string) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const resp = await ct.requestAuthJSON(
      getSync({
        searchParams: {
          filter: JSON.stringify(getLatestEventSyncFilter()),
          since,
          timeout: 15000,
        },
      }),
      controller.signal
    );

    const [error, syncData] = await parseMatrixResp<GetSyncOK>(resp);
    if (error) {
      console.error(printMatrixError(error));
      return;
    }

    const { join } = syncData.rooms ?? {};
    if (join) {
      const joinRooms = Object.keys(join);
      await writeJoinRoomLatestEvent(ct, joinRooms, join);
    }
  } catch (error) {
    console.error('Latest event sync failed:', error);
  } finally {
    clearTimeout(timeoutId);
  }
};
