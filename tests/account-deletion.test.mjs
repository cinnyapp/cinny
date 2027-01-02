import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  ssr: { noExternal: ['neurone'] },
});
after(() => vite.close());
const { getDeletionTarget, deleteAccount } = await vite.ssrLoadModule(
  '/src/app/features/settings/account/accountDeletion.ts'
);
const action = 'org.matrix.account_deactivate';
const reply =
  (body, status = 200) =>
  async () =>
    Response.json(body, { status });

test('failed discovery and unsafe management URLs never select direct deletion', async () => {
  const requests = [
    reply({}, 503),
    reply({}, 404),
    reply({ issuer: 'https://example.org' }),
    reply({ account_management_uri: 'data:text/plain,invalid' }),
    reply({ account_management_uri: 'https://user@accounts.example.org/' }),
  ];
  await Promise.all(requests.map((request) => assert.rejects(getDeletionTarget(request, action))));
});

test('only an unrecognized metadata endpoint selects direct deletion', async () => {
  const legacy = reply({ errcode: 'M_UNRECOGNIZED' }, 404);
  assert.equal(await getDeletionTarget(legacy, action), undefined);
  const metadata = { account_management_uri: 'https://example.org/manage?lang=en' };
  const dashboard = await getDeletionTarget(reply(metadata), action);
  assert.equal(dashboard.href, metadata.account_management_uri);
  const target = await getDeletionTarget(assert.fail, action, {
    ...metadata,
    account_management_actions_supported: [action],
  });
  assert.equal(target.href, `${metadata.account_management_uri}&action=${action}`);
});

test('failed and unconfirmed deletion leave the session intact', async () => {
  const requests = [
    reply({ errcode: 'M_FORBIDDEN' }, 403),
    reply({ errcode: 'M_UNKNOWN_TOKEN' }, 401),
    reply({ flows: [{ stages: ['m.oauth'] }] }, 401),
    reply({ flows: [{ stages: ['m.login.sso'] }] }, 401),
    reply({ flows: [{ stages: ['m.login.password'] }], completed: ['m.login.password'] }, 401),
    reply({}),
    reply({ id_server_unbind_result: 'success' }, 202),
  ];
  const clearSession = mock.fn();
  await Promise.all(
    requests.map((requestAuthJSON) =>
      assert.rejects(deleteAccount({ requestAuthJSON, clearSession }))
    )
  );
  assert.equal(clearSession.mock.callCount(), 0);
});

test('SSO requires a session and does not clear local data on challenge', async () => {
  const challenge = { session: 'example', flows: [{ stages: ['m.login.sso'] }] };
  const client = { requestAuthJSON: reply(challenge, 401), clearSession: assert.fail };
  assert.deepEqual(await deleteAccount(client), challenge);
});

test('a session revocation and deletion response share one cleanup', async () => {
  const { LogoutManager } = await vite.ssrLoadModule('/src/client/LogoutManager.ts');
  let revoke;
  const observable = {
    subscribe(callback) {
      revoke = () => callback(true);
      return mock.fn();
    },
  };
  const clearStorage = mock.fn(() => Promise.resolve());
  const reload = mock.fn();
  const manager = new LogoutManager(observable, assert.fail, clearStorage);
  globalThis.window = { location: { reload } };
  try {
    revoke();
    await manager.clearSession();
    assert.equal(clearStorage.mock.callCount(), 1);
    assert.equal(reload.mock.callCount(), 1);
  } finally {
    manager.dispose();
    delete globalThis.window;
  }
});

test('reauthentication preserves the erasure request and clears only on success', async () => {
  const challenge = { session: 'test', flows: [{ stages: ['m.login.password'] }] };
  const auth = { session: 'test', type: 'm.login.password', password: 'fake' };
  const clearSession = mock.fn();
  const requestAuthJSON = mock.fn(reply(challenge, 401));
  const client = { requestAuthJSON, clearSession };
  assert.deepEqual(await deleteAccount(client), challenge);
  assert.equal(clearSession.mock.callCount(), 0);
  requestAuthJSON.mock.mockImplementation(reply({ id_server_unbind_result: 'no-support' }));
  await deleteAccount(client, auth);
  assert.equal(clearSession.mock.callCount(), 1);
  const requests = requestAuthJSON.mock.calls.map(({ arguments: [request] }) => request);
  requests.forEach((request) => {
    assert.equal(request.path, '/_matrix/client/v3/account/deactivate');
    assert.equal(request.method, 'POST');
  });
  assert.deepEqual(
    requests.map((request) => JSON.parse(request.body)),
    [{ erase: true }, { erase: true, auth }]
  );
});
