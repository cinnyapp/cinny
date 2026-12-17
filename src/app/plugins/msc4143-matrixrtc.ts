/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { MatrixEndpoint } from 'neurone/lib/api/MatrixEndpoint';

export type TransportInfo = {
  type: string;
  [key: string]: unknown;
};
export type UnstableGetTransportsOK = {
  transports: TransportInfo[];
  rtc_transports: TransportInfo[];
};

export const unstableGetTransports: MatrixEndpoint<object> = () => {
  const path = `/_matrix/client/unstable/org.matrix.msc4143/rtc/transports`;

  return {
    method: 'GET',
    path,
    requireAuthentication: true,
    rateLimited: true,
  };
};

export const stableGetTransports: MatrixEndpoint<object> = () => {
  const path = `/_matrix/client/v1/rtc/transports`;

  return {
    method: 'GET',
    path,
    requireAuthentication: true,
    rateLimited: true,
  };
};
