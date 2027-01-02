/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { postLogout } from 'neurone/lib/api/matrix/client/v3/logout';
import { MatrixRequest, parseMatrixResp, printMatrixError } from 'neurone/lib/matrix-request';

export class LogoutManager {
  private readonly request: MatrixRequest;

  private readonly deleteStorage: () => Promise<void>;

  constructor(request: MatrixRequest, deleteStorage: () => Promise<void>) {
    this.request = request;
    this.deleteStorage = deleteStorage;
  }

  async logout(): Promise<void> {
    const response = await this.request(postLogout({}));
    const [err] = await parseMatrixResp(response);

    if (err) {
      throw new Error(printMatrixError(err));
    }

    await this.clearStoresAndRefresh();
  }

  async clearStoresAndRefresh(): Promise<void> {
    await this.deleteStorage();
    window.location.reload();
  }
}
