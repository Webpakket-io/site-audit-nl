# Changelog

All notable changes to this project are documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [0.1.0] (2026-11-30)

First public release.

### Added

- Page discovery through robots.txt, sitemaps (including sitemap indexes and `.xml.gz`), the fallback locations `/sitemap.xml`, `/sitemap_index.xml` and `/wp-sitemap.xml`, and a same-host crawl when no sitemap exists.
- Respect for `Disallow` rules in robots.txt, with `--ignore-robots` to turn it off.
- Per page checks: HTTP status, redirect chains, title, meta description, H1, canonical, `html lang`, viewport, noindex, Open Graph, Twitter card, JSON-LD, image alt and dimensions, external images and mixed content.
- Optional internal link check with `--check-links`.
- Site checks: robots.txt, sitemap validity and status 200, http to https, www consistency, soft 404, duplicate titles and descriptions, favicon.
- Optional Lighthouse run (mobile) with `--lighthouse`, using optional `lighthouse` and `chrome-launcher` packages.
- Score from 0 to 100 with a maximum deduction per check.
- Terminal summary and reports in HTML (self-contained, light and dark), JSON (documented schema) and Markdown, in Dutch and English.
- `--fail-on error|warning` for CI.
- Polite crawling: concurrency limit, delay per host, timeouts, 5 MB response limit, and protection against private and local IP addresses (`--allow-private`).

[0.1.0]: https://github.com/Webpakket-io/site-audit-nl/releases/tag/v0.1.0
