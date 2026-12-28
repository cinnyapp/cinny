import assert from 'node:assert/strict';
import { generateKeyPairSync, hash, verify } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { prepareRelease } from '../scripts/release.mjs';

const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url)));
const tag = `v${version}`;
const keys = generateKeyPairSync('ed25519', {
  publicKeyEncoding: { format: 'pem', type: 'spki' },
  privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
});

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'cinny-release-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const path = (name) => join(dir, name);
  const create = (name) => writeFileSync(path(name), name);
  const channels = {
    'latest.yml': ['win-x64.exe', 'win-arm64.exe'],
    'latest-mac.yml': ['mac-universal.zip', 'mac-universal.dmg'],
    'latest-linux.yml': ['linux-x86_64.AppImage'],
  };
  Object.entries(channels).forEach(([channel, targets]) => {
    const files = targets.map((target) => {
      const url = `Cinny-${version}-${target}`;
      create(url);
      if (!url.endsWith('.AppImage')) create(`${url}.blockmap`);
      return { url, sha512: hash('sha512', url, 'base64') };
    });
    writeFileSync(path(channel), JSON.stringify({ version, files }));
  });
  create(`Cinny-${version}-win-x64.msi`);
  create(`Cinny-${version}-linux-amd64.deb`);
  return { dir, path };
}

test('refuses wrong tags, missing signing credentials and unrelated keys', (t) => {
  const { dir } = fixture(t);
  assert.throws(() => prepareRelease(dir, { tag: 'v0.0.0', ...keys }), /tag/);
  assert.throws(() => prepareRelease(dir, { tag }), /key/i);
  const other = generateKeyPairSync('ed25519');
  assert.throws(
    () => prepareRelease(dir, { tag, ...keys, publicKey: other.publicKey }),
    /signature/i
  );
});

test('refuses missing or unexpected files and modified packages', (t) => {
  const { dir, path } = fixture(t);
  writeFileSync(path('unrelated.txt'), 'extra');
  assert.throws(() => prepareRelease(dir), /artifacts/i);
  rmSync(path('unrelated.txt'));
  writeFileSync(path(`Cinny-${version}-win-arm64.exe`), 'changed');
  assert.throws(() => prepareRelease(dir), /checksum/i);
  rmSync(path(`Cinny-${version}-win-x64.msi`));
  assert.throws(() => prepareRelease(dir), /artifacts/i);
});

test('rejects the wrong channel version or a missing architecture', (t) => {
  const { dir, path } = fixture(t);
  const file = path('latest.yml');
  const info = JSON.parse(readFileSync(file));
  writeFileSync(file, JSON.stringify({ ...info, version: '0.0.0' }));
  assert.throws(() => prepareRelease(dir), /version/i);
  writeFileSync(file, JSON.stringify({ ...info, files: info.files.slice(1) }));
  assert.throws(() => prepareRelease(dir), /targets/i);
});

test('validates dry runs and signs each channel and the full checksum list on release', (t) => {
  const { dir, path } = fixture(t);
  prepareRelease(dir);
  prepareRelease(dir, { tag, ...keys });
  const checksums = readFileSync(path('desktop-SHA256SUMS'), 'utf8').trim().split('\n');
  assert.equal(checksums.length, 17);
  checksums.forEach((line) => {
    const [digest, name] = line.split('  ');
    assert.equal(hash('sha256', readFileSync(path(name))), digest);
  });
  ['latest.yml', 'latest-mac.yml', 'latest-linux.yml', 'desktop-SHA256SUMS'].forEach((name) => {
    const signature = Buffer.from(readFileSync(path(`${name}.sig`), 'utf8'), 'base64');
    assert.ok(verify(null, readFileSync(path(name)), keys.publicKey, signature));
  });
});
