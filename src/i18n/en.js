/** @param {any[]} list @param {number} [n] */
const list = (list, n = 5) => (list.length > n ? `${list.slice(0, n).join(', ')} (+${list.length - n})` : list.join(', '));

export default {
  code: 'en',
  levels: { error: 'Error', warning: 'Warning', info: 'Info' },
  levelsPlural: { error: 'Errors', warning: 'Warnings', info: 'Info' },
  ui: {
    reportTitle: 'SEO audit',
    score: 'Score',
    pages: 'Pages',
    generated: 'Generated',
    source: 'Source',
    sourceSitemap: 'sitemap',
    sourceCrawl: 'crawl of internal links',
    topProblems: 'Top 10 problems',
    noProblems: 'No problems found.',
    check: 'Check',
    level: 'Level',
    count: 'Count',
    page: 'Page',
    details: 'Details',
    wholeSite: 'Whole site',
    allChecks: 'All findings by check',
    pageOverview: 'Overview per page',
    status: 'Status',
    title: 'Title',
    structuredData: 'Structured data',
    none: 'none',
    lighthouse: 'Lighthouse (mobile)',
    lighthouseSkipped: 'Lighthouse did not run',
    performance: 'Performance',
    accessibility: 'Accessibility',
    bestPractices: 'Best practices',
    seo: 'SEO',
    lcp: 'LCP',
    cls: 'CLS',
    tbt: 'TBT',
    pageWeight: 'Page weight',
    theme: 'Toggle theme',
    robots: 'robots.txt',
    sitemaps: 'Sitemaps',
    present: 'present',
    missing: 'missing',
    scoreExplain: 'Starts at 100. Each error costs 5 points (at most 15 per check), each warning 2 (at most 6 per check). Info does not count.',
    deductions: 'Deductions',
    points: 'points',
    moreItems: (n) => `and ${n} more`,
    discovering: 'Discovering pages',
    auditing: (done, total) => `Checking pages ${done}/${total}`,
    checkingLinks: (n) => `Checking internal links (${n})`,
    siteChecks: 'Running site-wide checks',
    runningLighthouse: (url) => `Lighthouse: ${url}`,
    reportWritten: (file) => `Report written: ${file}`,
    failOn: (level, n) => `--fail-on ${level}: ${n} problem(s) found, exit code 1`,
    footer: 'Made with site-audit-nl by WebPakket.io',
    lighthouseInstall:
      'Lighthouse is not installed. Install the optional packages in your project with "npm install lighthouse chrome-launcher", or run through npx with "npx -p site-audit-nl -p lighthouse -p chrome-launcher site-audit-nl <url> --lighthouse".',
  },
  checks: {
    'fetch-failed': { title: 'Page not reachable', detail: (p) => `${p.code}: ${p.message}` },
    'http-status': { title: 'HTTP error status', detail: (p) => `status ${p.status}` },
    'redirect-chain': { title: 'Redirect chain (more than 1 redirect)', detail: (p) => `${p.count} redirects: ${p.chain.join(' > ')}` },
    'too-large': { title: 'Page larger than 5 MB', detail: () => 'only the first 5 MB was checked' },
    'not-html': { title: 'Not an HTML page', detail: (p) => `content-type: ${p.contentType || 'unknown'}` },
    'title-missing': { title: 'Title missing', detail: () => '' },
    'title-length': { title: 'Title too short or too long (30 to 60 characters)', detail: (p) => `${p.length} characters: "${p.value}"` },
    'description-missing': { title: 'Meta description missing', detail: () => '' },
    'description-length': { title: 'Meta description too short or too long (70 to 160 characters)', detail: (p) => `${p.length} characters: "${p.value}"` },
    'h1-missing': { title: 'No H1', detail: () => '' },
    'h1-multiple': { title: 'Multiple H1s', detail: (p) => `${p.count} times: ${list(p.values.map((v) => `"${v}"`), 3)}` },
    'canonical-missing': { title: 'Canonical missing', detail: () => '' },
    'canonical-multiple': { title: 'Multiple different canonicals', detail: (p) => list(p.values) },
    'canonical-relative': { title: 'Canonical is not an absolute URL', detail: (p) => p.value },
    'canonical-other': { title: 'Canonical points to another URL', detail: (p) => p.target },
    'canonical-target': { title: 'Canonical points to a page that does not return 200', detail: (p) => `${p.target} (${p.status ? `status ${p.status}` : p.error})` },
    'lang-missing': { title: '<html lang> missing', detail: () => '' },
    'viewport-missing': { title: 'Meta viewport missing', detail: () => '' },
    noindex: { title: 'Page is set to noindex', detail: (p) => p.value },
    'og-missing': { title: 'Open Graph tags missing', detail: (p) => list(p.missing) },
    'twitter-card-missing': { title: 'Twitter card missing', detail: () => '' },
    'jsonld-invalid': { title: 'Invalid JSON-LD', detail: (p) => `block ${p.block}: ${p.error}` },
    'img-alt-missing': { title: 'Images without alt attribute', detail: (p) => `${p.count}: ${list(p.examples, 3)}` },
    'img-alt-empty': { title: 'Images with empty alt (decorative)', detail: (p) => `${p.count}` },
    'img-dimensions-missing': { title: 'Images without width/height', detail: (p) => `${p.count}: ${list(p.examples, 3)}` },
    'img-external': { title: 'Images from another domain', detail: (p) => list(p.domains.map((d) => `${d.domain} (${d.count})`)) },
    'mixed-content': { title: 'Mixed content (http on an https page)', detail: (p) => `${p.count}: ${list(p.examples, 3)}` },
    'broken-link': { title: 'Broken internal link', detail: (p) => `${p.target} (${p.status ? `status ${p.status}` : p.error})` },
    'robots-missing': { title: 'robots.txt missing', detail: (p) => `${p.url} (status ${p.status})` },
    'robots-no-sitemap': { title: 'robots.txt does not reference a sitemap', detail: (p) => p.url },
    'sitemap-missing': { title: 'No valid sitemap found', detail: () => '' },
    'sitemap-invalid': { title: 'Sitemap invalid or unreachable', detail: (p) => `${p.url} (status ${p.status})${p.reason ? `: ${p.reason}` : ''}` },
    'sitemap-non-200': { title: 'Sitemap URL does not return status 200', detail: (p) => `${p.url} (status ${p.status})` },
    'https-missing': { title: 'Site is not reachable over https', detail: (p) => p.url },
    'https-redirect': { title: 'http does not redirect to https', detail: (p) => `${p.from} > ${p.to}` },
    'www-inconsistent': { title: 'www and non-www do not end up on the same variant', detail: (p) => `${p.apex} and ${p.www}` },
    'soft-404': { title: 'Soft 404: a non-existent URL returns status 200', detail: (p) => `${p.url} returns ${p.status}` },
    'duplicate-title': { title: 'Duplicate title', detail: (p) => `"${p.value}" on ${p.urls.length} pages` },
    'duplicate-description': { title: 'Duplicate meta description', detail: (p) => `"${p.value}" on ${p.urls.length} pages` },
    'favicon-missing': { title: 'Favicon missing', detail: () => '' },
  },
  help: `site-audit-nl, technical SEO audit for a whole website

Usage:
  site-audit-nl <url> [options]

Options:
  --format <html|json|md>    Report format (to stdout without --out)
  --out <file>               Write the report to a file (format from extension)
  --lang <nl|en>             Language of report and output (default nl)
  --max-pages <n>            Maximum number of pages (default 200)
  --concurrency <n>          Parallel requests (default 4)
  --delay <ms>               Pause between requests per host (default 100)
  --timeout <seconds>        Timeout per request (default 15)
  --check-links              Check internal links for 4xx/5xx
  --ignore-robots            Ignore Disallow rules from robots.txt
  --allow-private            Also allow private and local IP addresses
  --lighthouse               Run Lighthouse (mobile)
  --lighthouse-pages <n>     Extra pages next to the homepage (default 5)
  --fail-on <error|warning>  Exit code 1 when problems of this level exist
  --quiet                    Do not show progress
  -h, --help                 This help
  -v, --version              Show version
`,
};
