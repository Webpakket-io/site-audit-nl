import { parse } from 'node-html-parser';
import { decodeBody, gunzipIfNeeded, isHtmlResponse, looksLikeAsset, resolveUrl, sameSite } from './util.js';

/**
 * @typedef {{ type: 'allow' | 'disallow', path: string }} RobotsRule
 * @typedef {{ agents: string[], rules: RobotsRule[] }} RobotsGroup
 * @typedef {{ groups: RobotsGroup[], sitemaps: string[] }} ParsedRobots
 */

/**
 * Parse robots.txt into user-agent groups and Sitemap lines.
 * @param {string} text
 * @returns {ParsedRobots}
 */
export function parseRobots(text) {
  /** @type {RobotsGroup[]} */
  const groups = [];
  /** @type {string[]} */
  const sitemaps = [];
  /** @type {RobotsGroup | null} */
  let current = null;
  let lastWasAgent = false;
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const field = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (field === 'sitemap') {
      if (value) sitemaps.push(value);
      continue;
    }
    if (field === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (field === 'allow' || field === 'disallow') {
      current.rules.push({ type: field, path: value });
    }
  }
  return { groups, sitemaps };
}

/**
 * Rules that apply to us: a group naming site-audit-nl, otherwise "*".
 * @param {ParsedRobots} robots
 * @param {string} [agent]
 * @returns {RobotsRule[]}
 */
export function rulesFor(robots, agent = 'site-audit-nl') {
  const own = robots.groups.filter((g) => g.agents.some((a) => a !== '*' && agent.toLowerCase().includes(a)));
  const chosen = own.length ? own : robots.groups.filter((g) => g.agents.includes('*'));
  return chosen.flatMap((g) => g.rules);
}

/**
 * @param {string} pattern
 */
function patternToRegExp(pattern) {
  const anchored = pattern.endsWith('$');
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${body}${anchored ? '$' : ''}`);
}

/**
 * Longest matching rule wins; on a tie Allow wins (Google semantics).
 * @param {RobotsRule[]} rules
 * @param {string} pathAndQuery
 */
export function isAllowed(rules, pathAndQuery) {
  /** @type {RobotsRule | null} */
  let best = null;
  for (const rule of rules) {
    if (!rule.path) continue; // "Disallow:" with nothing means allow all
    if (!patternToRegExp(rule.path).test(pathAndQuery)) continue;
    if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.type === 'allow')) {
      best = rule;
    }
  }
  return !best || best.type === 'allow';
}

/**
 * @param {string} s
 */
function decodeXmlEntities(s) {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
}

/**
 * Parse a sitemap or sitemap index.
 * @param {string} xml
 * @returns {{ valid: boolean, type: 'urlset' | 'sitemapindex' | null, locs: string[], invalidLocs: number, reason: string | null }}
 */
export function parseSitemapXml(xml) {
  const text = String(xml).replace(/^﻿/, '').trim();
  const isIndex = /<(?:[\w-]+:)?sitemapindex[\s>]/i.test(text);
  const isSet = /<(?:[\w-]+:)?urlset[\s>]/i.test(text);
  if (!isIndex && !isSet) return { valid: false, type: null, locs: [], invalidLocs: 0, reason: 'no <urlset> or <sitemapindex> root' };
  const type = isIndex ? 'sitemapindex' : 'urlset';
  if (!new RegExp(`</(?:[\\w-]+:)?${type}>`, 'i').test(text)) {
    return { valid: false, type, locs: [], invalidLocs: 0, reason: `missing closing </${type}>` };
  }
  /** @type {string[]} */
  const locs = [];
  let invalidLocs = 0;
  for (const m of text.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([\s\S]*?)\s*(?:\]\]>)?\s*<\/loc>/gi)) {
    const value = decodeXmlEntities(m[1].trim());
    try {
      const u = new URL(value);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('protocol');
      locs.push(u.href);
    } catch {
      invalidLocs++;
    }
  }
  const reason = invalidLocs ? `${invalidLocs} <loc> value(s) are not absolute URLs` : null;
  return { valid: invalidLocs === 0, type, locs, invalidLocs, reason };
}

/**
 * Extract same-site links from an HTML document.
 * @param {string} html
 * @param {string} baseUrl
 * @returns {string[]}
 */
export function extractLinks(html, baseUrl) {
  const root = parse(html, { comment: false });
  const baseHref = root.querySelector('base')?.getAttribute('href');
  const base = (baseHref && resolveUrl(baseHref, baseUrl)) || baseUrl;
  /** @type {Set<string>} */
  const out = new Set();
  for (const a of root.querySelectorAll('a[href]')) {
    const rel = (a.getAttribute('rel') || '').toLowerCase();
    if (rel.split(/\s+/).includes('nofollow')) continue;
    const url = resolveUrl(a.getAttribute('href'), base);
    if (url) out.add(url);
  }
  return [...out];
}

/**
 * @typedef {object} SitemapRecord
 * @property {string} url
 * @property {number} status
 * @property {boolean} valid
 * @property {'urlset' | 'sitemapindex' | null} type
 * @property {number} urlCount
 * @property {boolean} fromRobots
 * @property {boolean} gzip
 * @property {boolean} html          Server answered with an HTML page instead of XML.
 * @property {string | null} error
 */

/**
 * @typedef {object} Discovery
 * @property {string} startUrl
 * @property {string} homeUrl
 * @property {string} origin
 * @property {'sitemap' | 'crawl'} source
 * @property {{ url: string, present: boolean, status: number, sitemaps: string[], ruleCount: number, respected: boolean }} robots
 * @property {SitemapRecord[]} sitemaps
 * @property {string[]} sitemapUrls   Same-site URLs listed in sitemaps.
 * @property {string[]} pages         URLs to audit, homepage first.
 * @property {number} skippedByRobots
 * @property {import('./fetch.js').FetchResult} home
 */

/**
 * Find the pages of a site: robots.txt, sitemaps (indexes and .gz),
 * fallback sitemap locations and finally a same-host crawl.
 * @param {string} startUrl
 * @param {{ maxPages: number, ignoreRobots?: boolean, log?: (msg: string) => void }} options
 * @param {import('./fetch.js').Fetcher} fetcher
 * @returns {Promise<Discovery>}
 */
export async function discover(startUrl, options, fetcher) {
  const { maxPages, ignoreRobots = false, log = () => {} } = options;
  const home = await fetcher.fetch(startUrl);
  if (home.error) {
    const err = new Error(`${startUrl}: ${home.error.message}`);
    Object.assign(err, { code: home.error.code });
    throw err;
  }
  const homeUrl = home.finalUrl;
  const origin = new URL(homeUrl).origin;

  // robots.txt
  const robotsUrl = `${origin}/robots.txt`;
  const robotsRes = await fetcher.fetch(robotsUrl);
  const robotsText = robotsRes.status === 200 ? decodeBody(robotsRes.body, robotsRes.contentType) : '';
  const robotsPresent = robotsRes.status === 200 && !isHtmlResponse(robotsRes.contentType, robotsText);
  const parsedRobots = robotsPresent ? parseRobots(robotsText) : { groups: [], sitemaps: [] };
  const rules = robotsPresent ? rulesFor(parsedRobots) : [];
  /** @param {string} url */
  const allowed = (url) => {
    if (ignoreRobots) return true;
    const u = new URL(url);
    return isAllowed(rules, u.pathname + u.search);
  };

  // sitemaps
  /** @type {SitemapRecord[]} */
  const sitemaps = [];
  /** @type {Set<string>} */
  const listed = new Set();
  const fromRobots = parsedRobots.sitemaps.map((s) => resolveUrl(s, origin)).filter((s) => s !== null);
  if (fromRobots.length) {
        await loadSitemaps(fromRobots, true, fetcher, sitemaps, listed);
  } else {
    for (const path of ['/sitemap.xml', '/sitemap_index.xml', '/wp-sitemap.xml']) {
      await loadSitemaps([`${origin}${path}`], false, fetcher, sitemaps, listed);
      if (sitemaps.some((s) => s.valid && s.status === 200)) break;
    }
  }

  const sitemapUrls = [...listed].filter((u) => sameSite(u, homeUrl));
  let skippedByRobots = 0;
  /** @type {'sitemap' | 'crawl'} */
  let source = 'sitemap';
  /** @type {string[]} */
  let pages;

  if (sitemapUrls.length) {
    /** @type {Set<string>} */
    const picked = new Set([homeUrl]);
    for (const url of sitemapUrls) {
      if (picked.size >= maxPages) break;
      if (!allowed(url)) {
        skippedByRobots++;
        continue;
      }
      picked.add(url);
    }
    pages = [...picked];
  } else {
    source = 'crawl';
    const crawled = await crawl(home, { maxPages, allowed, onSkip: () => skippedByRobots++ }, fetcher);
    pages = crawled;
  }

  return {
    startUrl,
    homeUrl,
    origin,
    source,
    robots: {
      url: robotsUrl,
      present: robotsPresent,
      status: robotsRes.status,
      sitemaps: parsedRobots.sitemaps,
      ruleCount: rules.length,
      respected: !ignoreRobots,
    },
    sitemaps,
    sitemapUrls,
    pages,
    skippedByRobots,
    home,
  };
}

/**
 * Breadth-first load of sitemap files, following sitemap indexes.
 * @param {string[]} start
 * @param {boolean} fromRobots
 * @param {import('./fetch.js').Fetcher} fetcher
 * @param {SitemapRecord[]} records
 * @param {Set<string>} listed
 */
async function loadSitemaps(start, fromRobots, fetcher, records, listed) {
  const MAX_FILES = 50;
  const MAX_DEPTH = 3;
  const MAX_URLS = 50000;
  /** @type {Array<{ url: string, depth: number }>} */
  let queue = start.map((url) => ({ url, depth: 0 }));
  const seen = new Set(records.map((r) => r.url));
  while (queue.length && records.length < MAX_FILES) {
    const batch = queue.filter((item) => !seen.has(item.url)).slice(0, MAX_FILES - records.length);
    queue = [];
    batch.forEach((item) => seen.add(item.url));
    const results = await Promise.all(batch.map((item) => fetcher.fetch(item.url)));
    results.forEach((res, i) => {
      const { url, depth } = batch[i];
      /** @type {SitemapRecord} */
      const record = { url, status: res.status, valid: false, type: null, urlCount: 0, fromRobots, gzip: false, html: false, error: null };
      records.push(record);
      if (res.error) {
        record.error = res.error.message;
        return;
      }
      if (res.status !== 200 || !res.body) {
        record.error = `HTTP ${res.status}`;
        return;
      }
      if (/text\/html/i.test(res.contentType)) {
        record.html = true;
        record.error = 'HTML page instead of XML';
        return;
      }
      let text;
      try {
        const raw = res.body;
        record.gzip = raw.length > 2 && raw[0] === 0x1f && raw[1] === 0x8b;
        text = decodeBody(gunzipIfNeeded(raw), 'charset=utf-8');
      } catch (err) {
        record.error = `gzip: ${/** @type {Error} */ (err).message}`;
        return;
      }
      const parsed = parseSitemapXml(text);
      record.type = parsed.type;
      record.valid = parsed.valid;
      record.urlCount = parsed.locs.length;
      record.error = parsed.reason;
      if (res.truncated) {
        record.valid = false;
        record.error = 'sitemap larger than the maximum response size';
      }
      if (parsed.type === 'sitemapindex') {
        if (depth < MAX_DEPTH) queue.push(...parsed.locs.map((loc) => ({ url: loc, depth: depth + 1 })));
      } else {
        for (const loc of parsed.locs) {
          if (listed.size >= MAX_URLS) break;
          listed.add(loc);
        }
      }
    });
  }
}

/**
 * Crawl same-site links from the homepage, breadth first.
 * @param {import('./fetch.js').FetchResult} home
 * @param {{ maxPages: number, allowed: (url: string) => boolean, onSkip: () => void }} options
 * @param {import('./fetch.js').Fetcher} fetcher
 * @returns {Promise<string[]>}
 */
async function crawl(home, { maxPages, allowed, onSkip }, fetcher) {
  const homeUrl = home.finalUrl;
  /** @type {Set<string>} */
  const seen = new Set([home.url, homeUrl]);
  /** @type {string[]} */
  const pages = [];
  /** @type {string[]} */
  let queue = [homeUrl];
  while (queue.length && pages.length < maxPages) {
    const batch = queue.splice(0, Math.max(1, Math.min(fetcher.concurrency * 2, maxPages - pages.length)));
    const results = await Promise.all(batch.map((url) => fetcher.fetch(url)));
    for (const res of results) {
      if (pages.length >= maxPages) break;
      pages.push(res.url);
      seen.add(res.finalUrl);
      if (res.status !== 200 || !res.body || !sameSite(res.finalUrl, homeUrl)) continue;
      const text = decodeBody(res.body, res.contentType);
      if (!isHtmlResponse(res.contentType, text)) continue;
      for (const link of extractLinks(text, res.finalUrl)) {
        if (seen.has(link) || !sameSite(link, homeUrl) || looksLikeAsset(link)) continue;
        seen.add(link);
        if (!allowed(link)) {
          onSkip();
          continue;
        }
        queue.push(link);
      }
    }
  }
  return pages;
}
