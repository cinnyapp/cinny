import { readFileSync } from 'node:fs';
import { APP_ID } from './dist/protocol.js';

const { version, description, author, license } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8')
);

export default {
  appId: APP_ID,
  extraMetadata: {
    version,
    description,
    author: { name: author },
    license,
    homepage: 'https://cinny.in',
  },
  publish: null,
  directories: { output: 'release' },
  artifactName: `Cinny-${version}-\${os}-\${arch}.\${ext}`,
  files: ['dist/**/*.js', { from: '../dist', to: 'renderer' }, { from: '..', filter: ['LICENSE'] }],
  win: {
    target: [
      { target: 'nsis', arch: ['x64', 'arm64'] },
      { target: 'msi', arch: ['x64'] },
    ],
  },
  nsis: { buildUniversalInstaller: false },
  mac: {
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
    category: 'Network;InstantMessaging',
    maintainer: author,
    executableName: 'cinny',
    target: ['AppImage', 'deb'],
  },
  appImage: { executableArgs: [] },
};
