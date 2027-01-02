import { ObservableValue } from 'neurone/lib/utils/observable';
import { deleteClientCryptoStorage } from './crypto';
import { clearUserLocalStorage } from './localStorage';
import { logout } from './logout';
import { deleteClientStorage } from './storage';
import { TokenFailure } from './tokenManager';
import { initializeClient, InitializeClientResult } from './initialize';
import { getLastActiveUserId, Session, sessionStore, setLastActiveUserId } from './sessions';

const PUBLISHER_KEY = 'ACTIVE_SESSION';
const TAKEOVER_TIMEOUT = 5000;

type ActiveSession =
  | { status: 'opening' }
  | { status: 'inactive' }
  | { status: 'locked' }
  | { status: 'cleanup-failed' }
  | { status: 'blocked'; userId: string }
  | { status: 'active'; session: Session };

type ReleaseLock = () => Promise<void>;

function requestLock(name: string, options: LockOptions): Promise<ReleaseLock | undefined> {
  let unlock: () => void;
  const held = new Promise<void>((resolve) => {
    unlock = resolve;
  });

  let request: Promise<void>;
  return new Promise((resolve, reject) => {
    const release = () => {
      unlock();
      return request;
    };
    request = navigator.locks.request(name, options, (lock) => {
      resolve(lock ? release : undefined);
      return lock ? held : Promise.resolve();
    });
    request.catch(reject);
  });
}

class SessionManager {
  private readonly selectedUserKey = 'selected-userId';

  private readonly requestedUserKey = 'requested-userId';

  readonly activeSession = new ObservableValue<ActiveSession>({ status: 'opening' }, PUBLISHER_KEY);

  private controller?: AbortController;

  private lock?: Promise<ReleaseLock | undefined>;

  private closing: Promise<boolean> = Promise.resolve(true);

  private client?: Promise<InitializeClientResult>;

  select(userId: string): void {
    sessionStorage.setItem(this.requestedUserKey, userId);
  }

  restore(): Promise<void> {
    const requested = sessionStorage.getItem(this.requestedUserKey);
    if (requested) return this.activate(requested);

    const userId = sessionStorage.getItem(this.selectedUserKey) ?? getLastActiveUserId();
    if (!userId) return this.deactivate();
    return this.open(userId, false);
  }

  activate(userId: string): Promise<void> {
    return this.open(userId, true);
  }

  private async open(userId: string, takeover: boolean): Promise<void> {
    const state = this.activeSession.read;
    if (state.status === 'active' && state.session.userId === userId) return;
    if (state.status === 'cleanup-failed') return;

    if (takeover) this.select(userId);
    const closing = this.stop();
    const controller = new AbortController();
    this.controller = controller;
    const closed = await closing;
    if (!closed || controller.signal.aborted) return;

    const session = sessionStore.sessions.read.find((s) => s.userId === userId);
    if (!session || session.expired) {
      await this.deactivate();
      return;
    }

    this.lock = this.acquire(userId, takeover, controller);
    let release;
    try {
      release = await this.lock;
    } catch {
      if (this.controller === controller) {
        this.activeSession.publish(PUBLISHER_KEY, { status: 'blocked', userId });
      }
      return;
    }
    if (controller.signal.aborted) return;
    if (!release || !sessionStore.getAccessToken(session)) {
      await this.deactivate();
      return;
    }

    this.publishSession(session, controller.signal);
  }

  private publishSession(session: Session, signal: AbortSignal): void {
    const { userId } = session;
    sessionStorage.setItem(this.selectedUserKey, userId);
    sessionStorage.removeItem(this.requestedUserKey);
    setLastActiveUserId(userId);
    const unsubscribe = sessionStore.sessions.subscribe(() => {
      if (!sessionStore.getAccessToken(session)) this.deactivate();
    });
    signal.addEventListener('abort', unsubscribe, { once: true });
    this.activeSession.publish(PUBLISHER_KEY, { status: 'active', session });
  }

  private async acquire(
    userId: string,
    takeover: boolean,
    controller: AbortController
  ): Promise<ReleaseLock | undefined> {
    const name = `session:${userId}`;
    const channel = new BroadcastChannel(name);
    const { signal } = controller;
    signal.addEventListener('abort', () => channel.close(), { once: true });
    if (takeover || !navigator.locks) channel.postMessage('release');

    const release = await SessionManager.claimLock(name, takeover, controller);
    if (!release || signal.aborted) return release;

    channel.onmessage = (event) => {
      if (event.data === 'release') this.deactivate();
    };
    return release;
  }

  private static async claimLock(
    name: string,
    takeover: boolean,
    controller: AbortController
  ): Promise<ReleaseLock | undefined> {
    if (!navigator.locks) return () => Promise.resolve();
    if (!takeover) return requestLock(name, { ifAvailable: true });

    const timeout = window.setTimeout(() => controller.abort(), TAKEOVER_TIMEOUT);
    try {
      return await requestLock(name, { signal: controller.signal });
    } finally {
      window.clearTimeout(timeout);
    }
  }

  initialize(): Promise<InitializeClientResult> {
    const state = this.activeSession.read;
    if (state.status !== 'active') throw new Error('No active session.');
    if (!this.client) {
      const client = initializeClient(state.session, (failure) => {
        if (this.client === client) this.deactivate(failure);
      });
      this.client = client;
      client.catch(() => {
        if (this.client === client) this.client = undefined;
      });
    }
    return this.client;
  }

  prepareSwitch(userId: string): Promise<boolean> {
    this.select(userId);
    return this.stop();
  }

  async logout(session: Session): Promise<void> {
    await logout(session);
    await this.removeFromDevice(session);
  }

  async removeFromDevice(session: Session): Promise<void> {
    const state = this.activeSession.read;
    if (state.status !== 'active' || state.session !== session) return;
    await this.deactivate('logout');
  }

  async deactivate(failure?: TokenFailure): Promise<void> {
    sessionStorage.removeItem(this.selectedUserKey);
    sessionStorage.removeItem(this.requestedUserKey);
    const closed = await this.stop(failure);
    if (closed && !this.controller) {
      this.activeSession.publish(PUBLISHER_KEY, {
        status: failure === 'locked' ? 'locked' : 'inactive',
      });
    }
  }

  private stop(failure?: TokenFailure): Promise<boolean> {
    const state = this.activeSession.read;
    if (state.status === 'cleanup-failed') return this.closing;
    this.activeSession.publish(PUBLISHER_KEY, { status: 'opening' });
    if (!this.controller) return this.closing;

    this.controller.abort();
    this.controller = undefined;
    if (!this.lock) return this.closing;

    const { client, lock } = this;
    this.client = undefined;
    this.lock = undefined;
    const remove = failure === 'logout' && state.status === 'active' ? state.session : undefined;
    this.closing = this.dispose(client, lock, remove);
    return this.closing;
  }

  private async dispose(
    client: Promise<InitializeClientResult> | undefined,
    lock: Promise<ReleaseLock | undefined>,
    remove?: Session
  ): Promise<boolean> {
    const result = await client?.catch(() => undefined);
    const release = await lock.catch(() => undefined);
    try {
      result?.dispose();
      if (remove) {
        await deleteClientCryptoStorage(remove);
        await deleteClientStorage(remove);
        clearUserLocalStorage(remove.userId);
        await sessionStore.remove(remove);
        window.location.reload();
      }
      await release?.();
      return true;
    } catch {
      this.activeSession.publish(PUBLISHER_KEY, { status: 'cleanup-failed' });
      return false;
    }
  }
}

export const sessionManager = new SessionManager();
