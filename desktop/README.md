# Cinny desktop

Run these commands from the repository root with the Node.js version in `.node-version`.

```sh
npm ci
npm ci --prefix desktop
npm run desktop:package
```

The package uses the version from the root `package.json` and the same `dist/` that self-hosters deploy. It includes the built copies of `config.json` and `call.config.json`. Packaging writes to `desktop/release/` and never publishes.

| Build host | Default packages                                   |
| ---------- | -------------------------------------------------- |
| Windows    | x64 MSI and separate x64 and ARM64 NSIS installers |
| macOS      | Universal DMG and ZIP                              |
| Linux      | AppImage and DEB for the host architecture         |

For a local smoke test, run `npm run desktop:package -- --dir` to skip installer creation. Set `CINNY_DESKTOP_EXECUTABLE` to the absolute path of the unpacked Cinny executable and run `npm run desktop:test:integration`. The test uses a temporary profile, a local Matrix fixture, and virtual media devices.

Without that variable, the same test runs the Electron preview after `npm run desktop:build`. Use `npm run desktop` for development with Vite.

## System tray

Open **User Settings → General → Desktop** in Electron. All three switches are off by default. Changes take effect immediately and apply to every account in the desktop profile.

- **Enable System Tray** adds the Cinny icon to the system tray or macOS menu bar.
- **Minimize to Tray** hides the window when you minimize it.
- **Close to Tray** keeps Cinny running when you close the window. Choose **Quit Cinny** from the tray menu to exit.

Turning off the tray restores normal minimize and close behavior. Cinny remembers both choices for the next time you enable it. The web app omits these controls.

### Checking the packaged app

The integration tests simulate notifications. Check the native icon, menu and notifications on Windows, macOS and a Linux desktop with tray support.

1. Enable the tray and confirm a single icon appears. Select **Hide Cinny**, then **Show Cinny**. Check that the same window returns.
2. Enable **Minimize to Tray** and minimize the window. Launch Cinny again and check that the existing window returns.
3. Enable **Close to Tray** and close the window. With notifications allowed, click a message notification and check that Cinny opens the notifications inbox. Repeat with an invitation and check the invites inbox.
4. Disable the tray. Confirm the icon disappears and both dependent switches retain their values. Re-enable it, choose **Quit Cinny** and confirm the process exits. Relaunch and check the saved settings.

If the icon is unavailable, launch Cinny again to reopen the window and turn off the tray.

## Automatic updates

The default build omits the updater. Use it for package managers, including MSI and DEB distributions. Development builds never check for updates.

For direct downloads, set `CINNY_UPDATE_PUBLIC_KEY` to the path of an Ed25519 public key in PEM format before running `npm run desktop:package`. Relative paths resolve from the repository root. This builds NSIS installers, macOS DMG and ZIP files, or a Linux AppImage. Keep the private key outside the build.

Publish the packages and generated update metadata together on the latest stable GitHub release of `cinnyapp/cinny`. Each channel file needs a matching `.sig` file containing the base64-encoded Ed25519 signature of its exact bytes. For example, `latest.yml` needs `latest.yml.sig`. Platform code signing is a separate release step.

At startup, Cinny verifies the metadata and asks before downloading. Choosing **Later** leaves the current version installed. Choosing **Update and restart** downloads the matching package, verifies its SHA-512 checksum and starts installation.
