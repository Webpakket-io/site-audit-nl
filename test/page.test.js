import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzePage } from '../src/checks/page.js';

const URL_ = 'https://voorbeeld.nl/pagina/';

/** @param {string} html @param {object} [extra] */
const run = (html, extra = {}) => analyzePage({ url: URL_, finalUrl: URL_, status: 200, contentType: 'text/html', html, ...extra });
/** @param {ReturnType<typeof run>} page */
const ids = (page) => page.issues.map((i) => i.check);

const GOOD = `<!doctype html><html lang="nl"><head>
<meta name="viewport" content="width=device-width">
<title>Een prima titel van ruim dertig tekens lang</title>
<meta name="description" content="Een meta description die lang genoeg is om binnen de grenzen van zeventig en honderdzestig tekens te vallen.">
<link rel="canonical" href="${URL_}">
<meta property="og:title" content="x"><meta property="og:description" content="x"><meta property="og:image" content="x">
<meta name="twitter:card" content="summary">
</head><body><h1>Kop</h1></body></html>`;

test('a clean page has no issues', () => {
  assert.deepEqual(ids(run(GOOD)), []);
});

test('missing title, description, h1, canonical, lang, viewport, og and twitter', () => {
  const page = run('<html><head></head><body><p>leeg</p></body></html>');
  for (const id of ['title-missing', 'description-missing', 'h1-missing', 'canonical-missing', 'lang-missing', 'viewport-missing', 'og-missing', 'twitter-card-missing']) {
    assert.ok(ids(page).includes(id), id);
  }
  assert.equal(page.issues.find((i) => i.check === 'title-missing')?.level, 'error');
});

test('title and description length limits', () => {
  const page = run(GOOD.replace(/<title>.*<\/title>/, '<title>Kort</title>').replace(/content="Een meta[^"]*"/, 'content="Te kort"'));
  const title = page.issues.find((i) => i.check === 'title-length');
  assert.equal(title?.params.length, 4);
  assert.equal(page.issues.find((i) => i.check === 'description-length')?.params.length, 7);
  const accents = run(GOOD.replace(/<title>.*<\/title>/, `<title>${'é'.repeat(60)}</title>`));
  assert.ok(!ids(accents).includes('title-length'), '60 accented characters is fine');
});

test('multiple h1, relative canonical and canonical to another page', () => {
  const page = run(GOOD.replace('<h1>Kop</h1>', '<h1>A</h1><h1>B</h1>').replace(`href="${URL_}"`, 'href="/andere/"'));
  assert.ok(ids(page).includes('h1-multiple'));
  assert.ok(ids(page).includes('canonical-relative'));
  assert.equal(page.issues.find((i) => i.check === 'canonical-other')?.params.target, 'https://voorbeeld.nl/andere/');
});

test('noindex via meta and X-Robots-Tag is info', () => {
  const meta = run(GOOD.replace('</head>', '<meta name="robots" content="noindex,follow"></head>'));
  assert.equal(meta.noindex, true);
  assert.equal(meta.issues.find((i) => i.check === 'noindex')?.level, 'info');
  const header = run(GOOD, { headers: { 'x-robots-tag': 'noindex' } });
  assert.equal(header.noindex, true);
});

test('JSON-LD: invalid block is an error, types are collected (also from @graph)', () => {
  const page = run(
    GOOD.replace(
      '</head>',
      `<script type="application/ld+json">{"@type":"Organization",}</script>
<script type="application/ld+json">{"@graph":[{"@type":"WebSite"},{"@type":["LocalBusiness","Bakery"],"address":{"@type":"PostalAddress"}}]}</script></head>`,
    ),
  );
  const bad = page.issues.filter((i) => i.check === 'jsonld-invalid');
  assert.equal(bad.length, 1);
  assert.equal(bad[0].level, 'error');
  assert.equal(bad[0].params.block, 1);
  assert.deepEqual(page.structuredData.types, ['Bakery', 'LocalBusiness', 'PostalAddress', 'WebSite']);
});

test('images: missing alt, empty alt counted apart, dimensions, external domains', () => {
  const page = run(
    GOOD.replace(
      '<h1>Kop</h1>',
      `<h1>Kop</h1>
<img src="/a.jpg">
<img src="/b.jpg" alt="" width="1" height="1">
<img src="/c.jpg" alt="Foto" width="1">
<img src="https://cdn.voorbeeld.net/d.jpg" alt="CDN" width="1" height="1">
<img src="https://www.voorbeeld.nl/e.jpg" alt="Zelfde site" width="1" height="1">
<img src="/f.jpg" alt="Fill" data-nimg="fill" style="position:absolute;height:100%;width:100%">`,
    ),
  );
  assert.equal(page.images.total, 6);
  assert.equal(page.images.missingAlt, 1);
  assert.equal(page.images.emptyAlt, 1);
  assert.equal(page.images.missingDimensions, 2);
  assert.deepEqual(page.images.externalDomains, ['cdn.voorbeeld.net']);
  assert.equal(page.issues.find((i) => i.check === 'img-alt-missing')?.params.examples[0], 'https://voorbeeld.nl/a.jpg');
  assert.equal(page.issues.find((i) => i.check === 'img-alt-empty')?.level, 'info');
  assert.equal(page.issues.find((i) => i.check === 'img-external')?.level, 'info');
});

test('mixed content on https pages only, links are not mixed content', () => {
  const html = GOOD.replace(
    '<h1>Kop</h1>',
    '<h1>Kop</h1><img src="http://x.nl/a.jpg" alt="a" width="1" height="1"><script src="http://x.nl/s.js"></script><a href="http://x.nl/">link</a>',
  );
  const page = run(html);
  const mixed = page.issues.find((i) => i.check === 'mixed-content');
  assert.equal(mixed?.params.count, 2);
  const plain = analyzePage({ url: 'http://voorbeeld.nl/', finalUrl: 'http://voorbeeld.nl/', status: 200, contentType: 'text/html', html });
  assert.ok(!plain.issues.some((i) => i.check === 'mixed-content'));
});

test('HTTP errors and redirect chains', () => {
  const err = analyzePage({ url: URL_, finalUrl: URL_, status: 500, html: '' });
  assert.deepEqual(ids(err), ['http-status']);
  const chain = analyzePage({
    url: 'https://voorbeeld.nl/a',
    finalUrl: URL_,
    status: 200,
    contentType: 'text/html',
    html: GOOD,
    chain: [
      { url: 'https://voorbeeld.nl/a', status: 301 },
      { url: 'https://voorbeeld.nl/b', status: 301 },
      { url: URL_, status: 200 },
    ],
  });
  assert.equal(chain.issues.find((i) => i.check === 'redirect-chain')?.params.count, 2);
  const single = analyzePage({ url: 'https://voorbeeld.nl/a', finalUrl: URL_, status: 200, contentType: 'text/html', html: GOOD, chain: [{ url: 'https://voorbeeld.nl/a', status: 301 }, { url: URL_, status: 200 }] });
  assert.ok(!ids(single).includes('redirect-chain'), 'one redirect is fine');
});
