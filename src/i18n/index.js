import nl from './nl.js';
import en from './en.js';

/** @typedef {typeof nl} Strings */

export const LANGUAGES = /** @type {const} */ (['nl', 'en']);

/**
 * @param {string} [lang]
 * @returns {Strings}
 */
export function getStrings(lang = 'nl') {
  return lang === 'en' ? /** @type {Strings} */ (en) : nl;
}

/**
 * Render the human readable message of an issue.
 * @param {Strings} t
 * @param {import('../checks/registry.js').Issue} i
 */
export function issueText(t, i) {
  const def = /** @type {Record<string, { title: string, detail: (p: any) => string }>} */ (t.checks)[i.check];
  if (!def) return { title: i.check, detail: '' };
  let detail = '';
  try {
    detail = def.detail(i.params ?? {});
  } catch {
    detail = '';
  }
  return { title: def.title, detail };
}
