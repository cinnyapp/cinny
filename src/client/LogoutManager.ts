/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { postLogout } from 'neurone/lib/api/matrix/client/v3/logout';
import { MatrixRequest, parseMatrixResp, printMatrixError } from 'neurone/lib/matrix-request';
import { Disposable, Disposer } from 'neurone/lib/utils/disposable';
import { ObservableValue } from 'neurone/lib/utils/observable';

export class LogoutManager implements Disposable {
  private readonly disposer = new Disposer();

  private readonly request: MatrixRequest;

  private readonly deleteStorage: () => Promise<void>;

  private cleanup?: Promise<void>;

  constructor(
    logoutObservable: ObservableValue<boolean>,
    request: MatrixRequest,
    deleteStorage: () => Promise<void>
  ) {
    this.request = request;
    this.deleteStorage = deleteStorage;

    this.disposer.collect(
      logoutObservable.subscribe((loggedOut) => {
        if (loggedOut) {
          this.clearSession();
        }
      })
    );
  }

  async logout(): Promise<void> {
    const response = await this.request(postLogout({}));
    const [err] = await parseMatrixResp(response);

    if (err) {
      throw new Error(printMatrixError(err));
    }

    await this.clearSession();
  }

  clearSession(): Promise<void> {
    this.cleanup ??= this.deleteStorage().then(() => window.location.reload());
    return this.cleanup;
  }

  dispose(): void {
    this.disposer.run();
  }
}
