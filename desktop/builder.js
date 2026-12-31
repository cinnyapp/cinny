import { createPublicKey } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { env, platform } from 'node:process';
import { APP_ID } from './dist/protocol.js';

const { version, description, author, license } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8')
);

const updateUrl = 'https://github.com/cinnyapp/cinny/releases/latest/download/';
const mas = env.CINNY_MAS === 'true';
const profile = env.MAS_PROVISIONING_PROFILE_PATH;
if (mas && (!profile || !statSync(profile, { throwIfNoEntry: false })?.isFile())) {
  throw new Error('Set MAS_PROVISIONING_PROFILE_PATH to the Mac App Store provisioning profile.');
}
const adHoc = !mas && platform === 'darwin' && !env.CSC_LINK && !env.CSC_NAME;
const keyPath = mas ? undefined : env.CINNY_UPDATE_PUBLIC_KEY;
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
      cinnyUpdates: {
        url: updateUrl,
        publicKey: key.export({ format: 'pem', type: 'spki' }),
        manualDownload: adHoc,
      },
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
  appx: {
    artifactName: `Cinny-${version}-win-\${arch}.msix`,
    applicationId: 'Cinny',
    identityName: env.CINNY_STORE_IDENTITY_NAME,
    publisher: env.CINNY_STORE_PUBLISHER,
    publisherDisplayName: env.CINNY_STORE_PUBLISHER_DISPLAY_NAME,
    minVersion: '10.0.17763.0',
    capabilities: ['internetClient', 'microphone', 'webcam'],
  },
  ...(mas && {
    forceCodeSigning: true,
    buildVersion: env.GITHUB_RUN_NUMBER && `${env.GITHUB_RUN_NUMBER}.${env.GITHUB_RUN_ATTEMPT}`,
    mas: {
      type: 'distribution',
      provisioningProfile: resolve(profile),
      entitlements: 'build/entitlements.mas.plist',
      entitlementsInherit: 'build/entitlements.mas.inherit.plist',
    },
  }),
  mac: {
    ...(adHoc && {
      identity: '-',
      notarize: false,
      entitlements: 'build/entitlements.mac.adhoc.plist',
      entitlementsInherit: 'build/entitlements.mac.adhoc.plist',
    }),
    extraResources: ['build/trayTemplate.png', 'build/trayTemplate@2x.png'],
    category: 'public.app-category.social-networking',
    target: (mas ? ['mas'] : ['dmg', 'zip']).map((target) => ({ target, arch: ['universal'] })),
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
