/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

const MATRIX_URI = 'matrix:';

const encodeMatrixId = (id: string): string => encodeURIComponent(id).replace(/%3A/gi, ':');

const decodeMatrixId = (id: string): string => decodeURIComponent(id);

const withViaServers = (uri: string, viaServers: string[]): string =>
  `${uri}?${viaServers.map((server) => `via=${encodeURIComponent(server)}`).join('&')}`;

export const getMatrixUriUser = (userId: string): string =>
  `${MATRIX_URI}u/${encodeMatrixId(userId)}`;

export const getMatrixUriRoom = (roomIdOrAlias: string, viaServers?: string[]): string => {
  const type = roomIdOrAlias.startsWith('!') ? 'roomid' : 'r';
  let uri = `${MATRIX_URI}${type}/${encodeMatrixId(roomIdOrAlias)}`;

  if (Array.isArray(viaServers) && viaServers.length > 0) {
    uri = withViaServers(uri, viaServers);
  }

  return uri;
};

export const getMatrixUriRoomEvent = (
  roomId: string,
  eventId: string,
  viaServers?: string[]
): string => {
  let uri = `${MATRIX_URI}roomid/${encodeMatrixId(roomId)}/e/${encodeMatrixId(eventId)}`;

  if (Array.isArray(viaServers) && viaServers.length > 0) {
    uri = withViaServers(uri, viaServers);
  }

  return uri;
};

export type MatrixUriRoom = {
  roomIdOrAlias: string;
  viaServers?: string[];
};

export type MatrixUriRoomEvent = MatrixUriRoom & {
  eventId: string;
};

const MATRIX_URI_TEST = /^matrix:/i;

export const testMatrixUri = (uri: string): boolean => MATRIX_URI_TEST.test(uri);

const MATRIX_URI_USER = /^matrix:u\/([^/?#]+)\/?$/i;

const MATRIX_URI_ROOM = /^matrix:(?:r|roomid)\/([^/?#]+)\/?(\?[^#]*)?$/i;

const MATRIX_URI_ROOM_EVENT = /^matrix:roomid\/([^/?#]+)\/e\/([^/?#]+)\/?(\?[^#]*)?$/i;

export const parseMatrixUriUser = (uri: string): string | undefined => {
  const match = uri.match(MATRIX_URI_USER);
  if (!match) return undefined;

  const userId = decodeMatrixId(match[1]);
  return userId.startsWith('@') ? userId : `@${userId}`;
};

const parseViaServers = (searchStr?: string): string[] | undefined => {
  if (!searchStr) return undefined;

  const viaServers = new URLSearchParams(searchStr).getAll('via');

  return viaServers.length === 0 ? undefined : viaServers;
};

export const parseMatrixUriRoom = (uri: string): MatrixUriRoom | undefined => {
  const match = uri.match(MATRIX_URI_ROOM);
  if (!match) return undefined;

  const roomIdOrAlias = decodeMatrixId(match[1]);
  const isRoomId = uri.startsWith('matrix:roomid/');

  return {
    roomIdOrAlias: roomIdOrAlias.startsWith(isRoomId ? '!' : '#')
      ? roomIdOrAlias
      : `${isRoomId ? '!' : '#'}${roomIdOrAlias}`,
    viaServers: parseViaServers(match[2]),
  };
};

export const parseMatrixUriRoomEvent = (uri: string): MatrixUriRoomEvent | undefined => {
  const match = uri.match(MATRIX_URI_ROOM_EVENT);
  if (!match) return undefined;

  const roomId = decodeMatrixId(match[1]);
  const eventId = decodeMatrixId(match[2]);

  return {
    roomIdOrAlias: roomId.startsWith('!') ? roomId : `!${roomId}`,
    eventId: eventId.startsWith('$') ? eventId : `$${eventId}`,
    viaServers: parseViaServers(match[3]),
  };
};
