# site-audit-nl

Technical SEO audit for a whole website, from the command line. Give it a URL: it finds every page (robots.txt, sitemaps or a crawl), checks the technical SEO basics per page and for the whole site, optionally measures speed with Lighthouse, and gives you a summary in the terminal plus a report in HTML, JSON or Markdown.

Made by [WebPakket.io](https://webpakket.io) for web agencies, freelancers and developers, in the Netherlands and beyond. Reports are available in Dutch (default) and English.

[Nederlandse versie van deze README](README.nl.md)

## Quick start

Requires Node.js 20 or newer.

```bash
npx site-audit-nl https://voorbeeld.nl
npx site-audit-nl https://voorbeeld.nl --format html --out rapport.html
npx site-audit-nl https://voorbeeld.nl --lighthouse --lighthouse-pages 3
npx site-audit-nl https://voorbeeld.nl --lang en --fail-on error
```

Example output (run against `https://webpakket.io` on 30 November 2026, which redirects to `www.webpakket.nl`):

```
site-audit-nl 0.1.0  https://www.webpakket.nl/
Score: 86/100   Pagina's: 85   Fouten: 0   Waarschuwingen: 12   Info: 10
Bron: sitemap (1)   robots.txt: aanwezig

Top 10 problemen
  !  8  Waarschuwing Titel te kort of te lang (30 tot 60 tekens)
  !  3  Waarschuwing Meta description te kort of te lang (70 tot 160 tekens)
  !  1  Waarschuwing Afbeeldingen zonder width/height
  i 10  Info         Afbeeldingen met lege alt (decoratief)

Lighthouse (mobiel)
  https://www.webpakket.nl/
    P 100  A 100  BP 100  SEO 100   LCP 1.1 s  CLS 0  TBT 5 ms  878 KB
  https://www.webpakket.nl/wat-we-doen
    P 100  A 93  BP 100  SEO 100   LCP 1.1 s  CLS 0.001  TBT 9 ms  937 KB
```

With `--lang en` the same summary reads "Pages", "Errors", "Warnings", "Top 10 problems" and so on.

## Options

| Option | Default | Description |
|---|---|---|
| `--format <html\|json\|md>` | none | Report format. Without `--out` the report goes to stdout and the summary to stderr. |
| `--out <file>` | none | Write the report to a file. Without `--format` the format follows the extension (`.html`, `.json`, `.md`). |
| `--lang <nl\|en>` | `nl` | Language of the summary and the report. |
| `--max-pages <n>` | `200` | Maximum number of pages to audit. |
| `--concurrency <n>` | `4` | Maximum parallel requests. |
| `--delay <ms>` | `100` | Minimum pause between requests to the same host. |
| `--timeout <seconds>` | `15` | Timeout per request. |
| `--check-links` | off | Check internal links for 4xx and 5xx (HEAD, falls back to GET). |
| `--ignore-robots` | off | Ignore `Disallow` rules from robots.txt. |
| `--allow-private` | off | Allow private and local IP addresses (see Safety). |
| `--lighthouse` | off | Run Lighthouse (mobile) on the homepage and some other pages. |
| `--lighthouse-pages <n>` | `5` | Number of pages next to the homepage for Lighthouse. |
| `--fail-on <error\|warning>` | none | Exit code 1 when there are problems of this level (or worse). |
| `--quiet` | off | No progress output. |
| `-h, --help` / `-v, --version` | | Help and version. |

Exit codes: `0` done, `1` problems found at the `--fail-on` level, `2` invalid options or the site could not be reached.

## What it checks

### Finding pages

1. Reads `robots.txt` and takes the `Sitemap:` lines.
2. No sitemap in robots.txt: tries `/sitemap.xml`, `/sitemap_index.xml` and `/wp-sitemap.xml`.
3. Follows sitemap indexes (nested sitemaps, up to 3 levels and 50 files) and reads `.xml.gz` files.
4. No sitemap at all: crawls internal links (same host, `www.` ignored) from the homepage, up to `--max-pages`.
5. Respects `Disallow` rules for `*` (or for `site-audit-nl` when robots.txt names it). Turn off with `--ignore-robots`.

### Per page

| Check | Level |
|---|---|
| HTTP status 4xx or 5xx, or page not reachable | error |
| Redirect chain with more than 1 redirect | warning |
| `<title>` missing | error |
| `<title>` shorter than 30 or longer than 60 characters | warning |
| Meta description missing, or shorter than 70 or longer than 160 characters | warning |
| No `<h1>` or more than one `<h1>` | warning |
| Canonical missing, relative, or several different ones | warning |
| Canonical points to another URL | info |
| Canonical points to a URL that does not return 200 | error |
| `<html lang>` or `<meta name="viewport">` missing | warning |
| `noindex` in meta robots or `X-Robots-Tag` | info (often intentional) |
| `og:title`, `og:description` or `og:image` missing | warning |
| Twitter card missing | info |
| Invalid JSON in a JSON-LD block (found `@type`s are listed per page) | error |
| Images without an `alt` attribute | warning |
| Images with an empty `alt` (decorative, counted separately) | info |
| Images without `width`/`height` (unless sized by inline CSS or a Next.js fill image) | warning |
| Images loaded from another domain, with the domain | info |
| Mixed content: `http://` resources on an `https://` page | error |
| Broken internal links (only with `--check-links`) | error |

### Whole site

| Check | Level |
|---|---|
| robots.txt missing / does not reference a sitemap | warning |
| No valid sitemap found | warning |
| Sitemap invalid or unreachable | error |
| URL in the sitemap does not return 200 (redirects count too) | warning |
| Site not available over https / http does not redirect to https | error |
| `www` and non-`www` do not end up on the same variant | warning |
| A non-existent URL returns 200 ("soft 404") | error |
| Duplicate titles and duplicate meta descriptions (noindex pages excluded) | warning |
| No favicon (`<link rel="icon">` on the homepage or `/favicon.ico`) | warning |

### Speed (optional)

`--lighthouse` runs Lighthouse with its default mobile settings on the homepage plus up to `--lighthouse-pages` other pages, one at a time. Per page you get the Performance, Accessibility, Best Practices and SEO scores, plus LCP, CLS, TBT and the total page weight. Chrome is found by chrome-launcher, or set `CHROME_PATH`.

Lighthouse and chrome-launcher are large, so they are **optional** and not installed with the tool. Without them everything except `--lighthouse` works, and the report explains how to add them:

```bash
npm install lighthouse chrome-launcher
```

or in one go with npx:

```bash
npx -p site-audit-nl -p lighthouse -p chrome-launcher site-audit-nl https://voorbeeld.nl --lighthouse
```

Lighthouse results do not affect the score.

## Score

The score runs from 0 to 100:

1. Start at 100.
2. Each **error** costs 5 points, with a maximum of **15 points per check**.
3. Each **warning** costs 2 points, with a maximum of **6 points per check**.
4. **Info** costs nothing.
5. The result is never lower than 0.

"Per check" means per kind of problem, such as `title-length` or `img-alt-missing`. Every occurrence counts (one issue per page, or one per sitemap URL or duplicate group for site checks), but because of the maximum one recurring problem on 200 pages cannot decide the score on its own. Example: 200 pages without a meta description cost 6 points (not 400); add 50 pages with invalid JSON-LD and you lose another 15, so the score is 79.

The HTML and JSON reports list the deduction per check.

## Reports

- **Terminal**: score, number of pages, errors, warnings and info, and the top 10 problems with counts.
- **HTML**: a single self-contained file (no external resources), light and dark theme (follows the system, with a toggle button), the overview at the top and below it, per check, the pages where it goes wrong. Every value from the audited site is escaped, and only `http(s)` URLs become links.
- **JSON**: a fixed, versioned schema, documented in [docs/schema.md](docs/schema.md).
- **Markdown**: the same content as the HTML report, handy for tickets and pull requests.

## Use in CI

```yaml
- run: npx site-audit-nl https://staging.voorbeeld.nl --fail-on error --format json --out seo.json
```

`--fail-on error` exits with code 1 when there is at least one error, `--fail-on warning` when there is at least one error or warning.

## Crawling politely and safely

- At most `--concurrency` parallel requests (default 4) and a short pause per host (`--delay`, default 100 ms).
- Timeout per request (default 15 seconds) and a maximum response size of 5 MB.
- User-Agent: `site-audit-nl/<version> (+https://github.com/Webpakket-io/site-audit-nl)`.
- By default the tool refuses private and local IP addresses (loopback, 10/8, 172.16/12, 192.168/16, link-local including cloud metadata addresses, CGNAT, IPv6 unique local and link-local). This is checked for every request and every redirect hop, after DNS resolution, so you do not scan an internal network by accident. Use `--allow-private` for local development sites.

## Programmatic use

```js
import { runAudit } from 'site-audit-nl';

const result = await runAudit('https://voorbeeld.nl', { lang: 'en', maxPages: 50 });
console.log(result.score, result.summary.checks);
```

The result has the same structure as the JSON report.

## Development

```bash
npm install
npm test
npm run lint
```

Tests use `node:test` against a local test server with small fixture sites in `test/fixtures`. They never touch real websites. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE), copyright WebPakket.io.
