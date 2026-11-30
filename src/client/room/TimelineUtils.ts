/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import {
  getContext,
  GetContextOK,
  getEvent,
  GetEventOK,
} from 'neurone/lib/api/matrix/client/v3/rooms';
import { ClientEvent, MessageEventWithoutRoomId } from 'neurone/lib/api/types';
import { MatrixRequest, parseMatrixResp, printMatrixError } from 'neurone/lib/matrix-request';
import { MessageEvent } from '../../types/matrix/room';
import { DecryptionManager } from '../decryption';

export class TimelineUtils {
  private roomId: string;

  private request: MatrixRequest;

  private supportedEventTypes: string[] = [
    MessageEvent.RoomMessage,
    MessageEvent.RoomMessageEncrypted,
    MessageEvent.Sticker,
  ];

  constructor(roomId: string, request: MatrixRequest) {
    this.roomId = roomId;
    this.request = request;
  }

  public async decryptEvents(
    decryption: DecryptionManager,
    events: MessageEventWithoutRoomId[]
  ): Promise<void> {
    const encryptedEvents = events.filter(
      (event) => event.type === MessageEvent.RoomMessageEncrypted
    );
    if (encryptedEvents && encryptedEvents.length > 0) {
      await Promise.all(
        encryptedEvents.map((event) => decryption.tryDecryptEvent(this.roomId, event))
      );
    }
  }

  public filterSupportedEvents(events: MessageEventWithoutRoomId[]): MessageEventWithoutRoomId[] {
    return events.filter(
      (event) => this.supportedEventTypes.includes(event.type) && !('state_key' in event)
    );
  }

  public async generatePaginationToken(
    events: MessageEventWithoutRoomId[],
    dir: 'b' | 'f'
  ): Promise<string | undefined> {
    const event: MessageEventWithoutRoomId | undefined =
      events[dir === 'b' ? 0 : events.length - 1];
    if (!event) return undefined;

    const ctxResp = await this.request(
      getContext({
        pathParams: {
          roomId: this.roomId,
          eventId: event.event_id,
        },
        searchParams: {
          limit: 0,
        },
      })
    );
    const [err, result] = await parseMatrixResp<GetContextOK>(ctxResp);
    if (err) {
      throw new Error(printMatrixError(err));
    }
    return dir === 'b' ? result.start : result.end;
  }

  public async getEvent(eventId: string): Promise<ClientEvent | undefined> {
    const resp = await this.request(
      getEvent({
        pathParams: { roomId: this.roomId, eventId },
      })
    );

    const [err, event] = await parseMatrixResp<GetEventOK>(resp);
    if (err) throw new Error(printMatrixError(err));
    return event;
  }
}
