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
