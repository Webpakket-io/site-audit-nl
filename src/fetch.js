import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { readFileSync } from 'node:fs';
import { sleep } from './util.js';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

/** Package version, read from package.json. */
export const VERSION = pkg.version;
export const USER_AGENT = `site-audit-nl/${VERSION} (+https://github.com/Webpakket-io/site-audit-nl)`;

/**
 * @typedef {object} Hop
 * @property {string} url
 * @property {number} status
 * @property {string | null} location
 */

/**
 * @typedef {object} FetchResult
 * @property {string} url             Requested URL.
 * @property {string} finalUrl        URL after redirects.
 * @property {number} status          Final HTTP status, 0 on network error.
 * @property {Record<string, string>} headers  Final response headers (lowercase keys).
 * @property {string} contentType
 * @property {Buffer | null} body
 * @property {boolean} truncated      Body was larger than maxBytes.
 * @property {Hop[]} chain            Every response, the last one is final.
 * @property {{ code: string, message: string } | null} error
 * @property {number} timeMs
 */

/**
 * @param {string} ip
 */
function isPrivateV4(ip) {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => Number.isNaN(n))) return false;
  const [a, b] = p;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && p[2] === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

/**
 * True for loopback, private, link-local, CGNAT, multicast and reserved
 * addresses, in IPv4 and IPv6 (including IPv4-mapped IPv6).
 * @param {string} address
 */
export function isPrivateIp(address) {
  const ip = address.replace(/^\[|\]$/g, '').toLowerCase();
  const version = isIP(ip);
  if (version === 4) return isPrivateV4(ip);
  if (version !== 6) return false;
  const dotted = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (dotted) return isPrivateV4(dotted[1]);
  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(ip);
  if (hex) {
    const hi = parseInt(hex[1], 16);
    const lo = parseInt(hex[2], 16);
    return isPrivateV4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  if (ip === '::1' || ip === '::') return true;
  const first = parseInt(ip.split(':')[0] || '0', 16);
  return (
    (first & 0xfe00) === 0xfc00 || // fc00::/7 unique local
    (first & 0xffc0) === 0xfe80 || // fe80::/10 link-local
    (first & 0xff00) === 0xff00 // ff00::/8 multicast
  );
}

/** Simple counting semaphore. */
class Limiter {
  /** @param {number} max */
  constructor(max) {
    this.max = Math.max(1, max);
    this.active = 0;
    /** @type {Array<() => void>} */
    this.queue = [];
  }

  /**
   * @template T
   * @param {() => Promise<T>} fn
   * @returns {Promise<T>}
   */
  async run(fn) {
    if (this.active >= this.max) await new Promise((resolve) => this.queue.push(() => resolve(undefined)));
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      this.queue.shift()?.();
    }
  }
}

/**
 * @typedef {object} FetcherOptions
 * @property {number} [concurrency]   Max parallel requests (default 4).
 * @property {number} [timeoutMs]     Per request (default 15000).
 * @property {number} [maxBytes]      Max body size (default 5 MB).
 * @property {boolean} [allowPrivate] Allow private and local IPs (default false).
 * @property {number} [hostDelayMs]   Minimum gap between request starts per host (default 100).
 * @property {number} [maxRedirects]  Default 10.
 * @property {string} [userAgent]
 */

/**
 * Polite HTTP client: limited concurrency, a small delay per host,
 * timeouts, a size cap, manual redirects (so every hop is checked
 * against the private IP rule) and an in-memory cache.
 */
export class Fetcher {
  /** @param {FetcherOptions} [options] */
  constructor(options = {}) {
    this.concurrency = options.concurrency ?? 4;
    this.timeoutMs = options.timeoutMs ?? 15000;
    this.maxBytes = options.maxBytes ?? 5 * 1024 * 1024;
    this.allowPrivate = options.allowPrivate ?? false;
    this.hostDelayMs = options.hostDelayMs ?? 100;
    this.maxRedirects = options.maxRedirects ?? 10;
    this.userAgent = options.userAgent ?? USER_AGENT;
    this.limiter = new Limiter(this.concurrency);
    /** @type {Map<string, number>} */
    this.nextSlot = new Map();
    /** @type {Map<string, Promise<FetchResult>>} */
    this.cache = new Map();
    /** @type {Map<string, Promise<string | null>>} */
    this.hostChecks = new Map();
    this.requestCount = 0;
  }

  /**
   * Resolves the host and returns an error message when it points to a
   * private or local address (unless allowPrivate is set).
   * @param {string} hostname
   * @returns {Promise<string | null>}
   */
  checkHost(hostname) {
    if (this.allowPrivate) return Promise.resolve(null);
    const host = hostname.replace(/^\[|\]$/g, '');
    let pending = this.hostChecks.get(host);
    if (!pending) {
      pending = (async () => {
        if (isIP(host)) return isPrivateIp(host) ? `${host} is a private or local address` : null;
        try {
          const addresses = await lookup(host, { all: true });
          const bad = addresses.find((a) => isPrivateIp(a.address));
          return bad ? `${host} resolves to private or local address ${bad.address}` : null;
        } catch {
          return null; // DNS errors surface later as a normal fetch error
        }
      })();
      this.hostChecks.set(host, pending);
    }
    return pending;
  }

  /** @param {string} host */
  async waitForHost(host) {
    if (this.hostDelayMs <= 0) return;
    const now = Date.now();
    const start = Math.max(now, this.nextSlot.get(host) ?? 0);
    this.nextSlot.set(host, start + this.hostDelayMs);
    if (start > now) await sleep(start - now);
  }

  /**
   * Fetch a URL. Never throws: network problems end up in `error`.
   * @param {string} url
   * @param {{ method?: 'GET' | 'HEAD', followRedirects?: boolean }} [options]
   * @returns {Promise<FetchResult>}
   */
  fetch(url, options = {}) {
    const method = options.method ?? 'GET';
    const follow = options.followRedirects ?? true;
    const key = `${method} ${follow ? 'follow' : 'nofollow'} ${url}`;
    let pending = this.cache.get(key);
    if (!pending) {
      pending = this.#fetchChain(url, method, follow);
      this.cache.set(key, pending);
    }
    return pending;
  }

  /**
   * @param {string} url
   * @param {'GET' | 'HEAD'} method
   * @param {boolean} follow
   * @returns {Promise<FetchResult>}
   */
  async #fetchChain(url, method, follow) {
    const started = Date.now();
    /** @type {Hop[]} */
    const chain = [];
    /** @type {FetchResult} */
    const result = {
      url,
      finalUrl: url,
      status: 0,
      headers: {},
      contentType: '',
      body: null,
      truncated: false,
      chain,
      error: null,
      timeMs: 0,
    };
    let current = url;
    try {
      for (let hop = 0; ; hop++) {
        const target = new URL(current);
        if (target.protocol !== 'http:' && target.protocol !== 'https:') {
          throw Object.assign(new Error(`unsupported protocol ${target.protocol}`), { code: 'PROTOCOL' });
        }
        const blocked = await this.checkHost(target.hostname);
        if (blocked) throw Object.assign(new Error(blocked), { code: 'PRIVATE_IP' });

        const isLast = !follow || hop >= this.maxRedirects;
        const response = await this.limiter.run(async () => {
          await this.waitForHost(target.host);
          this.requestCount++;
          const signal = AbortSignal.timeout(this.timeoutMs);
          const res = await fetch(current, {
            method,
            redirect: 'manual',
            signal,
            headers: {
              'user-agent': this.userAgent,
              accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
              'accept-language': 'nl,en;q=0.8',
            },
          });
          const location = res.headers.get('location');
          const isRedirect = res.status >= 300 && res.status < 400 && location;
          if (isRedirect && !isLast) {
            await res.body?.cancel().catch(() => {});
            return { res, location, body: null, truncated: false };
          }
          const { body, truncated } = method === 'HEAD' ? { body: Buffer.alloc(0), truncated: false } : await readBody(res, this.maxBytes);
          return { res, location, body, truncated };
        });

        const { res, location } = response;
        chain.push({ url: current, status: res.status, location: location ?? null });
        if (res.status >= 300 && res.status < 400 && location && !isLast) {
          current = new URL(location, current).href;
          continue;
        }
        if (res.status >= 300 && res.status < 400 && location && follow && hop >= this.maxRedirects) {
          throw Object.assign(new Error(`more than ${this.maxRedirects} redirects`), { code: 'TOO_MANY_REDIRECTS' });
        }
        result.finalUrl = current;
        result.status = res.status;
        res.headers.forEach((value, name) => {
          result.headers[name.toLowerCase()] = value;
        });
        result.contentType = res.headers.get('content-type') ?? '';
        result.body = response.body;
        result.truncated = response.truncated;
        break;
      }
    } catch (err) {
      const e = /** @type {any} */ (err);
      const code = e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'TIMEOUT' : typeof e?.code === 'string' ? e.code : e?.cause?.code ?? 'NETWORK';
      const message = e?.name === 'TimeoutError' ? `timeout after ${this.timeoutMs / 1000}s` : e?.cause?.message ?? e?.message ?? String(err);
      result.error = { code: String(code), message: String(message) };
      result.finalUrl = current;
      result.status = 0;
    }
    result.timeMs = Date.now() - started;
    return result;
  }
}

/**
 * Read a response body up to maxBytes.
 * @param {Response} res
 * @param {number} maxBytes
 * @returns {Promise<{ body: Buffer, truncated: boolean }>}
 */
async function readBody(res, maxBytes) {
  if (!res.body) return { body: Buffer.alloc(0), truncated: false };
  const declared = Number(res.headers.get('content-length'));
  if (declared && declared > maxBytes && !res.headers.get('content-encoding')) {
    await res.body.cancel().catch(() => {});
    return { body: Buffer.alloc(0), truncated: true };
  }
  const reader = res.body.getReader();
  /** @type {Buffer[]} */
  const chunks = [];
  let size = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      truncated = true;
      await reader.cancel().catch(() => {});
      break;
    }
    chunks.push(Buffer.from(value));
  }
  return { body: Buffer.concat(chunks), truncated };
}
