/**
 * JSON report. The structure is documented in docs/schema.md.
 * @param {import('./common.js').AuditResult} result
 */
export function renderJson(result) {
  return `${JSON.stringify(result, null, 2)}\n`;
}
