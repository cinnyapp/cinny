import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createProtocolHandler } from '../dist/protocol.js';

const origin = 'in.cinny.desktop://app';
const temp = mkdtempSync(join(tmpdir(), 'cinny-protocol-'));
after(() => rmSync(temp, { recursive: true }));

const root = join(temp, 'dist');
mkdirSync(root);
mkdirSync(join(root, 'assets'));
mkdirSync(join(temp, 'outside'));
writeFileSync(join(temp, 'outside', 'secret.txt'), 'private');
symlinkSync(join(temp, 'outside'), join(root, 'linked'), 'junction');
writeFileSync(join(root, 'assets', 'app.js'), 'app');
writeFileSync(join(root, 'assets', 'inter.woff2'), 'font');
writeFileSync(join(root, 'index.html'), '<script>window.global = window;</script>');
writeFileSync(join(root, 'config.json'), '{}');

const handle = createProtocolHandler(root, async (url) => new Response(readFileSync(new URL(url))));
const navigate = { headers: { Accept: 'text/html' } };

test('rejects requests outside the application origin', async () => {
  const urls = [
    'https://app/',
    'in.cinny.desktop://other/',
    'in.cinny.desktop://app.example/',
    'in.cinny.desktop://app:1234/',
  ];
  await Promise.all(
    urls.map(async (url) => {
      const response = await handle(new Request(url, navigate));
      assert.equal(response.status, 403, url);
    })
  );
  const credentials = await handle({ url: 'in.cinny.desktop://user@app/', method: 'GET' });
  assert.equal(credentials.status, 403);
});

test('rejects unsupported methods', async () => {
  const response = await handle(new Request(`${origin}/config.json`, { method: 'POST' }));
  assert.equal(response.status, 405);
});

test('skips links to directories outside the build', async () => {
  const response = await handle(new Request(`${origin}/linked/secret.txt`));
  assert.equal(response.status, 404);
});

test('never serves files outside the build or substitutes HTML for missing assets', async () => {
  const paths = [
    '/../package.json',
    '/%2e%2e/package.json',
    '/assets/..%2fpackage.json',
    '/assets/..%5cpackage.json',
    '/assets/%252e%252e%252fpackage.json',
    '/assets/%00',
    '/assets/missing.js',
    '/public/missing.html',
    '/missing.json',
  ];
  await Promise.all(
    paths.map(async (path) => {
      const response = await handle(new Request(origin + path));
      assert.equal(response.status, 404, path);
    })
  );
  const missing = await handle(new Request(`${origin}/assets/missing.js`, navigate));
  assert.equal(missing.status, 404);
});

test('serves the shared configuration and assets with query strings', async () => {
  const config = await handle(new Request(`${origin}/config.json`));
  assert.deepEqual(await config.json(), {});
  const asset = await handle(new Request(`${origin}/assets/app.js?v=1`));
  assert.equal(await asset.text(), 'app');
});

test('provides a font MIME type when the platform does not recognize it', async () => {
  const response = await handle(new Request(`${origin}/assets/inter.woff2`));
  assert.equal(response.headers.get('content-type'), 'font/woff2');
  assert.equal(await response.text(), 'font');
});

test('serves the application with a content security policy on nested navigations', async () => {
  const home = await handle(new Request(`${origin}/`));
  const room = await handle(new Request(`${origin}/home/!room%3Aexample.org/$event/`, navigate));
  assert.equal(room.status, 200);
  const policy = room.headers.get('Content-Security-Policy');
  assert.match(policy, /script-src 'self'[^;]*'sha256-/);
  assert.doesNotMatch(policy, /script-src [^;]*'unsafe-inline'/);
  assert.equal(await room.text(), await home.text());
});
