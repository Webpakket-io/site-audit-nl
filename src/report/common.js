/**
 * Helpers shared by the report renderers.
 * @typedef {ReturnType<typeof import('../audit.js').buildResult>} AuditResult
 */

/**
 * @typedef {object} FindingRow
 * @property {string | null} url      Page the finding belongs to, null for the whole site.
 * @property {string} message
 * @property {string[]} [urls]        Extra URLs (duplicates).
 *
 * @typedef {object} FindingGroup
 * @property {string} check
 * @property {'error' | 'warning' | 'info'} level
 * @property {string} title
 * @property {number} count
 * @property {FindingRow[]} rows
 */

/**
 * All findings grouped by check, in the order of summary.checks.
 * @param {AuditResult} result
 * @returns {FindingGroup[]}
 */
export function groupFindings(result) {
  /** @type {Map<string, FindingGroup>} */
  const groups = new Map();
  for (const c of result.summary.checks) {
    groups.set(c.check, { check: c.check, level: /** @type {any} */ (c.level), title: c.title, count: c.count, rows: [] });
  }
  for (const p of result.pages) {
    for (const i of p.issues) groups.get(i.check)?.rows.push({ url: p.url, message: i.message });
  }
  for (const i of result.site.issues) {
    const params = /** @type {Record<string, any>} */ (i.params);
    groups.get(i.check)?.rows.push({
      url: typeof params.url === 'string' ? params.url : null,
      message: i.message,
      urls: Array.isArray(params.urls) ? params.urls : undefined,
    });
  }
  return [...groups.values()];
}

/**
 * @param {number | null | undefined} bytes
 */
export function formatBytes(bytes) {
  if (bytes == null) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * @param {number | null | undefined} ms
 */
export function formatMs(ms) {
  if (ms == null) return '';
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`;
}

/**
 * @param {number} score
 */
export function scoreBand(score) {
  if (score >= 90) return 'good';
  if (score >= 50) return 'average';
  return 'poor';
}
