# Developing Cinny

> [!TIP]
> We recommend using a version manager as versions change very quickly.
> You will likely need to switch between multiple Node.js versions based
> on the needs of different projects you're working on. [NVM-windows]
> on Windows and [nvm] on Linux/macOS are pretty good choices. Recommended
> nodejs version is Krypton LTS (v24.13.1).

[nvm-windows]: https://github.com/coreybutler/nvm-windows#installation--upgrades
[nvm]: https://github.com/nvm-sh/nvm

Execute the following commands to start a development server:

```sh
npm ci # Installs all dependencies
npm start # Serve a development version
```

To build the app:

```sh
npm run build # Compiles the app into the dist/ directory
```

To commit changes:

```sh
npm run commit
```

## Desktop

After `npm ci`, install the desktop dependencies separately and start Electron.

```sh
npm ci --prefix desktop
npm run desktop
```

Run `npm run desktop:lint`, `npm run desktop:typecheck` and `npm run desktop:test`
to check the desktop code. Run `npm run desktop:build` before
`npm run desktop:test:integration` to test the built frontend with a
temporary profile and a local Matrix server.

`npm run desktop:package` builds installers in `desktop/release/`. The root
`dist/` directory remains deployable as a website. See the
[packaging guide](desktop/README.md) for platform targets and updater settings.

### Desktop releases

The [desktop workflow](.github/workflows/desktop.yml) builds the frontend once
and shares it across Windows, macOS and Linux. Pull requests and manual runs
use a disposable update public key and produce unsigned test packages.

For a stable GitHub release, the tag must match `v` followed by the version
in the root `package.json`. Configure these GitHub Actions values before
publishing the release.

| Setting                                                               | Value                                                                                 |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Variable `CINNY_UPDATE_PUBLIC_KEY`                                    | Ed25519 public key in SPKI PEM format                                                 |
| Secret `CINNY_UPDATE_PRIVATE_KEY`                                     | Matching Ed25519 private key in PKCS#8 PEM format                                     |
| Secrets `WINDOWS_CSC_LINK` and `WINDOWS_CSC_KEY_PASSWORD`             | Base64-encoded Windows signing certificate with private key and its password          |
| Secrets `MAC_CSC_LINK` and `MAC_CSC_KEY_PASSWORD`                     | Base64-encoded Developer ID Application certificate with private key and its password |
| Secrets `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` | Apple notarization credentials                                                        |

Keep the same update key pair across releases. Installed apps verify the
next release with the public key embedded in their build.

The workflow checks the package list and update metadata, signs the channel
files and `desktop-SHA256SUMS`, then uploads the packages to the existing
release before uploading the channels. MSI and DEB packages omit the updater.
Prereleases skip the desktop release workflow.

## Running with Docker

This repository includes a Dockerfile, which builds the application from
source and serves it with Nginx on port 80. To use this locally, you can
build the container like so:

```
docker build -t cinny:latest .
```

You can then run the container you've built with a command similar to this:

```
docker run -p 8080:80 cinny:latest
```

This will forward your `localhost` port 8080 to the container's port 80.
You can visit the app in your browser by navigating to `http://localhost:8080`.

## Code formatting

We use [ESLint](https://eslint.org/) for clean and stylistically
consistent code syntax, so make sure your pull request follow it.

## Helpful links

- [BEM methodology](https://github.com/getbem/getbem.github.io/blob/master/src/pages/introduction.mdx)
- [Atomic design](https://bradfrost.com/blog/post/atomic-web-design/)
