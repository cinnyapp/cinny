import { createPublicKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { env } from 'node:process';
import { APP_ID } from './dist/protocol.js';

const { version, description, author, license } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8')
);

const updateUrl = 'https://github.com/cinnyapp/cinny/releases/latest/download/';
const keyPath = env.CINNY_UPDATE_PUBLIC_KEY;
const pem = keyPath && readFileSync(resolve(import.meta.dirname, '..', keyPath), 'utf8');
const key = pem?.startsWith('-----BEGIN PUBLIC KEY-----') && createPublicKey(pem);
if (keyPath && (!key || key.asymmetricKeyType !== 'ed25519')) {
  throw new Error('CINNY_UPDATE_PUBLIC_KEY must point to an Ed25519 public key');
}

export default {
  appId: APP_ID,
  extraMetadata: {
    version,
    description,
    author: { name: author },
    license,
    homepage: 'https://cinny.in',
    ...(key && {
      cinnyUpdates: { url: updateUrl, publicKey: key.export({ format: 'pem', type: 'spki' }) },
    }),
  },
  publish: key ? { provider: 'generic', url: updateUrl } : null,
  directories: { output: 'release' },
  artifactName: `Cinny-${version}-\${os}-\${arch}.\${ext}`,
  files: [
    'dist/**/*.js',
    'dist/preload.cjs',
    ...(key ? [] : ['!dist/updater.js', '!node_modules/**']),
    { from: '../dist', to: 'renderer' },
    { from: '..', filter: ['LICENSE'] },
  ],
  win: {
    extraResources: ['build/icon.ico'],
    target: [
      { target: 'nsis', arch: ['x64', 'arm64'] },
      ...(key ? [] : [{ target: 'msi', arch: ['x64'] }]),
    ],
  },
  nsis: { buildUniversalInstaller: false },
  mac: {
    extraResources: ['build/trayTemplate.png', 'build/trayTemplate@2x.png'],
    category: 'public.app-category.social-networking',
    target: [
      { target: 'dmg', arch: ['universal'] },
      { target: 'zip', arch: ['universal'] },
    ],
    extendInfo: {
      NSCameraUsageDescription: 'Cinny uses your camera for video calls.',
      NSMicrophoneUsageDescription: 'Cinny uses your microphone for voice and video calls.',
    },
  },
  linux: {
    extraResources: ['build/icon.png'],
    category: 'Network;InstantMessaging',
    maintainer: author,
    executableName: 'cinny',
    target: key ? ['AppImage'] : ['AppImage', 'deb'],
  },
  appImage: { executableArgs: [] },
};
