import assert from 'node:assert/strict';
import { hash, sign, verify } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { env } from 'node:process';
import { load } from 'js-yaml';

const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url)));
const prefix = `Cinny-${version}-`;
const channels = {
  'latest.yml': [`${prefix}win-x64.exe`, `${prefix}win-arm64.exe`],
  'latest-mac.yml': [`${prefix}mac-universal.zip`, `${prefix}mac-universal.dmg`],
  'latest-linux.yml': [`${prefix}linux-x86_64.AppImage`],
};

export function prepareRelease(dir, { tag, publicKey, privateKey } = {}) {
  if (tag) {
    assert.equal(tag, `v${version}`, 'Release tag must match package.json');
    assert(publicKey && privateKey, 'Missing desktop update signing keys');
  }

  const packages = Object.values(channels).flat();
  const artifacts = [
    ...packages,
    ...packages.filter((name) => !name.endsWith('.AppImage')).map((name) => `${name}.blockmap`),
    `${prefix}win-x64.msi`,
    `${prefix}linux-amd64.deb`,
    ...Object.keys(channels),
  ].sort();
  assert.deepEqual(readdirSync(dir).sort(), artifacts, 'Unexpected or missing desktop artifacts');

  const read = (name) => readFileSync(join(dir, name));
  const checksums = [];
  const digests = new Map();
  artifacts.forEach((name) => {
    const data = read(name);
    assert(data.length, `Empty artifact: ${name}`);
    checksums.push(`${hash('sha256', data)}  ${name}\n`);
    if (packages.includes(name)) digests.set(name, hash('sha512', data, 'base64'));
  });

  Object.entries(channels).forEach(([name, targets]) => {
    const { version: releaseVersion, files } = load(read(name).toString('utf8'));
    assert.equal(releaseVersion, version, `Wrong version in ${name}`);
    assert.deepEqual(
      files.map(({ url }) => url).sort(),
      [...targets].sort(),
      `Wrong targets in ${name}`
    );
    files.forEach(({ url, sha512 }) => {
      assert.equal(sha512, digests.get(url), `Checksum mismatch for ${url}`);
    });
  });

  if (!tag) return;
  const signFile = (name, data) => {
    const signature = sign(null, data, privateKey);
    assert(verify(null, data, publicKey, signature), `Invalid signature for ${name}`);
    const encoded = signature.toString('base64');
    writeFileSync(join(dir, `${name}.sig`), encoded);
    checksums.push(`${hash('sha256', encoded)}  ${name}.sig\n`);
  };
  Object.keys(channels).forEach((name) => signFile(name, read(name)));
  const sums = 'desktop-SHA256SUMS';
  writeFileSync(join(dir, sums), checksums.join(''));
  signFile(sums, read(sums));
}

if (import.meta.main) {
  prepareRelease('artifacts', {
    tag: env.RELEASE_TAG,
    publicKey: env.CINNY_UPDATE_PUBLIC_KEY,
    privateKey: env.CINNY_UPDATE_PRIVATE_KEY,
  });
}
