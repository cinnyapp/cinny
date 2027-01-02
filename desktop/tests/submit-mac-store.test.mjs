import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { submitMacStore } from '../scripts/submit-mac-store.mjs';

const settings = {
  CINNY_MAC_STORE_SUBMISSION: 'automatic',
  MAS_BUILD_VERSION: '42.2',
  MAS_BUNDLE_ID: 'in.cinny.desktop',
  APP_STORE_CONNECT_KEY_ID: 'ABC1234567',
  APP_STORE_CONNECT_ISSUER_ID: 'issuer',
  APP_STORE_CONNECT_PRIVATE_KEY: generateKeyPairSync('ec', {
    namedCurve: 'P-256',
  }).privateKey.export({
    type: 'pkcs8',
    format: 'pem',
  }),
};

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'cinny-store-'));
  t.after(() => rmSync(dir, { recursive: true }));
  writeFileSync(join(dir, 'Cinny.pkg'), 'fixture');
  const upload = t.mock.fn();
  const api = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected API request'));
  const run = (overrides) => submitMacStore(dir, { ...settings, ...overrides }, upload);
  return { dir, upload, api, run };
}

test('rejects disabled submissions, missing credentials and ambiguous packages before upload', async (t) => {
  const { dir, upload, api, run } = setup(t);
  await assert.rejects(run({ CINNY_MAC_STORE_SUBMISSION: 'disabled' }), /mode/);
  await assert.rejects(run({ APP_STORE_CONNECT_PRIVATE_KEY: '' }), /PRIVATE_KEY/);
  await assert.rejects(run({ APP_STORE_CONNECT_KEY_ID: '../key' }), /KEY_ID/);
  writeFileSync(join(dir, 'extra.pkg'), 'extra');
  await assert.rejects(run(), /one PKG/);
  assert.equal(upload.mock.callCount(), 0);
  assert.equal(api.mock.callCount(), 0);
});

test('manual runs cannot automatically send a build to App Review', async (t) => {
  const { upload, api, run } = setup(t);
  await assert.rejects(run({ GITHUB_EVENT_NAME: 'workflow_dispatch' }), /draft/);
  assert.equal(upload.mock.callCount(), 0);
  assert.equal(api.mock.callCount(), 0);
});

test('draft uploads the PKG with a temporary key and makes no review requests', async (t) => {
  const { dir, upload, api, run } = setup(t);
  let keyPath;
  upload.mock.mockImplementation((command, args, options) => {
    assert.equal(command, 'xcrun');
    assert.deepEqual(args.slice(0, 6), [
      'altool',
      '--upload-app',
      '-f',
      join(dir, 'Cinny.pkg'),
      '--type',
      'macos',
    ]);
    keyPath = join(options.cwd, 'private_keys', 'AuthKey_ABC1234567.p8');
    assert.equal(readFileSync(keyPath, 'utf8'), settings.APP_STORE_CONNECT_PRIVATE_KEY);
    assert.equal(options.env.APP_STORE_CONNECT_PRIVATE_KEY, undefined);
  });
  await run({ GITHUB_EVENT_NAME: 'workflow_dispatch', CINNY_MAC_STORE_SUBMISSION: 'draft' });
  assert.equal(existsSync(keyPath), false);
  assert.equal(api.mock.callCount(), 0);
});

const version = {
  id: 'version',
  attributes: { appVersionState: 'PREPARE_FOR_SUBMISSION' },
  relationships: { build: { data: null } },
};
const build = { type: 'builds', id: 'build' };
const submission = { type: 'reviewSubmissions', id: 'review' };

function respond(api, ...responses) {
  api.mock.mockImplementation(() => {
    assert.ok(responses.length, 'Unexpected API request');
    const data = responses.shift();
    return data === null ? new Response(null, { status: 204 }) : Response.json({ data });
  });
}

test('automatic mode leaves missing versions, selected builds and pending reviews alone', async (t) => {
  const { upload, api, run } = setup(t);
  const apps = [{ id: 'app' }];
  respond(api, apps, []);
  await assert.rejects(run(), /version/);
  respond(api, apps, [{ ...version, relationships: { build: { data: build } } }]);
  await assert.rejects(run(), /selected/);
  respond(api, apps, [version], [submission]);
  await assert.rejects(run(), /pending/);
  assert.equal(upload.mock.callCount(), 0);
});

test('automatic mode stops on an invalid build before changing the listing', async (t) => {
  const { api, run } = setup(t);
  respond(api, [{ id: 'app' }], [version], [], [{ attributes: { processingState: 'INVALID' } }]);
  await assert.rejects(run(), /INVALID/);
  assert.equal(api.mock.callCount(), 4);
});

test('automatic mode never supplies encryption answers or replaces a newly selected build', async (t) => {
  const { api, run } = setup(t);
  const valid = { ...build, attributes: { processingState: 'VALID' } };
  const initial = [[{ id: 'app' }], [version], []];
  respond(api, ...initial, [valid]);
  await assert.rejects(run(), /export compliance/);
  valid.attributes.usesNonExemptEncryption = false;
  respond(api, ...initial, [valid], [{ ...version, relationships: { build: { data: build } } }]);
  await assert.rejects(run(), /selected/);
  assert.ok(api.mock.calls.every(({ arguments: [, options] }) => options.method === 'GET'));
});

test('a failed upload removes the temporary key and stops before build selection', async (t) => {
  const { upload, api, run } = setup(t);
  respond(api, [{ id: 'app' }], [version], []);
  upload.mock.mockImplementation(() => {
    throw new Error('Upload failed');
  });
  await assert.rejects(run(), /Upload failed/);
  assert.equal(existsSync(upload.mock.calls[0].arguments[2].cwd), false);
  assert.equal(api.mock.callCount(), 3);
});

test('automatic mode selects the exact macOS build and submits only its version', async (t) => {
  const { upload, api, run } = setup(t);
  respond(
    api,
    [{ id: 'app' }],
    [version],
    [],
    [{ ...build, attributes: { processingState: 'VALID', usesNonExemptEncryption: true } }],
    [version],
    null,
    submission,
    { id: 'item' },
    {
      attributes: { appVersionState: 'READY_FOR_REVIEW' },
      relationships: { build: { data: build } },
    },
    submission
  );
  await run();
  assert.equal(upload.mock.callCount(), 1);
  const calls = api.mock.calls.map(({ arguments: [url, options] }) => ({
    url: new URL(url),
    body: options.body && JSON.parse(options.body).data,
    method: options.method,
  }));
  assert.equal(calls[0].url.searchParams.get('filter[bundleId]'), settings.MAS_BUNDLE_ID);
  assert.equal(calls[3].url.searchParams.get('filter[preReleaseVersion.platform]'), 'MAC_OS');
  assert.equal(calls[3].url.searchParams.get('filter[version]'), '42.2');
  assert.equal(
    calls[3].url.searchParams.get('filter[preReleaseVersion.version]'),
    calls[1].url.searchParams.get('filter[versionString]')
  );
  assert.deepEqual(
    calls.filter(({ body }) => body).map(({ method, url }) => [method, url.pathname]),
    [
      ['PATCH', '/v1/appStoreVersions/version/relationships/build'],
      ['POST', '/v1/reviewSubmissions'],
      ['POST', '/v1/reviewSubmissionItems'],
      ['PATCH', '/v1/reviewSubmissions/review'],
    ]
  );
  assert.deepEqual(calls[5].body, build);
  assert.deepEqual(calls[7].body.relationships.appStoreVersion.data, {
    type: 'appStoreVersions',
    id: 'version',
  });
  assert.deepEqual(calls[9].body, { ...submission, attributes: { submitted: true } });
});
