import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { env } from 'node:process';
import { test } from 'node:test';

test('Mac App Store packaging requires a provisioning profile', async () => {
  env.CINNY_MAS = 'true';
  delete env.MAS_PROVISIONING_PROFILE_PATH;
  await assert.rejects(import('../builder.js?missing'), /MAS_PROVISIONING_PROFILE_PATH/);
  env.MAS_PROVISIONING_PROFILE_PATH = join(tmpdir(), 'missing.provisionprofile');
  await assert.rejects(import('../builder.js?invalid'), /MAS_PROVISIONING_PROFILE_PATH/);
});

test('Mac App Store packages require signing and exclude the direct updater', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'cinny-mas-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const profile = join(dir, 'Cinny.provisionprofile');
  writeFileSync(profile, 'fixture');
  env.CINNY_MAS = 'true';
  env.MAS_PROVISIONING_PROFILE_PATH = profile;
  env.CINNY_UPDATE_PUBLIC_KEY = 'unused.pub';
  env.GITHUB_RUN_NUMBER = '42';
  env.GITHUB_RUN_ATTEMPT = '2';
  const { default: config } = await import('../builder.js?store');
  assert.equal(config.appId, 'in.cinny.desktop');
  assert.equal(config.forceCodeSigning, true);
  assert.equal(config.buildVersion, '42.2');
  assert.equal(config.mac.identity, undefined);
  assert.deepEqual(config.mac.target, [{ target: 'mas', arch: ['universal'] }]);
  assert.equal(config.mas.provisioningProfile, profile);
  assert.equal(config.mas.entitlements, 'build/entitlements.mas.plist');
  assert.equal(config.mas.entitlementsInherit, 'build/entitlements.mas.inherit.plist');
  assert.equal(config.extraMetadata.cinnyUpdates, undefined);
  assert.equal(config.publish, null);
  assert.ok(config.files.includes('!dist/updater.js'));
});

test('direct macOS builds still produce universal DMG and ZIP files', async () => {
  delete env.CINNY_MAS;
  delete env.CINNY_UPDATE_PUBLIC_KEY;
  const { default: config } = await import('../builder.js?direct');
  assert.equal(config.mas, undefined);
  assert.equal(config.buildVersion, undefined);
  assert.deepEqual(config.mac.target, [
    { target: 'dmg', arch: ['universal'] },
    { target: 'zip', arch: ['universal'] },
  ]);
});
