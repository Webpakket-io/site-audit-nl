import { getStrings } from '../i18n/index.js';
import { formatBytes, formatMs, scoreBand } from './common.js';

/**
 * @param {boolean} enabled
 */
function colors(enabled) {
  /** @param {string} code */
  const wrap = (code) => (/** @type {string} */ s) => (enabled ? `\x1b[${code}m${s}\x1b[0m` : s);
  return { red: wrap('31'), yellow: wrap('33'), cyan: wrap('36'), green: wrap('32'), bold: wrap('1'), dim: wrap('2') };
}

/**
 * Strip control characters so a hostile page title cannot mess with the terminal.
 * @param {unknown} s
 */
function clean(s) {
  // eslint-disable-next-line no-control-regex
  return String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');
}

/**
 * Short summary for the terminal: score, page count, top 10 problems.
 * @param {import('./common.js').AuditResult} result
 * @param {{ color?: boolean }} [options]
 */
export function renderTerminal(result, options = {}) {
  const t = getStrings(result.lang);
  const c = colors(options.color ?? false);
  const band = scoreBand(result.score);
  const scoreColor = band === 'good' ? c.green : band === 'average' ? c.yellow : c.red;
  const lines = [];
  lines.push(`${c.bold(`site-audit-nl ${result.tool.version}`)}  ${clean(result.target.finalUrl)}`);
  lines.push(
    `${t.ui.score}: ${c.bold(scoreColor(`${result.score}/100`))}   ${t.ui.pages}: ${result.summary.pages}   ` +
      `${c.red(`${t.levelsPlural.error}: ${result.summary.errors}`)}   ${c.yellow(`${t.levelsPlural.warning}: ${result.summary.warnings}`)}   ` +
      `${c.cyan(`${t.levelsPlural.info}: ${result.summary.infos}`)}`,
  );
  const sitemapCount = result.discovery.sitemaps.filter((s) => s.valid).length;
  lines.push(
    c.dim(
      `${t.ui.source}: ${result.discovery.source === 'sitemap' ? `${t.ui.sourceSitemap} (${sitemapCount})` : t.ui.sourceCrawl}   ` +
        `${t.ui.robots}: ${result.discovery.robots.present ? t.ui.present : t.ui.missing}`,
    ),
  );
  lines.push('');
  lines.push(c.bold(t.ui.topProblems));
  const top = result.summary.checks.slice(0, 10);
  if (!top.length) lines.push(`  ${c.green(t.ui.noProblems)}`);
  const width = Math.max(...top.map((x) => String(x.count).length), 1);
  for (const x of top) {
    const mark = x.level === 'error' ? c.red('x') : x.level === 'warning' ? c.yellow('!') : c.cyan('i');
    const lvl = x.level === 'error' ? c.red : x.level === 'warning' ? c.yellow : c.cyan;
    lines.push(`  ${mark} ${String(x.count).padStart(width)}  ${lvl(t.levels[/** @type {'error'} */ (x.level)].padEnd(12))} ${x.title}`);
  }
  if (result.lighthouse) {
    lines.push('');
    lines.push(c.bold(t.ui.lighthouse));
    if (result.lighthouse.error) lines.push(`  ${c.yellow(clean(result.lighthouse.error))}`);
    for (const p of result.lighthouse.pages) {
      if (p.error && p.performance == null) {
        lines.push(`  ${clean(p.url)}  ${c.red(clean(p.error))}`);
        continue;
      }
      lines.push(
        `  ${clean(p.url)}\n    P ${p.performance ?? '-'}  A ${p.accessibility ?? '-'}  BP ${p.bestPractices ?? '-'}  SEO ${p.seo ?? '-'}   ` +
          `LCP ${formatMs(p.lcpMs)}  CLS ${p.cls ?? '-'}  TBT ${formatMs(p.tbtMs)}  ${formatBytes(p.totalBytes)}`,
      );
    }
  }
  return `${lines.join('\n')}\n`;
}
