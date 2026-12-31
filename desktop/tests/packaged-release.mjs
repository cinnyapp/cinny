import assert from 'node:assert/strict';
import { createPublicKey, hash, sign } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { arch, platform } from 'node:process';
import { test } from 'node:test';
import { extractFile } from '@electron/asar';
import { load } from 'js-yaml';
import { checkForUpdates } from '../dist/updater.js';

const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url)));
const release = 'desktop/release';
const resources = {
  win32: 'win-unpacked/resources',
  darwin: 'mac-universal/Cinny.app/Contents/Resources',
  linux: 'linux-unpacked/resources',
}[platform];

function inspect(dir) {
  const archive = join(dir, 'app.asar');
  const metadata = JSON.parse(extractFile(archive, 'package.json'));
  assert.equal(metadata.version, version);
  ['index.html', 'config.json', 'public/element-call/config.json', 'sw.js'].forEach((file) => {
    assert.deepEqual(
      extractFile(archive, join('renderer', file)),
      readFileSync(new URL(`../../dist/${file}`, import.meta.url))
    );
  });
  return metadata.cinnyUpdates;
}

test('managed installers exclude the direct updater', { skip: platform === 'darwin' }, () => {
  const dir = join('desktop/managed', resources);
  assert.equal(inspect(dir), undefined);
  assert.equal(existsSync(join(dir, 'app-update.yml')), false);
  assert.throws(
    () => extractFile(join(dir, 'app.asar'), join('dist', 'updater.js')),
    /not found|find file/i
  );
});

const privateKey = readFileSync(0, 'utf8');
const publicKey = createPublicKey(privateKey).export({ type: 'spki', format: 'pem' });
const channel = { win32: 'latest.yml', darwin: 'latest-mac.yml', linux: 'latest-linux.yml' }[
  platform
];
const manifest = readFileSync(join(release, channel));
const signature = sign(null, manifest, privateKey).toString('base64');

function inspectDirect(folder) {
  const dir = join(release, folder);
  const feed = inspect(dir);
  assert.equal(feed.publicKey, publicKey);
  assert.equal(feed.manualDownload, platform === 'darwin');
  const update = load(readFileSync(join(dir, 'app-update.yml'), 'utf8'));
  assert.equal(update.provider, 'generic');
  assert.equal(update.url, feed.url);
  assert.deepEqual(
    extractFile(join(dir, 'app.asar'), join('dist', 'updater.js')),
    readFileSync(new URL('../dist/updater.js', import.meta.url))
  );
  return feed;
}

test('direct downloads include the rehearsal key and verify the generated update channel', async () => {
  const feed = inspectDirect(resources);
  if (platform === 'win32') inspectDirect('win-arm64-unpacked/resources');
  const executor = {
    async request({ path }) {
      if (path === `/${channel}.sig`) return signature;
      assert.equal(path, `/${channel}`);
      return manifest.toString('utf8');
    },
  };
  const updater = Object.assign(new EventEmitter(), {
    setFeedURL({ updateProvider: Provider }) {
      this.provider = new Provider({}, this, { platform, executor });
    },
    async checkForUpdates() {
      const info = await this.provider.getLatestVersion();
      assert.equal(info.version, version);
      assert.equal(info.files.length, 1);
      const [file] = info.files;
      const target = {
        win32: `win-${arch}.exe`,
        darwin: 'mac-universal.dmg',
        linux: 'linux-x86_64.AppImage',
      }[platform];
      assert.equal(file.url, `Cinny-${version}-${target}`);
      assert.equal(hash('sha512', readFileSync(join(release, file.url)), 'base64'), file.sha512);
      return { isUpdateAvailable: true, updateInfo: info };
    },
  });
  const prompts = [];
  await checkForUpdates(
    updater,
    { ...feed, url: 'https://updates.invalid/' },
    async (next) => {
      prompts.push(next);
      return false;
    },
    (error) => {
      throw error;
    },
    feed.manualDownload ? {} : undefined
  );
  assert.deepEqual(prompts, [version]);
});
