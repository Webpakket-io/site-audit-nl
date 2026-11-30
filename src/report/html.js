import { getStrings } from '../i18n/index.js';
import { formatBytes, formatMs, groupFindings, scoreBand } from './common.js';

/**
 * Escape any value for use in HTML text and attribute values.
 * @param {unknown} value
 */
export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * A link only for real http(s) URLs, so javascript: and friends never
 * become clickable. Everything is escaped.
 * @param {string | null | undefined} url
 */
function link(url) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return `<a href="${esc(url)}" rel="noopener noreferrer nofollow" target="_blank">${esc(url)}</a>`;
  return esc(url);
}

const CSS = `
:root{color-scheme:light dark;--bg:#f6f7f9;--card:#fff;--text:#16181d;--muted:#5d6470;--line:#e3e6eb;--error:#c62828;--warning:#b26a00;--info:#1565c0;--good:#1b7f3b;--avg:#b26a00;--poor:#c62828;--chip:#eef0f3;--on-badge:#fff}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#0f1115;--card:#171a21;--text:#e8eaee;--muted:#9aa3af;--line:#2a2f39;--error:#ff6b6b;--warning:#f0b429;--info:#6cb4ff;--good:#4cd07d;--avg:#f0b429;--poor:#ff6b6b;--chip:#232833;--on-badge:#111}}
:root[data-theme=dark]{--bg:#0f1115;--card:#171a21;--text:#e8eaee;--muted:#9aa3af;--line:#2a2f39;--error:#ff6b6b;--warning:#f0b429;--info:#6cb4ff;--good:#4cd07d;--avg:#f0b429;--poor:#ff6b6b;--chip:#232833;--on-badge:#111}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Inter,sans-serif}
main{max-width:1100px;margin:0 auto;padding:32px 20px 64px}
header{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap}
h1{font-size:26px;margin:0 0 4px}h2{font-size:19px;margin:36px 0 12px}h3{font-size:16px;margin:0}
.muted{color:var(--muted)}.small{font-size:13px}
a{color:var(--info);word-break:break-all}
button{font:inherit;background:var(--card);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:6px 12px;cursor:pointer}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-top:20px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px}
.stat{font-size:28px;font-weight:700}
.score{display:flex;align-items:center;gap:20px}
.ring{--p:0;--c:var(--good);width:96px;height:96px;border-radius:50%;background:conic-gradient(var(--c) calc(var(--p)*1%),var(--line) 0);display:grid;place-items:center;flex:none}
.ring span{width:76px;height:76px;border-radius:50%;background:var(--card);display:grid;place-items:center;font-size:28px;font-weight:800}
.ring.good{--c:var(--good)}.ring.average{--c:var(--avg)}.ring.poor{--c:var(--poor)}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden}
th,td{text-align:left;padding:8px 12px;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:13px;color:var(--muted);font-weight:600}
tr:last-child td{border-bottom:0}
td.num,th.num{text-align:right;white-space:nowrap}
.badge{display:inline-block;font-size:12px;font-weight:700;padding:2px 8px;border-radius:999px;color:var(--on-badge);white-space:nowrap}
.badge.error{background:var(--error)}.badge.warning{background:var(--warning)}.badge.info{background:var(--info)}
details{background:var(--card);border:1px solid var(--line);border-radius:12px;margin-bottom:10px}
summary{cursor:pointer;padding:12px 16px;display:flex;gap:10px;align-items:center;list-style:none}
summary::-webkit-details-marker{display:none}
summary .count{margin-left:auto;color:var(--muted);font-variant-numeric:tabular-nums}
details ul{margin:0;padding:4px 16px 14px 36px}details li{margin:4px 0}
.chip{display:inline-block;background:var(--chip);border-radius:6px;padding:1px 6px;margin:1px 2px;font-size:12px}
.lh-good{color:var(--good);font-weight:700}.lh-average{color:var(--avg);font-weight:700}.lh-poor{color:var(--poor);font-weight:700}
.scroll{overflow-x:auto}
footer{margin-top:40px;color:var(--muted);font-size:13px}
@media print{button{display:none}details{break-inside:avoid}}
`;

const SCRIPT = `(function(){var r=document.documentElement,k='site-audit-nl-theme';try{var s=localStorage.getItem(k);if(s)r.setAttribute('data-theme',s)}catch(e){}document.getElementById('theme').addEventListener('click',function(){var d=r.getAttribute('data-theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');var n=d==='dark'?'light':'dark';r.setAttribute('data-theme',n);try{localStorage.setItem(k,n)}catch(e){}})})();`;

/**
 * @param {number | null} score
 */
function lhClass(score) {
  if (score == null) return '';
  return score >= 90 ? 'lh-good' : score >= 50 ? 'lh-average' : 'lh-poor';
}

/**
 * Self-contained HTML report: no external resources, light and dark theme.
 * @param {import('./common.js').AuditResult} result
 */
export function renderHtml(result) {
  const t = getStrings(result.lang);
  const s = result.summary;
  const band = scoreBand(result.score);
  const groups = groupFindings(result);
  const source = result.discovery.source === 'sitemap' ? t.ui.sourceSitemap : t.ui.sourceCrawl;
  const validSitemaps = result.discovery.sitemaps.filter((x) => x.valid);

  const top = s.checks.slice(0, 10);
  const topTable = top.length
    ? `<table><thead><tr><th>${esc(t.ui.level)}</th><th>${esc(t.ui.check)}</th><th class="num">${esc(t.ui.count)}</th></tr></thead><tbody>${top
        .map((c) => `<tr><td><span class="badge ${esc(c.level)}">${esc(t.levels[/** @type {'error'} */ (c.level)])}</span></td><td><a href="#check-${esc(c.check)}">${esc(c.title)}</a></td><td class="num">${c.count}</td></tr>`)
        .join('')}</tbody></table>`
    : `<p>${esc(t.ui.noProblems)}</p>`;

  const deductions = result.scoreDeductions.length
    ? `<p class="small muted">${esc(t.ui.deductions)}: ${result.scoreDeductions
        .map((d) => `<span class="chip">${esc(d.check)} -${d.points}</span>`)
        .join(' ')}</p>`
    : '';

  const findings = groups
    .map((g) => {
      const rows = g.rows.slice(0, 500);
      const items = rows
        .map((r) => {
          const where = r.url ? link(r.url) : `<em>${esc(t.ui.wholeSite)}</em>`;
          const extra = r.urls?.length ? `<ul>${r.urls.map((u) => `<li>${link(u)}</li>`).join('')}</ul>` : '';
          return `<li>${where}${r.message ? ` <span class="muted">${esc(r.message)}</span>` : ''}${extra}</li>`;
        })
        .join('');
      const more = g.rows.length > rows.length ? `<li class="muted">${esc(t.ui.moreItems(g.rows.length - rows.length))}</li>` : '';
      return `<details id="check-${esc(g.check)}"${g.level === 'error' ? ' open' : ''}><summary><span class="badge ${esc(g.level)}">${esc(t.levels[g.level])}</span><h3>${esc(g.title)}</h3><span class="count">${g.count}</span></summary><ul>${items}${more}</ul></details>`;
    })
    .join('');

  let lighthouse = '';
  if (result.lighthouse) {
    const rows = result.lighthouse.pages
      .map(
        (p) =>
          `<tr><td>${link(p.url)}${p.error ? `<div class="small muted">${esc(p.error)}</div>` : ''}</td>${[p.performance, p.accessibility, p.bestPractices, p.seo]
            .map((v) => `<td class="num ${lhClass(v)}">${v ?? '-'}</td>`)
            .join('')}<td class="num">${esc(formatMs(p.lcpMs))}</td><td class="num">${p.cls ?? '-'}</td><td class="num">${esc(formatMs(p.tbtMs))}</td><td class="num">${esc(formatBytes(p.totalBytes))}</td></tr>`,
      )
      .join('');
    lighthouse = `<h2>${esc(t.ui.lighthouse)}</h2>${result.lighthouse.error ? `<p class="card">${esc(result.lighthouse.error)}</p>` : ''}${
      rows
        ? `<div class="scroll"><table><thead><tr><th>${esc(t.ui.page)}</th><th class="num">${esc(t.ui.performance)}</th><th class="num">${esc(t.ui.accessibility)}</th><th class="num">${esc(t.ui.bestPractices)}</th><th class="num">${esc(t.ui.seo)}</th><th class="num">${esc(t.ui.lcp)}</th><th class="num">${esc(t.ui.cls)}</th><th class="num">${esc(t.ui.tbt)}</th><th class="num">${esc(t.ui.pageWeight)}</th></tr></thead><tbody>${rows}</tbody></table></div>`
        : ''
    }`;
  }

  const pageRows = result.pages
    .map(
      (p) =>
        `<tr><td>${link(p.url)}</td><td class="num">${p.status || '-'}</td><td>${esc(p.title ?? '')}</td><td class="num">${p.h1Count}</td><td>${
          p.structuredData.types.length ? p.structuredData.types.map((x) => `<span class="chip">${esc(x)}</span>`).join(' ') : `<span class="muted">${esc(t.ui.none)}</span>`
        }</td><td class="num">${p.issues.filter((i) => i.level !== 'info').length}</td></tr>`,
    )
    .join('');

  return `<!doctype html>
<html lang="${esc(result.lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="generator" content="site-audit-nl ${esc(result.tool.version)}">
<title>${esc(t.ui.reportTitle)}: ${esc(result.target.finalUrl)}</title>
<style>${CSS}</style>
</head>
<body>
<main>
<header>
<div>
<h1>${esc(t.ui.reportTitle)}</h1>
<div>${link(result.target.finalUrl)}</div>
<div class="small muted">${esc(t.ui.generated)}: ${esc(result.generatedAt)} · ${esc(t.ui.source)}: ${esc(source)} · ${esc(t.ui.robots)}: ${esc(result.discovery.robots.present ? t.ui.present : t.ui.missing)} · ${esc(t.ui.sitemaps)}: ${validSitemaps.length}</div>
</div>
<button id="theme" type="button">${esc(t.ui.theme)}</button>
</header>

<section class="grid">
<div class="card score"><div class="ring ${band}" style="--p:${result.score}"><span>${result.score}</span></div><div><div class="muted">${esc(t.ui.score)}</div><div class="small muted">/100</div></div></div>
<div class="card"><div class="muted">${esc(t.ui.pages)}</div><div class="stat">${s.pages}</div></div>
<div class="card"><div class="muted">${esc(t.levelsPlural.error)}</div><div class="stat" style="color:var(--error)">${s.errors}</div></div>
<div class="card"><div class="muted">${esc(t.levelsPlural.warning)}</div><div class="stat" style="color:var(--warning)">${s.warnings}</div></div>
<div class="card"><div class="muted">${esc(t.levelsPlural.info)}</div><div class="stat" style="color:var(--info)">${s.infos}</div></div>
</section>
<p class="small muted">${esc(t.ui.scoreExplain)}</p>
${deductions}

<h2>${esc(t.ui.topProblems)}</h2>
${topTable}
${lighthouse}

<h2>${esc(t.ui.allChecks)}</h2>
${findings || `<p>${esc(t.ui.noProblems)}</p>`}

<h2>${esc(t.ui.pageOverview)}</h2>
<div class="scroll"><table><thead><tr><th>${esc(t.ui.page)}</th><th class="num">${esc(t.ui.status)}</th><th>${esc(t.ui.title)}</th><th class="num">H1</th><th>${esc(t.ui.structuredData)}</th><th class="num">!</th></tr></thead><tbody>${pageRows}</tbody></table></div>

<footer>${esc(t.ui.footer)} ${esc(result.tool.version)}</footer>
</main>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
