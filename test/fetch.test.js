import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fetcher, isPrivateIp, USER_AGENT, VERSION } from '../src/fetch.js';
import { startServer } from './helpers/server.js';

test('isPrivateIp recognises private, local and reserved ranges', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '[::1]']) {
    assert.equal(isPrivateIp(ip), true, ip);
  }
  for (const ip of ['8.8.8.8', '172.32.0.1', '93.184.216.34', '2a00:1450:4001::1', '100.128.0.1']) {
    assert.equal(isPrivateIp(ip), false, ip);
  }
});

test('private IPs are blocked by default and allowed with allowPrivate', async () => {
  const srv = await startServer((req, res) => res.end('ok'));
  try {
    const blocked = await new Fetcher({ hostDelayMs: 0 }).fetch(`${srv.base}/`);
    assert.equal(blocked.status, 0);
    assert.equal(blocked.error?.code, 'PRIVATE_IP');

    const byName = await new Fetcher({ hostDelayMs: 0 }).fetch(srv.base.replace('127.0.0.1', 'localhost') + '/');
    assert.equal(byName.error?.code, 'PRIVATE_IP');

    const allowed = await new Fetcher({ hostDelayMs: 0, allowPrivate: true }).fetch(`${srv.base}/`);
    assert.equal(allowed.status, 200);
    assert.equal(allowed.body?.toString(), 'ok');
  } finally {
    await srv.close();
  }
});

test('records the full redirect chain and sends the User-Agent', async () => {
  /** @type {string[]} */
  const agents = [];
  const srv = await startServer((req, res) => {
    agents.push(String(req.headers['user-agent']));
    if (req.url === '/a') return res.writeHead(301, { location: '/b' }).end();
    if (req.url === '/b') return res.writeHead(302, { location: '/c' }).end();
    res.end('done');
  });
  try {
    const r = await new Fetcher({ hostDelayMs: 0, allowPrivate: true }).fetch(`${srv.base}/a`);
    assert.equal(r.status, 200);
    assert.equal(r.finalUrl, `${srv.base}/c`);
    assert.deepEqual(r.chain.map((h) => h.status), [301, 302, 200]);
    assert.ok(agents.every((a) => a === USER_AGENT));
    assert.match(USER_AGENT, new RegExp(`^site-audit-nl/${VERSION.replace(/\./g, '\\.')} \\(\\+https://github.com/Webpakket-io/site-audit-nl\\)$`));
  } finally {
    await srv.close();
  }
});

test('a redirect to a private address is blocked at the redirect hop', async () => {
  const srv = await startServer((req, res) => res.writeHead(302, { location: 'http://10.0.0.1/admin' }).end());
  // Allow only the local test server itself, keep the real check for every other host.
  class TestFetcher extends Fetcher {
    /** @param {string} host */
    checkHost(host) {
      return host === '127.0.0.1' ? Promise.resolve(null) : super.checkHost(host);
    }
  }
  try {
    const r = await new TestFetcher({ hostDelayMs: 0 }).fetch(`${srv.base}/`);
    assert.equal(r.error?.code, 'PRIVATE_IP');
    assert.deepEqual(r.chain.map((h) => h.status), [302]);
  } finally {
    await srv.close();
  }
});

test('enforces the maximum response size and the timeout', async () => {
  const srv = await startServer((req, res) => {
    if (req.url === '/big') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('x'.repeat(2000));
      return;
    }
    setTimeout(() => res.end('late'), 1500);
  });
  try {
    const f = new Fetcher({ hostDelayMs: 0, allowPrivate: true, maxBytes: 1000, timeoutMs: 300 });
    const big = await f.fetch(`${srv.base}/big`);
    assert.equal(big.truncated, true);
    assert.ok((big.body?.length ?? 0) <= 1000);
    const slow = await f.fetch(`${srv.base}/slow`);
    assert.equal(slow.status, 0);
    assert.equal(slow.error?.code, 'TIMEOUT');
  } finally {
    await srv.close();
  }
});

test('limits concurrency', async () => {
  let active = 0;
  let peak = 0;
  const srv = await startServer((req, res) => {
    active++;
    peak = Math.max(peak, active);
    setTimeout(() => {
      active--;
      res.end('ok');
    }, 30);
  });
  try {
    const f = new Fetcher({ hostDelayMs: 0, allowPrivate: true, concurrency: 2 });
    await Promise.all(Array.from({ length: 8 }, (_, i) => f.fetch(`${srv.base}/${i}`)));
    assert.ok(peak <= 2, `peak was ${peak}`);
  } finally {
    await srv.close();
  }
});
