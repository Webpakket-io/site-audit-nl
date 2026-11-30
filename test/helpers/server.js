import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES = fileURLToPath(new URL('../fixtures/', import.meta.url));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
  '.gz': 'application/gzip',
};

/**
 * Serve a fixture site from test/fixtures/<name>. Text files get
 * {{BASE}} replaced with the server origin. A missing "x.xml.gz" is
 * generated from "x.xml". _site.json can define redirects and a
 * soft 404 mode (unknown paths return 200).
 * @param {string} name
 * @returns {Promise<{ base: string, close: () => Promise<void>, requests: string[] }>}
 */
export async function startFixtureServer(name) {
  const root = join(FIXTURES, name);
  const config = JSON.parse(readFileSync(join(root, '_site.json'), 'utf8'));
  /** @type {string[]} */
  const requests = [];
  let base = '';

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', base);
    requests.push(`${req.method} ${url.pathname}`);
    const redirect = config.redirects?.[url.pathname];
    if (redirect) {
      res.writeHead(redirect[0], { location: redirect[1] });
      res.end();
      return;
    }
    let path = decodeURIComponent(url.pathname);
    if (path.includes('..')) {
      res.writeHead(400).end();
      return;
    }
    if (path.endsWith('/')) path += 'index.html';
    let file = join(root, path);
    let gzipFrom = null;
    if (!existsSync(file) && path.endsWith('.gz') && existsSync(file.slice(0, -3))) gzipFrom = file.slice(0, -3);
    if (!gzipFrom && (!existsSync(file) || statSync(file).isDirectory() || path.includes('_site.json'))) {
      if (config.soft404) {
        res.writeHead(200, { 'content-type': TYPES['.html'] });
        res.end('<!doctype html><html lang="nl"><head><title>Pagina niet gevonden</title></head><body><h1>Oeps</h1></body></html>');
      } else {
        res.writeHead(404, { 'content-type': TYPES['.html'] });
        res.end('<!doctype html><title>404</title><h1>Not found</h1>');
      }
      return;
    }
    if (gzipFrom) {
      const body = gzipSync(readFileSync(gzipFrom, 'utf8').replaceAll('{{BASE}}', base));
      res.writeHead(200, { 'content-type': TYPES['.gz'] });
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }
    const ext = extname(file);
    const type = TYPES[/** @type {'.html'} */ (ext)] ?? 'application/octet-stream';
    let body = readFileSync(file);
    if (ext === '.html' || ext === '.xml' || ext === '.txt') body = Buffer.from(body.toString('utf8').replaceAll('{{BASE}}', base));
    res.writeHead(200, { 'content-type': type });
    res.end(req.method === 'HEAD' ? undefined : body);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  const address = /** @type {import('node:net').AddressInfo} */ (server.address());
  base = `http://127.0.0.1:${address.port}`;
  return {
    base,
    requests,
    close: () => new Promise((resolve) => server.close(() => resolve(undefined))),
  };
}

/**
 * A tiny server with a custom handler, for fetch tests.
 * @param {import('node:http').RequestListener} handler
 */
export async function startServer(handler) {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  const address = /** @type {import('node:net').AddressInfo} */ (server.address());
  return {
    base: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve(undefined));
      }),
  };
}

/** Fast, test friendly audit options (local server, no politeness delay). */
export const TEST_OPTIONS = { allowPrivate: true, delayMs: 0, timeoutMs: 5000 };
