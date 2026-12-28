import { verify } from 'node:crypto';
import { arch } from 'node:process';
import type { AppUpdater } from 'electron-updater';
import { GenericProvider } from 'electron-updater/out/providers/GenericProvider.js';
import type { ProviderRuntimeOptions } from 'electron-updater/out/providers/Provider.js';

type Feed = { url: string; publicKey: string };

const targets = {
  win32: `win-${arch}.exe`,
  darwin: 'mac-universal.zip',
  linux: `linux-${arch === 'x64' ? 'x86_64' : arch}.AppImage`,
};

function signedProvider(feed: Feed) {
  return class extends GenericProvider {
    private readonly target: string;

    constructor(options: unknown, updater: AppUpdater, runtime: ProviderRuntimeOptions) {
      super({ provider: 'generic', url: feed.url }, updater, {
        ...runtime,
        isUseMultipleRangeRequest: false,
      });
      this.target = targets[runtime.platform];
    }

    protected async httpRequest(url: URL) {
      const signatureUrl = new URL(url);
      signatureUrl.pathname += '.sig';
      const [manifest, signature] = await Promise.all([
        super.httpRequest(url),
        super.httpRequest(signatureUrl),
      ]);
      if (
        !manifest ||
        !signature ||
        !verify(null, Buffer.from(manifest), feed.publicKey, Buffer.from(signature, 'base64'))
      ) {
        throw new Error('Invalid Cinny update signature');
      }
      return manifest;
    }

    async getLatestVersion() {
      const info = await super.getLatestVersion();
      const file = info.files.find(({ url }) => url === `Cinny-${info.version}-${this.target}`);
      if (!file?.sha512) throw new Error('Missing Cinny update package or checksum');
      return { ...info, files: [file] };
    }
  };
}

export async function checkForUpdates(
  updater: AppUpdater,
  feed: Feed,
  confirm: (version: string) => Promise<boolean>,
  reportError: (error: unknown, approved: boolean) => void
) {
  let approved = false;
  let failed = false;
  const fail = (error: unknown) => {
    if (failed) return;
    failed = true;
    reportError(error, approved);
  };
  Object.assign(updater, {
    autoDownload: false,
    autoInstallOnAppQuit: false,
    allowDowngrade: false,
    allowPrerelease: false,
    disableWebInstaller: true,
  });
  updater.once('error', fail);
  try {
    updater.setFeedURL({ provider: 'custom', updateProvider: signedProvider(feed) });
    const result = await updater.checkForUpdates();
    if (!result?.isUpdateAvailable || failed) return;
    approved = await confirm(result.updateInfo.version);
    if (!approved || failed) return;
    await updater.downloadUpdate();
    if (!failed) updater.quitAndInstall(true, true);
  } catch (error) {
    fail(error);
  }
}
