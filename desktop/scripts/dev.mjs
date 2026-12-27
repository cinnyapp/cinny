import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import process from 'node:process';
import electron from 'electron';
import { createServer } from 'vite';

const preview = process.argv.includes('--preview');
if (preview && !existsSync('dist/index.html')) {
  throw new Error('Run npm run desktop:build before previewing Cinny.');
}

const server = preview ? undefined : await createServer({ server: { host: '127.0.0.1' } });

try {
  await server?.listen();
  server?.printUrls();

  const env = { ...process.env, CINNY_DEV_URL: server?.resolvedUrls.local[0] };
  delete env.ELECTRON_RUN_AS_NODE;

  const child = spawn(electron, ['desktop'], { env, stdio: 'inherit' });
  const stop = () => child.kill();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);

  const [code] = await once(child, 'exit');
  process.exitCode = code ?? 1;
} finally {
  await server?.close();
}
