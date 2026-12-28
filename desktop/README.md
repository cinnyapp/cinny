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

## Automatic updates

The default build omits the updater. Use it for package managers, including MSI and DEB distributions. Development builds never check for updates.

For direct downloads, set `CINNY_UPDATE_PUBLIC_KEY` to the path of an Ed25519 public key in PEM format before running `npm run desktop:package`. Relative paths resolve from the repository root. This builds NSIS installers, macOS DMG and ZIP files, or a Linux AppImage. Keep the private key outside the build.

Publish the packages and generated update metadata together on the latest stable GitHub release of `cinnyapp/cinny`. Each channel file needs a matching `.sig` file containing the base64-encoded Ed25519 signature of its exact bytes. For example, `latest.yml` needs `latest.yml.sig`. Platform code signing is a separate release step.

At startup, Cinny verifies the metadata and asks before downloading. Choosing **Later** leaves the current version installed. Choosing **Update and restart** downloads the matching package, verifies its SHA-512 checksum and starts installation.
