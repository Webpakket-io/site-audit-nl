import { parse } from 'node-html-parser';
import { issue } from './registry.js';
import { charLength, decodeBody, isHtmlResponse, resolveUrl, sameSite, stripWww } from '../util.js';

/** Maximum number of example URLs kept per issue. */
const MAX_EXAMPLES = 20;

/**
 * @typedef {import('./registry.js').Issue} Issue
 *
 * @typedef {object} PageData
 * @property {string} url
 * @property {string} finalUrl
 * @property {number} status
 * @property {Array<{ url: string, status: number }>} redirectChain
 * @property {boolean} html
 * @property {string | null} title
 * @property {string | null} metaDescription
 * @property {number} h1Count
 * @property {string | null} canonical
 * @property {string | null} lang
 * @property {boolean} noindex
 * @property {{ blocks: number, invalid: number, types: string[] }} structuredData
 * @property {{ total: number, missingAlt: number, emptyAlt: number, missingDimensions: number, externalDomains: string[] }} images
 * @property {string[]} icons
 * @property {string[]} internalLinks
 * @property {boolean} fromSitemap
 * @property {Issue[]} issues
 */

/**
 * @param {import('node-html-parser').HTMLElement} el
 * @param {string} name
 */
function attr(el, name) {
  const v = el.getAttribute(name);
  return v == null ? null : v;
}

/**
 * @param {string} s
 */
function collapse(s) {
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Collect every @type in a JSON-LD value, including @graph members.
 * @param {any} value
 * @param {Set<string>} out
 */
function collectTypes(value, out) {
  if (Array.isArray(value)) {
    value.forEach((v) => collectTypes(v, out));
    return;
  }
  if (!value || typeof value !== 'object') return;
  const t = value['@type'];
  if (typeof t === 'string') out.add(t);
  else if (Array.isArray(t)) t.filter((x) => typeof x === 'string').forEach((x) => out.add(x));
  for (const [key, v] of Object.entries(value)) {
    if (key !== '@type' && v && typeof v === 'object') collectTypes(v, out);
  }
}

/**
 * Pure analysis of one fetched page. No network access.
 * @param {{ url: string, finalUrl: string, status: number, chain?: Array<{ url: string, status: number }>, headers?: Record<string, string>, contentType?: string, html: string, fromSitemap?: boolean, truncated?: boolean }} input
 * @returns {PageData}
 */
export function analyzePage(input) {
  const { url, finalUrl, status, html } = input;
  const headers = input.headers ?? {};
  const chain = (input.chain ?? []).map((h) => ({ url: h.url, status: h.status }));
  /** @type {Issue[]} */
  const issues = [];
  /** @type {PageData} */
  const page = {
    url,
    finalUrl,
    status,
    redirectChain: chain,
    html: true,
    title: null,
    metaDescription: null,
    h1Count: 0,
    canonical: null,
    lang: null,
    noindex: false,
    structuredData: { blocks: 0, invalid: 0, types: [] },
    images: { total: 0, missingAlt: 0, emptyAlt: 0, missingDimensions: 0, externalDomains: [] },
    icons: [],
    internalLinks: [],
    fromSitemap: Boolean(input.fromSitemap),
    issues,
  };

  const redirects = Math.max(0, chain.length - 1);
  if (redirects > 1) issues.push(issue('redirect-chain', { count: redirects, chain: chain.map((h) => `${h.status} ${h.url}`) }));
  if (status >= 400) {
    issues.push(issue('http-status', { status }));
    page.html = false;
    return page;
  }
  if (input.truncated) issues.push(issue('too-large'));
  if (!isHtmlResponse(input.contentType ?? headers['content-type'] ?? '', html)) {
    page.html = false;
    issues.push(issue('not-html', { contentType: input.contentType ?? headers['content-type'] ?? '' }));
    return page;
  }

  const root = parse(html, {
    comment: false,
    blockTextElements: { script: true, noscript: true, style: true, pre: true },
  });
  const baseHref = root.querySelector('base')?.getAttribute('href');
  const base = (baseHref && resolveUrl(baseHref, finalUrl)) || finalUrl;
  const metas = root.querySelectorAll('meta');
  /** @param {string} key */
  const meta = (key) => {
    const k = key.toLowerCase();
    const el = metas.find((m) => (attr(m, 'name') || attr(m, 'property') || '').toLowerCase().trim() === k);
    return el ? attr(el, 'content') : null;
  };

  // title
  const titleEl = root.querySelector('head title') ?? root.querySelectorAll('title').find((t) => !t.closest('svg')) ?? null;
  const title = titleEl ? collapse(titleEl.text) : '';
  page.title = titleEl ? title : null;
  if (!title) issues.push(issue('title-missing'));
  else {
    const len = charLength(title);
    if (len < 30 || len > 60) issues.push(issue('title-length', { length: len, value: title }));
  }

  // meta description
  const descRaw = meta('description');
  const desc = descRaw == null ? '' : collapse(descRaw);
  page.metaDescription = descRaw == null ? null : desc;
  if (!desc) issues.push(issue('description-missing'));
  else {
    const len = charLength(desc);
    if (len < 70 || len > 160) issues.push(issue('description-length', { length: len, value: desc }));
  }

  // h1
  page.h1Count = root.querySelectorAll('h1').length;
  if (page.h1Count === 0) issues.push(issue('h1-missing'));
  else if (page.h1Count > 1) {
    const texts = root.querySelectorAll('h1').map((h) => collapse(h.text)).slice(0, 5);
    issues.push(issue('h1-multiple', { count: page.h1Count, values: texts }));
  }

  // canonical
  const canonicals = root
    .querySelectorAll('link')
    .filter((l) => (attr(l, 'rel') || '').toLowerCase().split(/\s+/).includes('canonical'))
    .map((l) => (attr(l, 'href') || '').trim());
  const headerCanonical = /<([^>]+)>\s*;\s*rel="?canonical"?/i.exec(headers['link'] || '')?.[1];
  if (!canonicals.length && headerCanonical) canonicals.push(headerCanonical);
  if (!canonicals.length || !canonicals[0]) {
    issues.push(issue('canonical-missing'));
  } else {
    if (new Set(canonicals).size > 1) issues.push(issue('canonical-multiple', { values: canonicals.slice(0, 5) }));
    const raw = canonicals[0];
    if (!/^https?:\/\//i.test(raw)) issues.push(issue('canonical-relative', { value: raw }));
    const resolved = resolveUrl(raw, base);
    page.canonical = resolved ?? raw;
    if (resolved && resolved !== finalUrl) issues.push(issue('canonical-other', { target: resolved }));
  }

  // lang and viewport
  const htmlEl = root.querySelector('html');
  const lang = htmlEl ? (attr(htmlEl, 'lang') || attr(htmlEl, 'xml:lang') || '').trim() : '';
  page.lang = lang || null;
  if (!lang) issues.push(issue('lang-missing'));
  if (!meta('viewport')) issues.push(issue('viewport-missing'));

  // robots
  const robotsMeta = [meta('robots'), meta('googlebot'), headers['x-robots-tag']].filter(Boolean).join(',').toLowerCase();
  if (/\b(noindex|none)\b/.test(robotsMeta)) {
    page.noindex = true;
    issues.push(issue('noindex', { value: robotsMeta }));
  }

  // social
  const missingOg = ['og:title', 'og:description', 'og:image'].filter((k) => !meta(k)?.trim());
  if (missingOg.length) issues.push(issue('og-missing', { missing: missingOg }));
  if (!meta('twitter:card')?.trim()) issues.push(issue('twitter-card-missing'));

  // structured data
  /** @type {Set<string>} */
  const types = new Set();
  const ldScripts = root.querySelectorAll('script').filter((s) => (attr(s, 'type') || '').trim().toLowerCase() === 'application/ld+json');
  page.structuredData.blocks = ldScripts.length;
  ldScripts.forEach((s, index) => {
    const text = s.rawText.trim();
    try {
      collectTypes(JSON.parse(text), types);
    } catch (err) {
      page.structuredData.invalid++;
      issues.push(issue('jsonld-invalid', { block: index + 1, error: /** @type {Error} */ (err).message.slice(0, 200) }));
    }
  });
  page.structuredData.types = [...types].sort();

  // images
  const pageHost = stripWww(new URL(finalUrl).hostname);
  const imgs = root.querySelectorAll('img');
  /** @type {string[]} */
  const noAlt = [];
  /** @type {string[]} */
  const noDims = [];
  /** @type {Map<string, number>} */
  const external = new Map();
  for (const img of imgs) {
    const src = attr(img, 'src') || attr(img, 'data-src') || '';
    const abs = resolveUrl(src, base);
    const label = abs ?? (src.startsWith('data:') ? 'data: URI' : src || '(no src)');
    if (!img.hasAttribute('alt')) noAlt.push(label);
    else if (!(attr(img, 'alt') || '').trim()) page.images.emptyAlt++;
    // Sized by CSS (inline width and height, or a Next.js "fill" image in a sized container) is fine too.
    const style = (attr(img, 'style') || '').toLowerCase();
    const sizedByCss = /(^|;|\s)width\s*:/.test(style) && /(^|;|\s)height\s*:/.test(style);
    if ((!attr(img, 'width') || !attr(img, 'height')) && !sizedByCss && attr(img, 'data-nimg') !== 'fill') noDims.push(label);
    if (abs) {
      const host = new URL(abs).hostname.toLowerCase();
      if (stripWww(host) !== pageHost) external.set(host, (external.get(host) ?? 0) + 1);
    }
  }
  page.images.total = imgs.length;
  page.images.missingAlt = noAlt.length;
  page.images.missingDimensions = noDims.length;
  page.images.externalDomains = [...external.keys()].sort();
  if (noAlt.length) issues.push(issue('img-alt-missing', { count: noAlt.length, examples: noAlt.slice(0, MAX_EXAMPLES) }));
  if (page.images.emptyAlt) issues.push(issue('img-alt-empty', { count: page.images.emptyAlt }));
  if (noDims.length) issues.push(issue('img-dimensions-missing', { count: noDims.length, examples: noDims.slice(0, MAX_EXAMPLES) }));
  if (external.size) {
    issues.push(issue('img-external', { domains: [...external.entries()].map(([domain, count]) => ({ domain, count })) }));
  }

  // mixed content
  if (new URL(finalUrl).protocol === 'https:') {
    /** @type {Set<string>} */
    const insecure = new Set();
    /** @param {string | null | undefined} value */
    const check = (value) => {
      if (value && /^\s*http:\/\//i.test(value)) insecure.add(value.trim());
    };
    for (const el of root.querySelectorAll('img, script, iframe, video, audio, source, embed, track, input[type=image]')) {
      check(attr(el, 'src'));
      for (const part of (attr(el, 'srcset') || '').split(',')) check(part.trim().split(/\s+/)[0]);
    }
    for (const el of root.querySelectorAll('link')) {
      const rel = (attr(el, 'rel') || '').toLowerCase();
      if (/stylesheet|icon|preload|modulepreload|manifest/.test(rel)) check(attr(el, 'href'));
    }
    for (const el of root.querySelectorAll('object')) check(attr(el, 'data'));
    if (insecure.size) issues.push(issue('mixed-content', { count: insecure.size, examples: [...insecure].slice(0, MAX_EXAMPLES) }));
  }

  // favicon references and internal links (used by site checks and --check-links)
  page.icons = root
    .querySelectorAll('link')
    .filter((l) => /(^|\s)(icon|shortcut icon|apple-touch-icon)(\s|$)/i.test(attr(l, 'rel') || ''))
    .map((l) => resolveUrl(attr(l, 'href'), base))
    .filter((u) => u !== null);
  /** @type {Set<string>} */
  const links = new Set();
  for (const a of root.querySelectorAll('a[href]')) {
    const link = resolveUrl(attr(a, 'href'), base);
    if (link && sameSite(link, finalUrl)) links.add(link);
  }
  page.internalLinks = [...links];

  return page;
}

/**
 * Fetch and audit one page, including the canonical target check.
 * @param {string} url
 * @param {import('../fetch.js').Fetcher} fetcher
 * @param {{ fromSitemap?: boolean }} [options]
 * @returns {Promise<PageData>}
 */
export async function auditPage(url, fetcher, options = {}) {
  const res = await fetcher.fetch(url);
  if (res.error) {
    return {
      ...analyzePage({ url, finalUrl: res.finalUrl, status: 400, html: '', chain: res.chain }),
      status: 0,
      html: false,
      issues: [issue('fetch-failed', { code: res.error.code, message: res.error.message })],
    };
  }
  const html = res.body ? decodeBody(res.body, res.contentType) : '';
  const page = analyzePage({
    url,
    finalUrl: res.finalUrl,
    status: res.status,
    chain: res.chain,
    headers: res.headers,
    contentType: res.contentType,
    html,
    fromSitemap: options.fromSitemap,
    truncated: res.truncated,
  });

  if (page.canonical && page.canonical !== page.finalUrl && /^https?:/.test(page.canonical)) {
    const target = await fetcher.fetch(page.canonical, { followRedirects: false });
    if (target.error) {
      page.issues.push(issue('canonical-target', { target: page.canonical, status: 0, error: target.error.message }));
    } else if (target.status !== 200) {
      page.issues.push(issue('canonical-target', { target: page.canonical, status: target.status }));
    }
  }
  return page;
}

/**
 * Check a link: HEAD first, GET when HEAD is not supported.
 * @param {string} url
 * @param {import('../fetch.js').Fetcher} fetcher
 * @returns {Promise<{ status: number, error: string | null }>}
 */
export async function checkLink(url, fetcher) {
  let res = await fetcher.fetch(url, { method: 'HEAD' });
  if (res.error || res.status === 405 || res.status === 501 || res.status === 403 || res.status === 400) {
    res = await fetcher.fetch(url);
  }
  return { status: res.status, error: res.error ? res.error.message : null };
}
