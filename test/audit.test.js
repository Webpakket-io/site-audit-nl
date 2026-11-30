import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runAudit } from '../src/audit.js';
import { computeScore } from '../src/score.js';
import { CHECKS } from '../src/checks/registry.js';
import nl from '../src/i18n/nl.js';
import en from '../src/i18n/en.js';
import { startFixtureServer, TEST_OPTIONS } from './helpers/server.js';

/** @param {any} result @param {string} check */
const pagesWith = (result, check) => result.pages.filter((/** @type {any} */ p) => p.issues.some((/** @type {any} */ i) => i.check === check)).map((/** @type {any} */ p) => p.url);
/** @param {any} result @param {string} check */
const siteIssue = (result, check) => result.site.issues.filter((/** @type {any} */ i) => i.check === check);

test('good site: sitemap discovery, no errors, high score, link check finds the 404', async () => {
  const srv = await startFixtureServer('good');
  try {
    const result = await runAudit(srv.base, { ...TEST_OPTIONS, checkLinks: true });
    assert.equal(result.discovery.source, 'sitemap');
    assert.equal(result.summary.pages, 3);
    assert.deepEqual(siteIssue(result, 'soft-404'), []);
    assert.equal(result.site.facts.notFoundStatus, 404);
    assert.ok(result.site.facts.favicon);
    assert.deepEqual(siteIssue(result, 'sitemap-non-200'), []);
    // http only test server, so https is reported; everything else is clean
    const errors = [...result.pages.flatMap((/** @type {any} */ p) => p.issues), ...result.site.issues].filter((i) => i.level === 'error').map((i) => i.check);
    assert.deepEqual([...new Set(errors)].sort(), ['broken-link', 'https-missing']);
    assert.deepEqual(pagesWith(result, 'broken-link'), [`${srv.base}/`]);
    const home = result.pages.find((/** @type {any} */ p) => p.url === `${srv.base}/`);
    assert.deepEqual(home.structuredData.types, ['Organization']);
    assert.equal(home.issues.filter((/** @type {any} */ i) => i.level === 'warning').length, 0);
    assert.ok(result.score >= 80, `score ${result.score}`);
  } finally {
    await srv.close();
  }
});

test('bad site: crawl, soft 404, duplicates, redirect chain, missing titles, JSON-LD, alt', async () => {
  const srv = await startFixtureServer('bad');
  try {
    const result = await runAudit(srv.base, { ...TEST_OPTIONS, lang: 'en' });
    assert.equal(result.lang, 'en');
    assert.equal(result.discovery.source, 'crawl');
    assert.equal(siteIssue(result, 'soft-404').length, 1);
    assert.equal(siteIssue(result, 'robots-missing').length, 1);
    assert.equal(siteIssue(result, 'sitemap-missing').length, 1);
    assert.deepEqual(siteIssue(result, 'sitemap-invalid'), [], 'HTML at /sitemap.xml is not a broken sitemap');

    const dupTitle = siteIssue(result, 'duplicate-title');
    assert.equal(dupTitle.length, 1);
    assert.deepEqual(dupTitle[0].params.urls.sort(), [`${srv.base}/dup-a/`, `${srv.base}/dup-b/`]);
    assert.equal(siteIssue(result, 'duplicate-description').length, 1);
    assert.equal(dupTitle[0].message, `"Dubbele titel die op twee pagina's voorkomt" on 2 pages`);

    assert.deepEqual(pagesWith(result, 'redirect-chain'), [`${srv.base}/redirect-a`]);
    assert.ok(pagesWith(result, 'title-length').includes(`${srv.base}/`), 'title "Home" is too short');
    assert.ok(pagesWith(result, 'h1-multiple').includes(`${srv.base}/dup-a/`));
    assert.ok(pagesWith(result, 'h1-missing').includes(`${srv.base}/dup-b/`));
    assert.deepEqual(pagesWith(result, 'jsonld-invalid'), [`${srv.base}/jsonld/`]);
    assert.deepEqual(pagesWith(result, 'img-alt-missing'), [`${srv.base}/noalt/`]);
    assert.deepEqual(pagesWith(result, 'noindex'), [`${srv.base}/noindex/`]);
    const jsonld = result.pages.find((/** @type {any} */ p) => p.url === `${srv.base}/jsonld/`);
    assert.deepEqual(jsonld.structuredData.types, ['Bakery', 'LocalBusiness']);

    const sorted = result.summary.checks.map((/** @type {any} */ c) => c.level);
    assert.deepEqual(sorted, [...sorted].sort((a, b) => ['error', 'warning', 'info'].indexOf(a) - ['error', 'warning', 'info'].indexOf(b)));
    assert.ok(result.score < 70, `score ${result.score}`);
  } finally {
    await srv.close();
  }
});

test('private addresses are refused without --allow-private', async () => {
  const srv = await startFixtureServer('good');
  try {
    await assert.rejects(runAudit(srv.base, { delayMs: 0 }), /private or local/);
  } finally {
    await srv.close();
  }
});

test('score: per check maximum so one recurring problem cannot decide the score', () => {
  const many = Array.from({ length: 200 }, () => ({ check: 'description-missing', level: /** @type {const} */ ('warning'), params: {} }));
  assert.equal(computeScore(many).score, 94);
  const errors = Array.from({ length: 50 }, () => ({ check: 'jsonld-invalid', level: /** @type {const} */ ('error'), params: {} }));
  assert.equal(computeScore([...many, ...errors]).score, 79);
  assert.equal(computeScore([{ check: 'noindex', level: 'info', params: {} }]).score, 100);
});

test('every check has a title and detail in Dutch and English', () => {
  for (const id of Object.keys(CHECKS)) {
    for (const t of [nl, en]) {
      const def = /** @type {any} */ (t.checks)[id];
      assert.ok(def?.title, `${t.code}: ${id}`);
      assert.equal(typeof def.detail, 'function', `${t.code}: ${id}`);
    }
  }
  assert.deepEqual(Object.keys(nl.checks).sort(), Object.keys(CHECKS).sort());
  assert.deepEqual(Object.keys(en.checks).sort(), Object.keys(CHECKS).sort());
  assert.deepEqual(Object.keys(nl.ui).sort(), Object.keys(en.ui).sort());
});
