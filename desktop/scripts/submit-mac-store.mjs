import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createPrivateKey, sign } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { env } from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';

const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url)));
const platform = 'MAC_OS';

function uploadPackage(pkg, keyId, issuer, privateKey, execute) {
  const cwd = mkdtempSync(join(tmpdir(), 'cinny-upload-'));
  try {
    mkdirSync(join(cwd, 'private_keys'));
    writeFileSync(join(cwd, 'private_keys', `AuthKey_${keyId}.p8`), privateKey, { mode: 0o600 });
    const childEnv = { ...env };
    delete childEnv.APP_STORE_CONNECT_PRIVATE_KEY;
    execute(
      'xcrun',
      [
        'altool',
        '--upload-app',
        '-f',
        pkg,
        '--type',
        'macos',
        '--apiKey',
        keyId,
        '--apiIssuer',
        issuer,
      ],
      { cwd, env: childEnv, stdio: 'inherit' }
    );
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

function connect(keyId, issuer, privateKey) {
  const key = createPrivateKey(privateKey);
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = encode({ alg: 'ES256', kid: keyId, typ: 'JWT' });
  return async (path, method = 'GET', data = undefined) => {
    const iat = Math.floor(Date.now() / 1000);
    const payload = encode({ iss: issuer, iat, exp: iat + 600, aud: 'appstoreconnect-v1' });
    const token = `${header}.${payload}`;
    const signature = sign('sha256', Buffer.from(token), { key, dsaEncoding: 'ieee-p1363' });
    const response = await fetch(`https://api.appstoreconnect.apple.com/v1/${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}.${signature.toString('base64url')}`,
        'Content-Type': 'application/json',
      },
      body: data && JSON.stringify({ data }),
      signal: AbortSignal.timeout(30000),
    });
    if (response.status === 204) return undefined;
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new Error(
        `App Store Connect ${method} ${path} (${response.status}): ${
          error?.errors?.[0]?.detail ?? response.statusText
        }`
      );
    }
    return (await response.json()).data;
  };
}

async function poll(check, attempts, interval) {
  const result = await check();
  if (result) return result;
  assert(
    attempts > 1,
    'Timed out waiting for App Store Connect. Check the uploaded build manually.'
  );
  await delay(interval);
  return poll(check, attempts - 1, interval);
}

async function getVersion(request, app) {
  const versions = await request(
    `apps/${app}/appStoreVersions?filter[platform]=${platform}&filter[versionString]=${version}&include=build`
  );
  assert(
    versions.length === 1 && versions[0].attributes.appVersionState === 'PREPARE_FOR_SUBMISSION',
    `Prepare the macOS version ${version} in App Store Connect first.`
  );
  assert(
    versions[0].relationships.build.data === null,
    'A build is already selected for this version.'
  );
  return versions[0].id;
}

async function submitReview(request, app, versionId, buildNumber) {
  const query = new URLSearchParams({
    'filter[app]': app,
    'filter[version]': buildNumber,
    'filter[preReleaseVersion.platform]': platform,
    'filter[preReleaseVersion.version]': version,
  });
  const build = await poll(
    async () => {
      const builds = await request(`builds?${query}`);
      assert(builds.length <= 1, 'Ambiguous App Store Connect build.');
      const [candidate] = builds;
      if (!candidate || candidate.attributes.processingState === 'PROCESSING') return undefined;
      const { processingState, usesNonExemptEncryption } = candidate.attributes;
      assert(processingState === 'VALID', `Build processing failed: ${processingState}`);
      assert(
        typeof usesNonExemptEncryption === 'boolean',
        'Complete export compliance in App Store Connect.'
      );
      return candidate.id;
    },
    90,
    30000
  );

  assert.equal(
    await getVersion(request, app),
    versionId,
    'App Store version changed during processing.'
  );
  const path = `appStoreVersions/${versionId}`;
  await request(`${path}/relationships/build`, 'PATCH', { type: 'builds', id: build });
  const { id } = await request('reviewSubmissions', 'POST', {
    type: 'reviewSubmissions',
    attributes: { platform },
    relationships: { app: { data: { type: 'apps', id: app } } },
  });
  const submission = { type: 'reviewSubmissions', id };
  await request('reviewSubmissionItems', 'POST', {
    type: 'reviewSubmissionItems',
    relationships: {
      reviewSubmission: { data: submission },
      appStoreVersion: { data: { type: 'appStoreVersions', id: versionId } },
    },
  });
  await poll(
    async () => {
      const current = await request(`${path}?include=build`);
      assert.equal(
        current.relationships.build.data?.id,
        build,
        'Selected build changed before review.'
      );
      return current.attributes.appVersionState === 'READY_FOR_REVIEW';
    },
    24,
    5000
  );
  await request(`reviewSubmissions/${id}`, 'PATCH', {
    ...submission,
    attributes: { submitted: true },
  });
}

export async function submitMacStore(dir, settings, execute = execFileSync) {
  const {
    CINNY_MAC_STORE_SUBMISSION: mode,
    MAS_BUILD_VERSION: buildNumber,
    MAS_BUNDLE_ID: bundleId,
    APP_STORE_CONNECT_KEY_ID: keyId,
    APP_STORE_CONNECT_ISSUER_ID: issuer,
    APP_STORE_CONNECT_PRIVATE_KEY: privateKey,
  } = settings;
  assert(mode === 'automatic' || mode === 'draft', 'Expected draft or automatic submission mode.');
  assert(
    settings.GITHUB_EVENT_NAME !== 'workflow_dispatch' || mode === 'draft',
    'Manual uploads must use draft mode.'
  );
  assert(/^[A-Z0-9]{10}$/.test(keyId), 'Invalid APP_STORE_CONNECT_KEY_ID');
  assert(issuer?.trim(), 'Missing APP_STORE_CONNECT_ISSUER_ID');
  assert(privateKey?.trim(), 'Missing APP_STORE_CONNECT_PRIVATE_KEY');
  assert(bundleId && /^\d+\.\d+$/.test(buildNumber), 'Missing signed app details.');
  const files = readdirSync(dir, { withFileTypes: true });
  assert(
    files.length === 1 && files[0].isFile() && files[0].name.endsWith('.pkg'),
    'Expected one PKG.'
  );
  const pkg = resolve(dir, files[0].name);
  if (mode === 'draft') {
    uploadPackage(pkg, keyId, issuer, privateKey, execute);
    return;
  }

  const request = connect(keyId, issuer, privateKey);
  const apps = await request(`apps?filter[bundleId]=${encodeURIComponent(bundleId)}`);
  assert.equal(apps.length, 1, 'Expected one App Store Connect app matching the bundle ID.');
  const app = apps[0].id;
  const versionId = await getVersion(request, app);
  const pending = await request(
    `apps/${app}/reviewSubmissions?filter[platform]=${platform}&filter[state]=READY_FOR_REVIEW,WAITING_FOR_REVIEW,IN_REVIEW,UNRESOLVED_ISSUES,CANCELING,COMPLETING`
  );
  assert(!pending.length, 'Resolve the pending macOS review in App Store Connect first.');
  uploadPackage(pkg, keyId, issuer, privateKey, execute);
  await submitReview(request, app, versionId, buildNumber);
}

if (import.meta.main) {
  await submitMacStore('mac-store-package', env);
}
