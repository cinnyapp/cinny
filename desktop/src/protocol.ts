import { hash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const APP_ID = 'in.cinny.desktop';
export const APP_URL = `${APP_ID}://app/`;

function contentSecurityPolicy(html: string) {
  const scriptHashes = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), ([, script]) => {
    const digest = hash('sha256', script.replace(/\r\n?/g, '\n'), 'base64');
    return `'sha256-${digest}'`;
  }).join(' ');

  return [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'self'",
    `script-src 'self' 'wasm-unsafe-eval' ${scriptHashes} https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/`,
    "style-src 'self' 'unsafe-inline'",
    "worker-src 'self' blob:",
    "frame-src 'self' https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/",
    "connect-src 'self' https: http: wss: ws: blob: data:",
    "img-src 'self' https: http: blob: data:",
    "media-src 'self' https: http: blob: data:",
    "font-src 'self' data:",
  ].join('; ');
}

export function createProtocolHandler(root: string, fetchFile: (url: string) => Promise<Response>) {
  const files = new Map<string, string>();

  function addFiles(directory: string, prefix: string) {
    readdirSync(directory, { withFileTypes: true }).forEach((entry) => {
      const path = join(directory, entry.name);
      const key = prefix + encodeURIComponent(entry.name);
      if (entry.isDirectory()) addFiles(path, `${key}/`);
      if (entry.isFile()) files.set(key, pathToFileURL(path).href);
    });
  }

  addFiles(root, '');

  return async (request: Request): Promise<Response> => {
    if (!request.url.startsWith(APP_URL)) return new Response(null, { status: 403 });
    if (request.method !== 'GET') return new Response(null, { status: 405 });

    const [path] = request.url.slice(APP_URL.length).split(/[?#]/);
    const navigation = request.headers.get('accept')?.includes('text/html');
    const asset = path.startsWith('assets/') || path.startsWith('public/');
    let file = files.get(path || 'index.html');
    if (!file && navigation && !asset) file = files.get('index.html');
    if (!file) return new Response(null, { status: 404 });

    const response = await fetchFile(file);
    const font = file.match(/\.(woff2?|ttf)$/);
    if (font) {
      return new Response(response.body, { headers: { 'Content-Type': `font/${font[1]}` } });
    }
    if (!file.endsWith('.html')) return response;

    const html = await response.text();
    return new Response(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': contentSecurityPolicy(html),
      },
    });
  };
}
