/** @typedef {(p: Record<string, any>) => string} Detail */

/** @param {any[]} list @param {number} [n] */
const list = (list, n = 5) => (list.length > n ? `${list.slice(0, n).join(', ')} (+${list.length - n})` : list.join(', '));

export default {
  code: 'nl',
  levels: { error: 'Fout', warning: 'Waarschuwing', info: 'Info' },
  levelsPlural: { error: 'Fouten', warning: 'Waarschuwingen', info: 'Info' },
  ui: {
    reportTitle: 'SEO-audit',
    score: 'Score',
    pages: "Pagina's",
    generated: 'Gemaakt op',
    source: 'Bron',
    sourceSitemap: 'sitemap',
    sourceCrawl: 'crawl van interne links',
    topProblems: 'Top 10 problemen',
    noProblems: 'Geen problemen gevonden.',
    check: 'Controle',
    level: 'Niveau',
    count: 'Aantal',
    page: 'Pagina',
    details: 'Details',
    wholeSite: 'Hele site',
    allChecks: 'Alle bevindingen per controle',
    pageOverview: "Overzicht per pagina",
    status: 'Status',
    title: 'Titel',
    structuredData: 'Gestructureerde data',
    none: 'geen',
    lighthouse: 'Lighthouse (mobiel)',
    lighthouseSkipped: 'Lighthouse is niet uitgevoerd',
    performance: 'Performance',
    accessibility: 'Toegankelijkheid',
    bestPractices: 'Best practices',
    seo: 'SEO',
    lcp: 'LCP',
    cls: 'CLS',
    tbt: 'TBT',
    pageWeight: 'Paginagrootte',
    theme: 'Thema wisselen',
    robots: 'robots.txt',
    sitemaps: 'Sitemaps',
    present: 'aanwezig',
    missing: 'ontbreekt',
    scoreExplain: 'Start op 100. Per fout gaat er 5 punten af (maximaal 15 per controle), per waarschuwing 2 (maximaal 6 per controle). Info telt niet mee.',
    deductions: 'Aftrek',
    points: 'punten',
    moreItems: (n) => `en nog ${n}`,
    discovering: "Pagina's zoeken",
    auditing: (done, total) => `Pagina's controleren ${done}/${total}`,
    checkingLinks: (n) => `Interne links controleren (${n})`,
    siteChecks: 'Controles voor de hele site',
    runningLighthouse: (url) => `Lighthouse: ${url}`,
    reportWritten: (file) => `Rapport opgeslagen: ${file}`,
    failOn: (level, n) => `--fail-on ${level}: ${n} probleem/problemen gevonden, exitcode 1`,
    footer: 'Gemaakt met site-audit-nl van WebPakket.io',
    lighthouseInstall:
      'Lighthouse is niet geinstalleerd. Installeer de optionele pakketten in je project met "npm install lighthouse chrome-launcher", of draai via npx met "npx -p site-audit-nl -p lighthouse -p chrome-launcher site-audit-nl <url> --lighthouse".',
  },
  checks: {
    'fetch-failed': { title: 'Pagina niet bereikbaar', detail: (p) => `${p.code}: ${p.message}` },
    'http-status': { title: 'HTTP-foutstatus', detail: (p) => `status ${p.status}` },
    'redirect-chain': { title: 'Redirectketen (meer dan 1 redirect)', detail: (p) => `${p.count} redirects: ${p.chain.join(' > ')}` },
    'too-large': { title: 'Pagina groter dan 5 MB', detail: () => 'alleen de eerste 5 MB is gecontroleerd' },
    'not-html': { title: 'Geen HTML-pagina', detail: (p) => `content-type: ${p.contentType || 'onbekend'}` },
    'title-missing': { title: 'Titel ontbreekt', detail: () => '' },
    'title-length': { title: 'Titel te kort of te lang (30 tot 60 tekens)', detail: (p) => `${p.length} tekens: "${p.value}"` },
    'description-missing': { title: 'Meta description ontbreekt', detail: () => '' },
    'description-length': { title: 'Meta description te kort of te lang (70 tot 160 tekens)', detail: (p) => `${p.length} tekens: "${p.value}"` },
    'h1-missing': { title: 'Geen H1', detail: () => '' },
    'h1-multiple': { title: "Meerdere H1's", detail: (p) => `${p.count} keer: ${list(p.values.map((v) => `"${v}"`), 3)}` },
    'canonical-missing': { title: 'Canonical ontbreekt', detail: () => '' },
    'canonical-multiple': { title: 'Meerdere verschillende canonicals', detail: (p) => list(p.values) },
    'canonical-relative': { title: 'Canonical is geen absolute URL', detail: (p) => p.value },
    'canonical-other': { title: 'Canonical wijst naar een andere URL', detail: (p) => p.target },
    'canonical-target': { title: 'Canonical wijst naar een pagina die geen 200 geeft', detail: (p) => `${p.target} (${p.status ? `status ${p.status}` : p.error})` },
    'lang-missing': { title: '<html lang> ontbreekt', detail: () => '' },
    'viewport-missing': { title: 'Meta viewport ontbreekt', detail: () => '' },
    noindex: { title: 'Pagina staat op noindex', detail: (p) => p.value },
    'og-missing': { title: 'Open Graph-tags ontbreken', detail: (p) => list(p.missing) },
    'twitter-card-missing': { title: 'Twitter card ontbreekt', detail: () => '' },
    'jsonld-invalid': { title: 'Ongeldige JSON-LD', detail: (p) => `blok ${p.block}: ${p.error}` },
    'img-alt-missing': { title: 'Afbeeldingen zonder alt-attribuut', detail: (p) => `${p.count}: ${list(p.examples, 3)}` },
    'img-alt-empty': { title: 'Afbeeldingen met lege alt (decoratief)', detail: (p) => `${p.count}` },
    'img-dimensions-missing': { title: 'Afbeeldingen zonder width/height', detail: (p) => `${p.count}: ${list(p.examples, 3)}` },
    'img-external': { title: 'Afbeeldingen van een ander domein', detail: (p) => list(p.domains.map((d) => `${d.domain} (${d.count})`)) },
    'mixed-content': { title: 'Mixed content (http op een https-pagina)', detail: (p) => `${p.count}: ${list(p.examples, 3)}` },
    'broken-link': { title: 'Kapotte interne link', detail: (p) => `${p.target} (${p.status ? `status ${p.status}` : p.error})` },
    'robots-missing': { title: 'robots.txt ontbreekt', detail: (p) => `${p.url} (status ${p.status})` },
    'robots-no-sitemap': { title: 'robots.txt verwijst niet naar een sitemap', detail: (p) => p.url },
    'sitemap-missing': { title: 'Geen geldige sitemap gevonden', detail: () => '' },
    'sitemap-invalid': { title: 'Sitemap ongeldig of niet bereikbaar', detail: (p) => `${p.url} (status ${p.status})${p.reason ? `: ${p.reason}` : ''}` },
    'sitemap-non-200': { title: 'URL in sitemap geeft geen status 200', detail: (p) => `${p.url} (status ${p.status})` },
    'https-missing': { title: 'Site is niet bereikbaar via https', detail: (p) => p.url },
    'https-redirect': { title: 'http stuurt niet door naar https', detail: (p) => `${p.from} > ${p.to}` },
    'www-inconsistent': { title: 'www en zonder www komen niet uit op dezelfde variant', detail: (p) => `${p.apex} en ${p.www}` },
    'soft-404': { title: 'Soft 404: niet-bestaande URL geeft status 200', detail: (p) => `${p.url} geeft ${p.status}` },
    'duplicate-title': { title: 'Dubbele titel', detail: (p) => `"${p.value}" op ${p.urls.length} pagina's` },
    'duplicate-description': { title: 'Dubbele meta description', detail: (p) => `"${p.value}" op ${p.urls.length} pagina's` },
    'favicon-missing': { title: 'Favicon ontbreekt', detail: () => '' },
  },
  help: `site-audit-nl, technische SEO-audit voor een hele website

Gebruik:
  site-audit-nl <url> [opties]

Opties:
  --format <html|json|md>    Rapportformaat (zonder --out naar stdout)
  --out <bestand>            Rapport opslaan (formaat volgt uit extensie)
  --lang <nl|en>             Taal van rapport en uitvoer (standaard nl)
  --max-pages <n>            Maximaal aantal pagina's (standaard 200)
  --concurrency <n>          Gelijktijdige requests (standaard 4)
  --delay <ms>               Pauze tussen requests per host (standaard 100)
  --timeout <seconden>       Time-out per request (standaard 15)
  --check-links              Interne links controleren op 4xx/5xx
  --ignore-robots            Disallow-regels uit robots.txt negeren
  --allow-private            Ook privé- en lokale IP-adressen toestaan
  --lighthouse               Lighthouse (mobiel) draaien
  --lighthouse-pages <n>     Extra pagina's naast de homepage (standaard 5)
  --fail-on <error|warning>  Exitcode 1 bij problemen van dit niveau
  --quiet                    Geen voortgang tonen
  -h, --help                 Deze hulp
  -v, --version              Versie tonen
`,
};
