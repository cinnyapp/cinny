import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { arch } from 'node:process';
import { test } from 'node:test';
import { checkForUpdates } from '../dist/updater.js';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const feed = {
  url: 'https://updates.invalid/',
  publicKey: publicKey.export({ format: 'pem', type: 'spki' }),
};
const target = `win-${arch}.exe`;
const manifest = `version: 5.0.4\nfiles:\n  - url: Cinny-5.0.4-${target}\n    sha512: test\n`;
const signature = sign(null, Buffer.from(manifest), privateKey).toString('base64');

function fixture({
  metadata = manifest,
  sig = signature,
  available = true,
  platform = 'win32',
} = {}) {
  const events = [];
  const updater = Object.assign(new EventEmitter(), {
    setFeedURL(options) {
      const executor = {
        request: async ({ path }) => (path.includes('.yml.sig') ? sig : metadata),
      };
      const Provider = options.updateProvider;
      this.provider = new Provider(options, this, { executor, platform });
    },
    async checkForUpdates() {
      events.push('check');
      const updateInfo = await this.provider.getLatestVersion();
      return { isUpdateAvailable: available, updateInfo };
    },
    async downloadUpdate() {
      events.push('download');
    },
    quitAndInstall(silent, restart) {
      events.push(['install', silent, restart]);
    },
  });
  const run = (accept) =>
    checkForUpdates(
      updater,
      feed,
      async (version) => {
        events.push(['confirm', version]);
        return accept;
      },
      () => events.push('error')
    );
  return { updater, events, run };
}

test('rejects missing, invalid and mismatched signatures before prompting', async () => {
  await Promise.all(
    [{ sig: '' }, { sig: 'invalid' }, { metadata: manifest.replace('5.0.4', '6.0.0') }].map(
      async (options) => {
        const { run, events } = fixture(options);
        await run(true);
        assert.deepEqual(events, ['check', 'error']);
      }
    )
  );
});

test('rejects signed metadata without a matching package and checksum', async () => {
  await Promise.all(
    [manifest.replace(target, 'wrong.exe'), manifest.replace('sha512: test', '')].map(
      async (metadata) => {
        const sig = sign(null, Buffer.from(metadata), privateKey).toString('base64');
        const { run, events } = fixture({ metadata, sig });
        await run(true);
        assert.deepEqual(events, ['check', 'error']);
      }
    )
  );
});

test('a failed download never installs or reports the same error twice', async () => {
  const { updater, events, run } = fixture();
  updater.downloadUpdate = async () => {
    const error = new Error('Checksum mismatch');
    updater.emit('error', error);
    throw error;
  };
  await run(true);
  assert.deepEqual(events, ['check', ['confirm', '5.0.4'], 'error']);
});

test('does nothing when current and never downloads after a decline', async () => {
  const current = fixture({ available: false });
  await current.run(true);
  assert.deepEqual(current.events, ['check']);
  const { updater, run, events } = fixture();
  await run(false);
  assert.equal(updater.autoDownload, false);
  assert.equal(updater.autoInstallOnAppQuit, false);
  assert.deepEqual(events, ['check', ['confirm', '5.0.4']]);
});

test('downloads only after approval and requests an immediate restart', async () => {
  const { run, events } = fixture();
  await run(true);
  assert.deepEqual(events, ['check', ['confirm', '5.0.4'], 'download', ['install', true, true]]);
});

test('recognizes the universal macOS ZIP and Linux AppImage names from electron-builder', async () => {
  const packages = [
    ['darwin', 'mac-universal.zip'],
    ['linux', `linux-${arch === 'x64' ? 'x86_64' : arch}.AppImage`],
  ];
  await Promise.all(
    packages.map(async ([platform, name]) => {
      const metadata = manifest.replace(target, name);
      const sig = sign(null, Buffer.from(metadata), privateKey).toString('base64');
      const { run, events } = fixture({ metadata, sig, platform });
      await run(false);
      assert.deepEqual(events, ['check', ['confirm', '5.0.4']]);
    })
  );
});
