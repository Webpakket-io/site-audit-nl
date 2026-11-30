import { Fetcher, VERSION } from './fetch.js';
import { discover } from './discover.js';
import { auditPage, checkLink } from './checks/page.js';
import { runSiteChecks } from './checks/site.js';
import { CHECKS, issue } from './checks/registry.js';
import { computeScore } from './score.js';
import { getStrings, issueText } from './i18n/index.js';
import { runLighthouse, LighthouseUnavailableError } from './lighthouse.js';
import { normalizeInputUrl, looksLikeAsset } from './util.js';

export { VERSION } from './fetch.js';
export const SCHEMA_VERSION = 1;

/**
 * @typedef {object} AuditOptions
 * @property {'nl' | 'en'} [lang]
 * @property {number} [maxPages]
 * @property {number} [concurrency]
 * @property {number} [timeoutMs]
 * @property {number} [delayMs]
 * @property {boolean} [checkLinks]
 * @property {boolean} [ignoreRobots]
 * @property {boolean} [allowPrivate]
 * @property {boolean} [lighthouse]
 * @property {number} [lighthousePages]
 * @property {(msg: string) => void} [log]
 * @property {(msg: string) => void} [progress]
 */

const LEVEL_ORDER = { error: 0, warning: 1, info: 2 };

/**
 * Run the full audit and return the result object (see docs/schema.md).
 * @param {string} input
 * @param {AuditOptions} [options]
 */
export async function runAudit(input, options = {}) {
  const lang = options.lang === 'en' ? 'en' : 'nl';
  const t = getStrings(lang);
  const log = options.log ?? (() => {});
  const progress = options.progress ?? log;
  const maxPages = options.maxPages ?? 200;
  const startUrl = normalizeInputUrl(input);
  const started = Date.now();

  const fetcher = new Fetcher({
    concurrency: options.concurrency ?? 4,
    timeoutMs: options.timeoutMs ?? 15000,
    hostDelayMs: options.delayMs ?? 100,
    allowPrivate: options.allowPrivate ?? false,
  });

  log(t.ui.discovering);
  const discovery = await discover(startUrl, { maxPages, ignoreRobots: options.ignoreRobots, log }, fetcher);

  const listed = new Set(discovery.sitemapUrls);
  let done = 0;
  const pages = await Promise.all(
    discovery.pages.map(async (url) => {
      const page = await auditPage(url, fetcher, { fromSitemap: listed.has(url) });
      done++;
      progress(t.ui.auditing(done, discovery.pages.length));
      return page;
    }),
  );

  /** @type {{ checked: number } | null} */
  let linkStats = null;
  if (options.checkLinks) {
    /** @type {Set<string>} */
    const targets = new Set();
    for (const p of pages) for (const l of p.internalLinks) if (!looksLikeAsset(l)) targets.add(l);
    const list = [...targets].slice(0, 2000);
    log(t.ui.checkingLinks(list.length));
    const statuses = new Map(await Promise.all(list.map(async (u) => /** @type {const} */ ([u, await checkLink(u, fetcher)]))));
    for (const p of pages) {
      for (const l of p.internalLinks) {
        const s = statuses.get(l);
        if (s && (s.error || s.status >= 400)) {
          p.issues.push(issue('broken-link', { target: l, status: s.status, error: s.error }));
        }
      }
    }
    linkStats = { checked: list.length };
  }

  log(t.ui.siteChecks);
  const site = await runSiteChecks({ discovery, pages, fetcher });

  /** @type {null | { pages: import('./lighthouse.js').LighthousePage[], error: string | null }} */
  let lighthouse = null;
  if (options.lighthouse) {
    const candidates = [discovery.homeUrl];
    for (const p of pages) {
      if (candidates.length > (options.lighthousePages ?? 5)) break;
      if (p.status === 200 && p.html && !candidates.includes(p.finalUrl)) candidates.push(p.finalUrl);
    }
    try {
      lighthouse = { pages: await runLighthouse(candidates, { onPage: (u) => log(t.ui.runningLighthouse(u)) }), error: null };
    } catch (err) {
      const msg = err instanceof LighthouseUnavailableError ? t.ui.lighthouseInstall : /** @type {Error} */ (err).message;
      lighthouse = { pages: [], error: msg };
    }
  }

  return buildResult({ startUrl, discovery, pages, site, lighthouse, lang, options: { ...options, maxPages }, started, requests: fetcher.requestCount, linkStats });
}

/**
 * Turn the raw audit data into the stable JSON structure.
 * @param {any} data
 */
export function buildResult({ startUrl, discovery, pages, site, lighthouse, lang, options, started, requests, linkStats }) {
  const t = getStrings(lang);
  /** @param {import('./checks/registry.js').Issue} i */
  const render = (i) => {
    const { title, detail } = issueText(t, i);
    return { check: i.check, level: i.level, title, message: detail, params: i.params };
  };
  const allIssues = [...pages.flatMap((/** @type {any} */ p) => p.issues), ...site.issues];
  const { score, deductions } = computeScore(allIssues);

  /** @type {Map<string, { check: string, level: string, title: string, count: number, pages: number }>} */
  const byCheck = new Map();
  for (const p of pages) {
    const seen = new Set();
    for (const i of p.issues) {
      const e = byCheck.get(i.check) ?? { check: i.check, level: i.level, title: issueText(t, i).title, count: 0, pages: 0 };
      e.count++;
      if (!seen.has(i.check)) {
        e.pages++;
        seen.add(i.check);
      }
      byCheck.set(i.check, e);
    }
  }
  for (const i of site.issues) {
    const e = byCheck.get(i.check) ?? { check: i.check, level: i.level, title: issueText(t, i).title, count: 0, pages: 0 };
    e.count++;
    byCheck.set(i.check, e);
  }
  const checks = [...byCheck.values()].sort(
    (a, b) => LEVEL_ORDER[/** @type {'error'} */ (a.level)] - LEVEL_ORDER[/** @type {'error'} */ (b.level)] || b.count - a.count || a.check.localeCompare(b.check),
  );
  const totals = { error: 0, warning: 0, info: 0 };
  for (const i of allIssues) totals[/** @type {'error'} */ (i.level)]++;

  return {
    schemaVersion: SCHEMA_VERSION,
    tool: { name: 'site-audit-nl', version: VERSION, homepage: 'https://github.com/Webpakket-io/site-audit-nl' },
    generatedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    lang,
    target: { input: startUrl, finalUrl: discovery.homeUrl, origin: discovery.origin },
    options: {
      maxPages: options.maxPages,
      concurrency: options.concurrency ?? 4,
      timeoutMs: options.timeoutMs ?? 15000,
      delayMs: options.delayMs ?? 100,
      checkLinks: Boolean(options.checkLinks),
      ignoreRobots: Boolean(options.ignoreRobots),
      allowPrivate: Boolean(options.allowPrivate),
      lighthouse: Boolean(options.lighthouse),
      lighthousePages: options.lighthousePages ?? 5,
    },
    discovery: {
      source: discovery.source,
      robots: discovery.robots,
      sitemaps: discovery.sitemaps,
      sitemapUrlCount: discovery.sitemapUrls.length,
      pageCount: pages.length,
      skippedByRobots: discovery.skippedByRobots,
      requests,
      linksChecked: linkStats?.checked ?? null,
    },
    score,
    scoreDeductions: deductions,
    summary: {
      pages: pages.length,
      errors: totals.error,
      warnings: totals.warning,
      infos: totals.info,
      checks,
    },
    site: {
      facts: site.facts,
      issues: site.issues.map(render),
    },
    pages: pages.map((/** @type {import('./checks/page.js').PageData} */ p) => ({
      url: p.url,
      finalUrl: p.finalUrl,
      status: p.status,
      redirectChain: p.redirectChain,
      html: p.html,
      fromSitemap: p.fromSitemap,
      title: p.title,
      metaDescription: p.metaDescription,
      h1Count: p.h1Count,
      canonical: p.canonical,
      lang: p.lang,
      noindex: p.noindex,
      structuredData: p.structuredData,
      images: p.images,
      issues: p.issues.map(render),
    })),
    lighthouse,
  };
}

/**
 * Number of problems at or above the given level.
 * @param {ReturnType<typeof buildResult>} result
 * @param {'error' | 'warning'} level
 */
export function countAtLevel(result, level) {
  return level === 'error' ? result.summary.errors : result.summary.errors + result.summary.warnings;
}

export { CHECKS };
