/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import {
  type Capability,
  type IRoomEvent,
  EventDirection,
  MatrixCapabilities,
  WidgetEventCapability,
} from 'matrix-widget-api';
import { ClientEventWithoutRoomId } from 'neurone/lib/api/types';
import { CallEventType, MessageEvent, StateEventType } from '../../../types/matrix/room';

export function toWidgetEvent(roomId: string, event: ClientEventWithoutRoomId): IRoomEvent {
  const duration = event.sticky?.duration_ms;
  return {
    ...event,
    room_id: roomId,
    sticky: duration === undefined ? undefined : { duration_ms: duration },
    content: event.content as Record<string, unknown>,
    unsigned: event.unsigned as Record<string, unknown>,
  };
}

export function getCallCapabilities(
  roomId: string,
  userId: string,
  deviceId: string
): Set<Capability> {
  const capabilities: Set<Capability> = new Set();

  capabilities.add(MatrixCapabilities.Screenshots);
  capabilities.add(MatrixCapabilities.AlwaysOnScreen);
  capabilities.add(MatrixCapabilities.MSC4039UploadFile);
  capabilities.add(MatrixCapabilities.MSC4039DownloadFile);
  capabilities.add(MatrixCapabilities.MSC3846TurnServers);
  capabilities.add(MatrixCapabilities.MSC4157SendDelayedEvent);
  capabilities.add(MatrixCapabilities.MSC4157UpdateDelayedEvent);
  capabilities.add(MatrixCapabilities.MSC4407SendStickyEvent);
  capabilities.add(MatrixCapabilities.MSC4407ReceiveStickyEvent);
  capabilities.add(MatrixCapabilities.MSC4515RtcTransports);
  capabilities.add(MatrixCapabilities.MSC4533RtcLivekitGetToken);
  capabilities.add(MatrixCapabilities.MSC4533RtcLivekitDelegateDelayedLeave);
  capabilities.add(`org.matrix.msc2762.timeline:${roomId}`);
  capabilities.add(`org.matrix.msc2762.state:${roomId}`);

  capabilities.add(
    WidgetEventCapability.forStateEvent(EventDirection.Receive, StateEventType.RoomMember).raw
  );
  capabilities.add(
    WidgetEventCapability.forStateEvent(EventDirection.Receive, 'org.matrix.msc3401.call').raw
  );
  capabilities.add(
    WidgetEventCapability.forStateEvent(EventDirection.Receive, StateEventType.RoomEncryption).raw
  );
  capabilities.add(
    WidgetEventCapability.forStateEvent(EventDirection.Receive, StateEventType.RoomName).raw
  );

  capabilities.add(
    WidgetEventCapability.forStateEvent(
      EventDirection.Send,
      'org.matrix.msc3401.call.member',
      userId
    ).raw
  );
  capabilities.add(
    WidgetEventCapability.forStateEvent(
      EventDirection.Send,
      'org.matrix.msc3401.call.member',
      `_${userId}_${deviceId}_m.call`
    ).raw
  );
  capabilities.add(
    WidgetEventCapability.forStateEvent(
      EventDirection.Send,
      'org.matrix.msc3401.call.member',
      `${userId}_${deviceId}_m.call`
    ).raw
  );
  capabilities.add(
    WidgetEventCapability.forStateEvent(
      EventDirection.Send,
      'org.matrix.msc3401.call.member',
      `_${userId}_${deviceId}`
    ).raw
  );
  capabilities.add(
    WidgetEventCapability.forStateEvent(
      EventDirection.Send,
      'org.matrix.msc3401.call.member',
      `${userId}_${deviceId}`
    ).raw
  );

  capabilities.add(
    WidgetEventCapability.forStateEvent(EventDirection.Receive, 'org.matrix.msc3401.call.member')
      .raw
  );
  capabilities.add(
    WidgetEventCapability.forStateEvent(EventDirection.Receive, StateEventType.RoomCreate).raw
  );

  [
    'io.element.call.encryption_keys',
    'org.matrix.rageshake_request',
    MessageEvent.Reaction,
    MessageEvent.RoomRedaction,
    'io.element.call.reaction',
    'org.matrix.msc4075.rtc.notification',
    'org.matrix.msc4310.rtc.decline',
    'org.matrix.msc4143.rtc.member',
    'org.matrix.msc4075.call.notify',
  ].forEach((type) => {
    capabilities.add(WidgetEventCapability.forRoomEvent(EventDirection.Send, type).raw);
    capabilities.add(WidgetEventCapability.forRoomEvent(EventDirection.Receive, type).raw);
  });

  [
    CallEventType.CallInvite,
    CallEventType.CallCandidates,
    CallEventType.CallAnswer,
    CallEventType.CallHangup,
    CallEventType.CallReject,
    CallEventType.CallSelectAnswer,
    CallEventType.CallNegotiate,
    CallEventType.CallSDPStreamMetadataChanged,
    CallEventType.CallSDPStreamMetadataChangedPrefix,
    CallEventType.CallReplaces,
    CallEventType.CallEncryptionKeysPrefix,
  ].forEach((type) => {
    capabilities.add(WidgetEventCapability.forToDeviceEvent(EventDirection.Send, type).raw);
    capabilities.add(WidgetEventCapability.forToDeviceEvent(EventDirection.Receive, type).raw);
  });

  return capabilities;
}
