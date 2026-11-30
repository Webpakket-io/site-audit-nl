import { gunzipSync } from 'node:zlib';
import { isIP } from 'node:net';

/**
 * Normalise user input into an absolute http(s) URL string.
 * "voorbeeld.nl" becomes "https://voorbeeld.nl/".
 * @param {string} input
 * @returns {string}
 */
export function normalizeInputUrl(input) {
  let value = String(input || '').trim();
  if (!value) throw new Error('empty URL');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `https://${value}`;
  const url = new URL(value);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`unsupported protocol: ${url.protocol}`);
  }
  url.hash = '';
  return url.href;
}

/**
 * Resolve a (relative) URL against a base and drop the fragment.
 * Returns null for non-http(s) URLs or garbage.
 * @param {string | undefined | null} href
 * @param {string} base
 * @returns {string | null}
 */
export function resolveUrl(href, base) {
  if (href == null) return null;
  const value = String(href).trim();
  if (!value || value.startsWith('#')) return null;
  if (/^(mailto|tel|javascript|data|sms|ftp|file):/i.test(value)) return null;
  try {
    const url = new URL(value, base);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

/**
 * @param {string} hostname
 * @returns {string}
 */
export function stripWww(hostname) {
  return hostname.toLowerCase().replace(/^www\./, '');
}

/**
 * Same site means: same hostname, ignoring a leading "www.".
 * @param {string} a
 * @param {string} b
 */
export function sameSite(a, b) {
  try {
    return stripWww(new URL(a).hostname) === stripWww(new URL(b).hostname);
  } catch {
    return false;
  }
}

/**
 * True for IP literals and localhost, where a www variant makes no sense.
 * @param {string} hostname
 */
export function isIpOrLocalhost(hostname) {
  const h = hostname.replace(/^\[|\]$/g, '');
  return isIP(h) !== 0 || h === 'localhost' || h.endsWith('.localhost');
}

const ASSET_EXT = /\.(jpe?g|png|gif|webp|avif|svg|ico|bmp|tiff?|pdf|zip|rar|7z|gz|tgz|mp4|m4v|mov|avi|mp3|wav|ogg|webm|css|js|mjs|json|xml|txt|csv|docx?|xlsx?|pptx?|odt|woff2?|ttf|otf|eot|exe|dmg|apk)$/i;

/**
 * @param {string} url
 */
export function looksLikeAsset(url) {
  try {
    return ASSET_EXT.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

/**
 * Gunzip a buffer when it starts with the gzip magic bytes.
 * fetch() already decodes Content-Encoding: gzip, so a .xml.gz file
 * may arrive either compressed or already decoded.
 * @param {Buffer} buf
 * @returns {Buffer}
 */
export function gunzipIfNeeded(buf) {
  if (buf && buf.length > 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
    return gunzipSync(buf, { maxOutputLength: 50 * 1024 * 1024 });
  }
  return buf;
}

/**
 * Decode a response body to text, honouring the charset from the
 * Content-Type header or a <meta charset>, with UTF-8 as fallback.
 * @param {Buffer | null} body
 * @param {string} [contentType]
 * @returns {string}
 */
export function decodeBody(body, contentType = '') {
  if (!body || body.length === 0) return '';
  let charset = /charset=["']?([\w-]+)/i.exec(contentType)?.[1];
  if (!charset) {
    const head = body.subarray(0, 2048).toString('latin1');
    charset = /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1];
  }
  try {
    return new TextDecoder(charset || 'utf-8').decode(body);
  } catch {
    return new TextDecoder('utf-8').decode(body);
  }
}

/**
 * @param {string} contentType
 * @param {string} text
 */
export function isHtmlResponse(contentType, text) {
  if (contentType) return /text\/html|application\/xhtml\+xml/i.test(contentType);
  return /^\s*(<!doctype html|<html)/i.test(text.slice(0, 500));
}

/**
 * Character length that counts emoji and accented letters as one.
 * @param {string} s
 */
export function charLength(s) {
  return [...s].length;
}

/**
 * @param {number} ms
 */
export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
