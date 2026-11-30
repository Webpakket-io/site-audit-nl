import { getStrings } from '../i18n/index.js';
import { formatBytes, formatMs, groupFindings } from './common.js';

/**
 * Escape a value from the audited site for Markdown (tables included).
 * HTML is neutralised too, because most Markdown renderers allow it.
 * @param {unknown} value
 */
export function mdEscape(value) {
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/([\\`*_{}[\]()#+!|~])/g, '\\$1');
}

/**
 * @param {import('./common.js').AuditResult} result
 */
export function renderMarkdown(result) {
  const t = getStrings(result.lang);
  const out = [];
  out.push(`# ${t.ui.reportTitle}: ${mdEscape(result.target.finalUrl)}`);
  out.push('');
  out.push(`**${t.ui.score}: ${result.score}/100**`);
  out.push('');
  out.push(`| ${t.ui.pages} | ${t.levelsPlural.error} | ${t.levelsPlural.warning} | ${t.levelsPlural.info} |`);
  out.push('|---:|---:|---:|---:|');
  out.push(`| ${result.summary.pages} | ${result.summary.errors} | ${result.summary.warnings} | ${result.summary.infos} |`);
  out.push('');
  const source = result.discovery.source === 'sitemap' ? t.ui.sourceSitemap : t.ui.sourceCrawl;
  out.push(`${t.ui.source}: ${source}. ${t.ui.robots}: ${result.discovery.robots.present ? t.ui.present : t.ui.missing}. ${t.ui.generated}: ${result.generatedAt}.`);
  out.push('');
  out.push(`> ${t.ui.scoreExplain}`);
  out.push('');

  out.push(`## ${t.ui.topProblems}`);
  out.push('');
  if (!result.summary.checks.length) out.push(t.ui.noProblems);
  else {
    out.push(`| ${t.ui.level} | ${t.ui.check} | ${t.ui.count} |`);
    out.push('|---|---|---:|');
    for (const c of result.summary.checks.slice(0, 10)) {
      out.push(`| ${t.levels[/** @type {'error'} */ (c.level)]} | ${mdEscape(c.title)} | ${c.count} |`);
    }
  }
  out.push('');

  if (result.lighthouse) {
    out.push(`## ${t.ui.lighthouse}`);
    out.push('');
    if (result.lighthouse.error) out.push(mdEscape(result.lighthouse.error), '');
    if (result.lighthouse.pages.length) {
      out.push(`| ${t.ui.page} | ${t.ui.performance} | ${t.ui.accessibility} | ${t.ui.bestPractices} | ${t.ui.seo} | ${t.ui.lcp} | ${t.ui.cls} | ${t.ui.tbt} | ${t.ui.pageWeight} |`);
      out.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
      for (const p of result.lighthouse.pages) {
        out.push(
          `| ${mdEscape(p.url)}${p.error ? ` (${mdEscape(p.error)})` : ''} | ${p.performance ?? '-'} | ${p.accessibility ?? '-'} | ${p.bestPractices ?? '-'} | ${p.seo ?? '-'} | ${formatMs(p.lcpMs)} | ${p.cls ?? '-'} | ${formatMs(p.tbtMs)} | ${formatBytes(p.totalBytes)} |`,
        );
      }
      out.push('');
    }
  }

  out.push(`## ${t.ui.allChecks}`);
  out.push('');
  for (const g of groupFindings(result)) {
    out.push(`### ${t.levels[g.level]}: ${mdEscape(g.title)} (${g.count})`);
    out.push('');
    for (const row of g.rows.slice(0, 200)) {
      const where = row.url ? mdEscape(row.url) : `*${t.ui.wholeSite}*`;
      out.push(`- ${where}${row.message ? `: ${mdEscape(row.message)}` : ''}`);
      for (const u of row.urls ?? []) out.push(`  - ${mdEscape(u)}`);
    }
    if (g.rows.length > 200) out.push(`- ${t.ui.moreItems(g.rows.length - 200)}`);
    out.push('');
  }

  out.push(`## ${t.ui.pageOverview}`);
  out.push('');
  out.push(`| ${t.ui.page} | ${t.ui.status} | ${t.ui.title} | H1 | ${t.ui.structuredData} |`);
  out.push('|---|---:|---|---:|---|');
  for (const p of result.pages) {
    out.push(
      `| ${mdEscape(p.url)} | ${p.status} | ${mdEscape(p.title ?? '')} | ${p.h1Count} | ${p.structuredData.types.length ? mdEscape(p.structuredData.types.join(', ')) : t.ui.none} |`,
    );
  }
  out.push('');
  out.push(`*${t.ui.footer} ${result.tool.version}*`);
  return `${out.join('\n')}\n`;
}
