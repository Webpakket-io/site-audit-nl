# JSON report schema

`site-audit-nl --format json` writes one JSON object. The structure below is stable within a `schemaVersion`. Fields may be added in a minor release; removing or renaming a field raises `schemaVersion`.

Current `schemaVersion`: **1**.

Texts (`title`, `message`) are in the language of `lang`. Use `check` and `params` when you process the report by machine: they do not depend on the language.

## Top level

| Field | Type | Description |
|---|---|---|
| `schemaVersion` | number | Always `1` for this version of the schema. |
| `tool` | object | `{ name: "site-audit-nl", version: string, homepage: string }` |
| `generatedAt` | string | ISO 8601 timestamp (UTC). |
| `durationMs` | number | Total run time. |
| `lang` | `"nl"` \| `"en"` | Language of `title` and `message` fields. |
| `target` | object | `{ input, finalUrl, origin }`: the URL you gave (normalised), the homepage after redirects, and its origin. |
| `options` | object | Effective options: `maxPages`, `concurrency`, `timeoutMs`, `delayMs`, `checkLinks`, `ignoreRobots`, `allowPrivate`, `lighthouse`, `lighthousePages`. |
| `discovery` | [Discovery](#discovery) | How pages were found. |
| `score` | number | 0 to 100, see the README. |
| `scoreDeductions` | array | `{ check, level, count, points }` per check that cost points, highest first. |
| `summary` | [Summary](#summary) | Totals and the list of checks with findings. |
| `site` | object | `{ facts: object, issues: Issue[] }`, see [Site](#site). |
| `pages` | [Page](#page)[] | One entry per audited URL, homepage first. |
| `lighthouse` | object \| null | `null` without `--lighthouse`, otherwise [Lighthouse](#lighthouse). |

## Discovery

| Field | Type | Description |
|---|---|---|
| `source` | `"sitemap"` \| `"crawl"` | Pages came from sitemaps, or from crawling internal links. |
| `robots` | object | `{ url, present, status, sitemaps: string[], ruleCount, respected }` |
| `sitemaps` | object[] | Every sitemap file that was fetched: `{ url, status, valid, type: "urlset" \| "sitemapindex" \| null, urlCount, fromRobots, gzip, html, error: string \| null }` |
| `sitemapUrlCount` | number | Same-site URLs listed in all sitemaps. |
| `pageCount` | number | Number of audited pages. |
| `skippedByRobots` | number | URLs skipped because of a `Disallow` rule. |
| `requests` | number | HTTP requests made (excluding Lighthouse). |
| `linksChecked` | number \| null | Internal links checked with `--check-links`, otherwise `null`. |

## Summary

| Field | Type | Description |
|---|---|---|
| `pages` | number | Number of audited pages. |
| `errors` | number | Number of error issues (pages and site). |
| `warnings` | number | Number of warning issues. |
| `infos` | number | Number of info issues. |
| `checks` | object[] | `{ check, level, title, count, pages }` for every check with at least one finding. Sorted by level (error, warning, info), then by `count` descending. `pages` is the number of distinct pages with this finding (0 for site checks). The first 10 are the "top 10 problems". |

## Issue

Used in `pages[].issues` and `site.issues`.

| Field | Type | Description |
|---|---|---|
| `check` | string | Check id, see the table below. |
| `level` | `"error"` \| `"warning"` \| `"info"` | Fixed per check. |
| `title` | string | Name of the check, in `lang`. |
| `message` | string | Detail for this occurrence, in `lang` (may be empty). |
| `params` | object | Machine readable details, see the table below. |

## Page

| Field | Type | Description |
|---|---|---|
| `url` | string | URL as found in the sitemap or the crawl. |
| `finalUrl` | string | URL after redirects. |
| `status` | number | Final HTTP status, `0` when the page could not be fetched. |
| `redirectChain` | `{ url, status }[]` | Every response, the last one is the final page. One entry means no redirect. |
| `html` | boolean | The page was analysed as HTML. |
| `fromSitemap` | boolean | The URL was listed in a sitemap. |
| `title` | string \| null | Text of `<title>`, `null` when absent. |
| `metaDescription` | string \| null | Meta description, `null` when absent. |
| `h1Count` | number | Number of `<h1>` elements. |
| `canonical` | string \| null | Canonical URL (resolved to absolute when possible). |
| `lang` | string \| null | Value of `<html lang>`. |
| `noindex` | boolean | `noindex` (or `none`) in meta robots, googlebot or `X-Robots-Tag`. |
| `structuredData` | object | `{ blocks, invalid, types: string[] }`: number of JSON-LD blocks, how many are invalid, and every `@type` found (including nested and `@graph` items), sorted. |
| `images` | object | `{ total, missingAlt, emptyAlt, missingDimensions, externalDomains: string[] }` |
| `issues` | Issue[] | Findings for this page. |

## Site

`site.facts` contains extra information that is not a finding, for example `https`, `httpRedirectsTo`, `canonicalHost`, `notFoundStatus` (status of the random non-existent URL), `favicon`, `sitemapUrlsListed` and `sitemapUrlsChecked`. Keys can be missing when a check could not run.

## Lighthouse

| Field | Type | Description |
|---|---|---|
| `error` | string \| null | For example when Lighthouse is not installed. |
| `pages` | object[] | `{ url, performance, accessibility, bestPractices, seo, lcpMs, cls, tbtMs, totalBytes, error }`. Scores are 0 to 100, `null` when not available. |

## Checks and params

| `check` | Level | Scope | `params` |
|---|---|---|---|
| `fetch-failed` | error | page | `code`, `message` |
| `http-status` | error | page | `status` |
| `redirect-chain` | warning | page | `count`, `chain: string[]` ("status url") |
| `too-large` | warning | page | none |
| `not-html` | info | page | `contentType` |
| `title-missing` | error | page | none |
| `title-length` | warning | page | `length`, `value` |
| `description-missing` | warning | page | none |
| `description-length` | warning | page | `length`, `value` |
| `h1-missing` | warning | page | none |
| `h1-multiple` | warning | page | `count`, `values: string[]` |
| `canonical-missing` | warning | page | none |
| `canonical-multiple` | warning | page | `values: string[]` |
| `canonical-relative` | warning | page | `value` |
| `canonical-other` | info | page | `target` |
| `canonical-target` | error | page | `target`, `status`, `error?` |
| `lang-missing` | warning | page | none |
| `viewport-missing` | warning | page | none |
| `noindex` | info | page | `value` |
| `og-missing` | warning | page | `missing: string[]` |
| `twitter-card-missing` | info | page | none |
| `jsonld-invalid` | error | page | `block` (1-based), `error` |
| `img-alt-missing` | warning | page | `count`, `examples: string[]` (max 20) |
| `img-alt-empty` | info | page | `count` |
| `img-dimensions-missing` | warning | page | `count`, `examples: string[]` (max 20) |
| `img-external` | info | page | `domains: { domain, count }[]` |
| `mixed-content` | error | page | `count`, `examples: string[]` (max 20) |
| `broken-link` | error | page | `target`, `status`, `error` |
| `robots-missing` | warning | site | `url`, `status` |
| `robots-no-sitemap` | warning | site | `url` |
| `sitemap-missing` | warning | site | none |
| `sitemap-invalid` | error | site | `url`, `status`, `reason` |
| `sitemap-non-200` | warning | site | `url`, `status` |
| `https-missing` | error | site | `url` |
| `https-redirect` | error | site | `from`, `to` |
| `www-inconsistent` | warning | site | `apex`, `www` |
| `soft-404` | error | site | `url`, `finalUrl`, `status` |
| `duplicate-title` | warning | site | `value`, `urls: string[]` |
| `duplicate-description` | warning | site | `value`, `urls: string[]` |
| `favicon-missing` | warning | site | none |

## Example (shortened)

```json
{
  "schemaVersion": 1,
  "tool": { "name": "site-audit-nl", "version": "0.1.0", "homepage": "https://github.com/Webpakket-io/site-audit-nl" },
  "generatedAt": "2026-11-30T09:26:35.814Z",
  "lang": "nl",
  "target": { "input": "https://webpakket.io/", "finalUrl": "https://www.webpakket.nl/", "origin": "https://www.webpakket.nl" },
  "score": 86,
  "scoreDeductions": [{ "check": "description-length", "level": "warning", "count": 3, "points": 6 }],
  "summary": {
    "pages": 85, "errors": 0, "warnings": 12, "infos": 10,
    "checks": [{ "check": "title-length", "level": "warning", "title": "Titel te kort of te lang (30 tot 60 tekens)", "count": 8, "pages": 8 }]
  },
  "pages": [
    {
      "url": "https://www.webpakket.nl/privacy",
      "status": 200,
      "issues": [
        { "check": "title-length", "level": "warning", "title": "Titel te kort of te lang (30 tot 60 tekens)", "message": "29 tekens: \"Privacyverklaring | WebPakket\"", "params": { "length": 29, "value": "Privacyverklaring | WebPakket" } }
      ]
    }
  ],
  "lighthouse": null
}
```
