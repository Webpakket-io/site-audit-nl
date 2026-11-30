/**
 * Every check the tool can report, with its fixed level and scope.
 * The i18n files hold a title and detail text for every id here, and a
 * test makes sure they stay in sync.
 *
 * @typedef {'error' | 'warning' | 'info'} Level
 * @typedef {{ level: Level, scope: 'page' | 'site' }} CheckDef
 */

/** @type {Record<string, CheckDef>} */
export const CHECKS = {
  // per page
  'fetch-failed': { level: 'error', scope: 'page' },
  'http-status': { level: 'error', scope: 'page' },
  'redirect-chain': { level: 'warning', scope: 'page' },
  'too-large': { level: 'warning', scope: 'page' },
  'not-html': { level: 'info', scope: 'page' },
  'title-missing': { level: 'error', scope: 'page' },
  'title-length': { level: 'warning', scope: 'page' },
  'description-missing': { level: 'warning', scope: 'page' },
  'description-length': { level: 'warning', scope: 'page' },
  'h1-missing': { level: 'warning', scope: 'page' },
  'h1-multiple': { level: 'warning', scope: 'page' },
  'canonical-missing': { level: 'warning', scope: 'page' },
  'canonical-multiple': { level: 'warning', scope: 'page' },
  'canonical-relative': { level: 'warning', scope: 'page' },
  'canonical-other': { level: 'info', scope: 'page' },
  'canonical-target': { level: 'error', scope: 'page' },
  'lang-missing': { level: 'warning', scope: 'page' },
  'viewport-missing': { level: 'warning', scope: 'page' },
  noindex: { level: 'info', scope: 'page' },
  'og-missing': { level: 'warning', scope: 'page' },
  'twitter-card-missing': { level: 'info', scope: 'page' },
  'jsonld-invalid': { level: 'error', scope: 'page' },
  'img-alt-missing': { level: 'warning', scope: 'page' },
  'img-alt-empty': { level: 'info', scope: 'page' },
  'img-dimensions-missing': { level: 'warning', scope: 'page' },
  'img-external': { level: 'info', scope: 'page' },
  'mixed-content': { level: 'error', scope: 'page' },
  'broken-link': { level: 'error', scope: 'page' },
  // whole site
  'robots-missing': { level: 'warning', scope: 'site' },
  'robots-no-sitemap': { level: 'warning', scope: 'site' },
  'sitemap-missing': { level: 'warning', scope: 'site' },
  'sitemap-invalid': { level: 'error', scope: 'site' },
  'sitemap-non-200': { level: 'warning', scope: 'site' },
  'https-missing': { level: 'error', scope: 'site' },
  'https-redirect': { level: 'error', scope: 'site' },
  'www-inconsistent': { level: 'warning', scope: 'site' },
  'soft-404': { level: 'error', scope: 'site' },
  'duplicate-title': { level: 'warning', scope: 'site' },
  'duplicate-description': { level: 'warning', scope: 'site' },
  'favicon-missing': { level: 'warning', scope: 'site' },
};

export const LEVELS = /** @type {const} */ (['error', 'warning', 'info']);

/**
 * @typedef {object} Issue
 * @property {string} check
 * @property {Level} level
 * @property {Record<string, any>} params
 */

/**
 * @param {string} check
 * @param {Record<string, any>} [params]
 * @returns {Issue}
 */
export function issue(check, params = {}) {
  const def = CHECKS[check];
  if (!def) throw new Error(`unknown check ${check}`);
  return { check, level: def.level, params };
}
