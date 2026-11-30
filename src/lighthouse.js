import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

export class LighthouseUnavailableError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = 'LighthouseUnavailableError';
  }
}

/**
 * Import an optional package: first next to this tool, then from the
 * current working directory (so a project-local install also works).
 * @param {string} name
 */
async function importOptional(name) {
  try {
    return await import(name);
  } catch {
    try {
      const require = createRequire(join(process.cwd(), 'noop.js'));
      return await import(pathToFileURL(require.resolve(name)).href);
    } catch {
      return null;
    }
  }
}

/**
 * @returns {Promise<{ lighthouse: Function, launch: Function }>}
 */
export async function loadLighthouse() {
  const [lh, cl] = await Promise.all([importOptional('lighthouse'), importOptional('chrome-launcher')]);
  if (!lh || !cl) throw new LighthouseUnavailableError('lighthouse or chrome-launcher is not installed');
  return { lighthouse: lh.default ?? lh, launch: cl.launch ?? cl.default?.launch };
}

/**
 * @typedef {object} LighthousePage
 * @property {string} url
 * @property {number | null} performance
 * @property {number | null} accessibility
 * @property {number | null} bestPractices
 * @property {number | null} seo
 * @property {number | null} lcpMs
 * @property {number | null} cls
 * @property {number | null} tbtMs
 * @property {number | null} totalBytes
 * @property {string | null} error
 */

/**
 * Run Lighthouse (default mobile config) on each URL, one at a time.
 * @param {string[]} urls
 * @param {{ log?: (msg: string) => void, onPage?: (url: string) => void }} [options]
 * @returns {Promise<LighthousePage[]>}
 */
export async function runLighthouse(urls, options = {}) {
  const { lighthouse, launch } = await loadLighthouse();
  const chrome = await launch({
    chromePath: process.env.CHROME_PATH || undefined,
    chromeFlags: ['--headless=new', '--disable-gpu', '--no-first-run', ...(process.env.CI ? ['--no-sandbox'] : [])],
    logLevel: 'silent',
  });
  /** @type {LighthousePage[]} */
  const results = [];
  try {
    for (const url of urls) {
      options.onPage?.(url);
      try {
        const run = await lighthouse(url, {
          port: chrome.port,
          output: 'json',
          logLevel: 'error',
          onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
        });
        const lhr = run?.lhr;
        /** @param {string} id */
        const cat = (id) => (lhr?.categories?.[id]?.score == null ? null : Math.round(lhr.categories[id].score * 100));
        /** @param {string} id */
        const num = (id) => {
          const v = lhr?.audits?.[id]?.numericValue;
          return typeof v === 'number' ? v : null;
        };
        results.push({
          url,
          performance: cat('performance'),
          accessibility: cat('accessibility'),
          bestPractices: cat('best-practices'),
          seo: cat('seo'),
          lcpMs: num('largest-contentful-paint') == null ? null : Math.round(/** @type {number} */ (num('largest-contentful-paint'))),
          cls: num('cumulative-layout-shift') == null ? null : Math.round(/** @type {number} */ (num('cumulative-layout-shift')) * 1000) / 1000,
          tbtMs: num('total-blocking-time') == null ? null : Math.round(/** @type {number} */ (num('total-blocking-time'))),
          totalBytes: num('total-byte-weight'),
          error: lhr?.runtimeError?.message ?? null,
        });
      } catch (err) {
        results.push({
          url,
          performance: null,
          accessibility: null,
          bestPractices: null,
          seo: null,
          lcpMs: null,
          cls: null,
          tbtMs: null,
          totalBytes: null,
          error: /** @type {Error} */ (err).message,
        });
      }
    }
  } finally {
    await chrome.kill();
  }
  return results;
}
