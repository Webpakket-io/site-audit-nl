import { test } from 'node:test';
import assert from 'node:assert/strict';
import { discover, isAllowed, parseRobots, parseSitemapXml, rulesFor } from '../src/discover.js';
import { Fetcher } from '../src/fetch.js';
import { startFixtureServer } from './helpers/server.js';

const fetcher = () => new Fetcher({ allowPrivate: true, hostDelayMs: 0 });

test('parseRobots reads groups and sitemaps; isAllowed uses longest match', () => {
  const robots = parseRobots(`# comment
User-agent: Googlebot
Disallow: /

User-agent: *
Disallow: /wp-admin/
Allow: /wp-admin/admin-ajax.php
Disallow: /*?s=
Disallow: /*.pdf$
Sitemap: https://example.nl/sitemap.xml
`);
  assert.deepEqual(robots.sitemaps, ['https://example.nl/sitemap.xml']);
  const rules = rulesFor(robots);
  assert.equal(isAllowed(rules, '/'), true);
  assert.equal(isAllowed(rules, '/wp-admin/options.php'), false);
  assert.equal(isAllowed(rules, '/wp-admin/admin-ajax.php'), true);
  assert.equal(isAllowed(rules, '/zoek?s=brood'), false);
  assert.equal(isAllowed(rules, '/folder.pdf'), false);
  assert.equal(isAllowed(rules, '/folder.pdf?x=1'), true);
});

test('parseSitemapXml handles urlset, index, entities and invalid input', () => {
  const set = parseSitemapXml('<?xml version="1.0"?><urlset><url><loc>https://a.nl/?a=1&amp;b=2</loc></url></urlset>');
  assert.equal(set.valid, true);
  assert.deepEqual(set.locs, ['https://a.nl/?a=1&b=2']);
  const index = parseSitemapXml('<sitemapindex><sitemap><loc>https://a.nl/s1.xml</loc></sitemap></sitemapindex>');
  assert.equal(index.type, 'sitemapindex');
  assert.equal(parseSitemapXml('<html><body>nope</body></html>').valid, false);
  assert.equal(parseSitemapXml('<urlset><url><loc>/relative</loc></url></urlset>').valid, false);
  assert.equal(parseSitemapXml('<urlset><url><loc>https://a.nl/</loc></url>').valid, false);
});

test('sitemap index with a gzipped child sitemap, robots Disallow respected', async () => {
  const srv = await startFixtureServer('good');
  try {
    const d = await discover(`${srv.base}/`, { maxPages: 50 }, fetcher());
    assert.equal(d.source, 'sitemap');
    assert.equal(d.robots.present, true);
    const gz = d.sitemaps.find((s) => s.url.endsWith('.xml.gz'));
    assert.ok(gz, 'gz sitemap was loaded');
    assert.equal(gz.valid, true);
    assert.equal(gz.gzip, true);
    assert.equal(gz.urlCount, 3);
    assert.equal(d.sitemaps.find((s) => s.type === 'sitemapindex')?.valid, true);
    assert.deepEqual(d.pages.sort(), [`${srv.base}/`, `${srv.base}/about/`, `${srv.base}/blog/first-post/`].sort());
    assert.equal(d.skippedByRobots, 1);
  } finally {
    await srv.close();
  }
});

test('--ignore-robots includes disallowed pages and maxPages caps the list', async () => {
  const srv = await startFixtureServer('good');
  try {
    const all = await discover(`${srv.base}/`, { maxPages: 50, ignoreRobots: true }, fetcher());
    assert.ok(all.pages.includes(`${srv.base}/private/secret/`));
    const capped = await discover(`${srv.base}/`, { maxPages: 2 }, fetcher());
    assert.equal(capped.pages.length, 2);
    assert.equal(capped.pages[0], `${srv.base}/`);
  } finally {
    await srv.close();
  }
});

test('no sitemap: crawls internal links from the homepage', async () => {
  const srv = await startFixtureServer('bad');
  try {
    const d = await discover(`${srv.base}/`, { maxPages: 50 }, fetcher());
    assert.equal(d.source, 'crawl');
    assert.equal(d.robots.present, false, 'HTML soft-404 for robots.txt does not count');
    for (const path of ['/', '/dup-a/', '/dup-b/', '/redirect-a', '/noalt/', '/jsonld/', '/noindex/']) {
      assert.ok(d.pages.includes(`${srv.base}${path}`), `crawled ${path}`);
    }
    assert.ok(!d.pages.some((p) => p.endsWith('.pdf')), 'skips files');
    assert.ok(!d.pages.some((p) => p.includes('elders.example')), 'stays on the host');
  } finally {
    await srv.close();
  }
});
