import { randomBytes } from 'node:crypto';
import { issue } from './registry.js';
import { isIpOrLocalhost, stripWww } from '../util.js';

/**
 * @typedef {import('./registry.js').Issue} Issue
 * @typedef {import('./page.js').PageData} PageData
 * @typedef {import('../discover.js').Discovery} Discovery
 */

/**
 * Group pages by a text value and return groups with more than one page.
 * @param {PageData[]} pages
 * @param {(p: PageData) => string | null} pick
 * @returns {Array<{ value: string, urls: string[] }>}
 */
export function findDuplicates(pages, pick) {
  /** @type {Map<string, Set<string>>} */
  const groups = new Map();
  for (const page of pages) {
    if (page.status !== 200 || !page.html) continue;
    const value = pick(page);
    if (!value) continue;
    const key = value.trim();
    if (!groups.has(key)) groups.set(key, new Set());
    groups.get(key)?.add(page.finalUrl);
  }
  return [...groups.entries()]
    .filter(([, urls]) => urls.size > 1)
    .map(([value, urls]) => ({ value, urls: [...urls] }));
}

/**
 * Checks for the whole site.
 * @param {{ discovery: Discovery, pages: PageData[], fetcher: import('../fetch.js').Fetcher }} context
 * @returns {Promise<{ issues: Issue[], facts: Record<string, any> }>}
 */
export async function runSiteChecks({ discovery, pages, fetcher }) {
  /** @type {Issue[]} */
  const issues = [];
  /** @type {Record<string, any>} */
  const facts = {};
  const home = new URL(discovery.homeUrl);

  // robots.txt
  if (!discovery.robots.present) issues.push(issue('robots-missing', { url: discovery.robots.url, status: discovery.robots.status }));
  else if (!discovery.robots.sitemaps.length) issues.push(issue('robots-no-sitemap', { url: discovery.robots.url }));

  // sitemaps
  for (const s of discovery.sitemaps) {
    const probe = !s.fromRobots && (s.status !== 200 || s.html);
    if (probe) continue;
    if (s.status !== 200 || !s.valid) {
      issues.push(issue('sitemap-invalid', { url: s.url, status: s.status, reason: s.error ?? '' }));
    }
  }
  if (!discovery.sitemaps.some((s) => s.status === 200 && s.valid)) {
    issues.push(issue('sitemap-missing'));
  }
  const listed = new Set(discovery.sitemapUrls);
  for (const page of pages) {
    if (!listed.has(page.url)) continue;
    const first = page.redirectChain[0]?.status ?? page.status;
    if (first !== 200) issues.push(issue('sitemap-non-200', { url: page.url, status: first }));
  }
  facts.sitemapUrlsChecked = pages.filter((p) => listed.has(p.url)).length;
  facts.sitemapUrlsListed = discovery.sitemapUrls.length;

  // http to https
  const hostPort = home.host;
  if (home.protocol === 'http:') {
    const https = await fetcher.fetch(`https://${hostPort}/`);
    if (!https.error && https.status < 400) issues.push(issue('https-redirect', { from: `http://${hostPort}/`, to: discovery.homeUrl }));
    else issues.push(issue('https-missing', { url: `https://${hostPort}/` }));
    facts.https = false;
  } else {
    facts.https = true;
    const http = await fetcher.fetch(`http://${hostPort}/`);
    if (!http.error && new URL(http.finalUrl).protocol !== 'https:') {
      issues.push(issue('https-redirect', { from: `http://${hostPort}/`, to: http.finalUrl }));
    }
    facts.httpRedirectsTo = http.error ? null : http.finalUrl;
  }

  // www versus apex
  if (!isIpOrLocalhost(home.hostname)) {
    const apex = stripWww(home.hostname);
    const port = home.port ? `:${home.port}` : '';
    const [a, b] = await Promise.all([
      fetcher.fetch(`${home.protocol}//${apex}${port}/`),
      fetcher.fetch(`${home.protocol}//www.${apex}${port}/`),
    ]);
    if (!a.error && !b.error && a.status < 400 && b.status < 400) {
      const ha = new URL(a.finalUrl).hostname;
      const hb = new URL(b.finalUrl).hostname;
      if (ha !== hb) issues.push(issue('www-inconsistent', { apex: a.finalUrl, www: b.finalUrl }));
      facts.canonicalHost = ha === hb ? ha : null;
    }
  }

  // soft 404
  const missingUrl = `${home.origin}/site-audit-nl-${randomBytes(6).toString('hex')}-does-not-exist`;
  const probe = await fetcher.fetch(missingUrl);
  if (!probe.error) {
    facts.notFoundStatus = probe.status;
    if (probe.status === 200) issues.push(issue('soft-404', { url: missingUrl, finalUrl: probe.finalUrl, status: probe.status }));
  }

  // duplicates (unique final URLs only)
  /** @type {Map<string, PageData>} */
  const unique = new Map();
  for (const p of pages) if (!unique.has(p.finalUrl)) unique.set(p.finalUrl, p);
  const uniquePages = [...unique.values()].filter((p) => !p.noindex);
  for (const d of findDuplicates(uniquePages, (p) => p.title)) issues.push(issue('duplicate-title', d));
  for (const d of findDuplicates(uniquePages, (p) => p.metaDescription)) issues.push(issue('duplicate-description', d));

  // favicon
  const homePage = pages.find((p) => p.finalUrl === discovery.homeUrl) ?? pages[0];
  let favicon = homePage?.icons?.[0] ?? null;
  if (!favicon) {
    const ico = await fetcher.fetch(`${home.origin}/favicon.ico`);
    if (!ico.error && ico.status === 200 && ico.body && ico.body.length > 0 && !/text\/html/i.test(ico.contentType)) {
      favicon = `${home.origin}/favicon.ico`;
    }
  }
  facts.favicon = favicon;
  if (!favicon) issues.push(issue('favicon-missing'));

  return { issues, facts };
}
