/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import {
  CreateRoomStateEvent,
  postCreateRoom,
  CreationContent,
  PostCreateRoomBody,
  PostCreateRoomOK,
} from 'neurone/lib/api/matrix/client/v3/createRoom';
import { MatrixResponseResult, parseMatrixResp } from 'neurone/lib/matrix-request';
import { putStateEvent } from 'neurone/lib/api/matrix/client/v3/rooms';
import { JoinRulesContent, RoomType, StateEvent, StateEventType } from '../../../types/matrix/room';
import { getMxIdServer } from '../../utils/matrix';
import { ClientContext } from '../../../client/context';
import { getViaServers } from '../../plugins/via-servers';
import { getJoinRoomStateId } from '../../../client/storage/collections';
import { CreateRoomAccess } from './types';

const createRoomCreationContent = (
  type: RoomType | undefined,
  allowFederation: boolean,
  additionalCreators: string[] | undefined
): CreationContent => {
  const content: CreationContent = {};
  if (typeof type === 'string') {
    content.type = type;
  }
  if (allowFederation === false) {
    content['m.federate'] = false;
  }
  if (Array.isArray(additionalCreators)) {
    content.additional_creators = additionalCreators;
  }

  return content;
};

const createRoomJoinRulesState = (
  access: CreateRoomAccess,
  parentId: string | undefined,
  knock: boolean
) => {
  let content: JoinRulesContent = {
    join_rule: knock ? 'knock' : 'invite',
  };

  if (access === CreateRoomAccess.Public) {
    content = {
      join_rule: 'public',
    };
  }

  if (access === CreateRoomAccess.Restricted && parentId) {
    content = {
      join_rule: knock ? 'knock_restricted' : 'restricted',
      allow: [
        {
          type: 'm.room_membership',
          room_id: parentId,
        },
      ],
    };
  }

  return {
    type: StateEvent.RoomJoinRules,
    state_key: '',
    content,
  };
};

const createRoomParentState = (parentId: string, via: string[]) => ({
  type: StateEvent.SpaceParent,
  state_key: parentId,
  content: {
    canonical: true,
    via,
  },
});

const createSpacePowerLevelsOverride = () => ({
  events_default: 50,
});

export const createRoomEncryptionState = () => ({
  type: 'm.room.encryption',
  state_key: '',
  content: {
    algorithm: 'm.megolm.v1.aes-sha2',
  },
});

export const createRoomCallState = () => ({
  type: 'org.matrix.msc3401.call',
  state_key: '',
  content: {},
});

export const createVoiceRoomPowerLevelsOverride = () => ({
  events: {
    [StateEvent.GroupCallMemberPrefix]: 0,
  },
});

export type CreateRoomData = {
  version: string;
  type?: RoomType;
  parentId?: string;
  access: CreateRoomAccess;
  name: string;
  topic?: string;
  aliasLocalPart?: string;
  encryption?: boolean;
  knock: boolean;
  allowFederation: boolean;
  additionalCreators?: string[];
};
export const createRoom = async (
  ct: ClientContext,
  data: CreateRoomData
): Promise<MatrixResponseResult<string>> => {
  const initialState: CreateRoomStateEvent[] = [];

  if (data.encryption) {
    initialState.push(createRoomEncryptionState());
  }

  if (data.parentId) {
    const creators = ct.roomToCreators.read.get(data.parentId);
    const powerLevelsObj = await ct.storage.joinRoomState.read.get(
      getJoinRoomStateId(data.parentId, StateEventType.RoomPowerLevels, '')
    );
    const powerLevelsContent = powerLevelsObj?.event.content;
    const via = getViaServers(creators, powerLevelsContent);
    initialState.push(createRoomParentState(data.parentId, via));
  }

  if (data.type === RoomType.Call) {
    initialState.push(createRoomCallState());
  }

  initialState.push(createRoomJoinRulesState(data.access, data.parentId, data.knock));

  const body: PostCreateRoomBody = {
    room_version: data.version,
    name: data.name,
    topic: data.topic,
    room_alias_name: data.aliasLocalPart,
    creation_content: createRoomCreationContent(
      data.type,
      data.allowFederation,
      data.additionalCreators
    ),
    power_level_content_override:
      data.type === RoomType.Call ? createVoiceRoomPowerLevelsOverride() : undefined,
    initial_state: initialState,
  };

  if (data.type === RoomType.Space) {
    body.power_level_content_override = createSpacePowerLevelsOverride();
  }

  const response = await ct.requestAuthJSON(postCreateRoom({ body }));

  const [err, result] = await parseMatrixResp<PostCreateRoomOK>(response);

  if (err) {
    return [err, undefined];
  }

  if (data.parentId) {
    const resp = await ct.requestAuthJSON(
      putStateEvent({
        pathParams: {
          roomId: data.parentId,
          eventType: StateEventType.SpaceChild,
          stateKey: result.room_id,
        },
        body: {
          auto_join: false,
          suggested: false,
          via: [getMxIdServer(ct.session.userId) ?? ''],
        },
      })
    );
    await parseMatrixResp(resp);
  }

  return [undefined, result.room_id];
};
