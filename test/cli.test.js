import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startFixtureServer } from './helpers/server.js';

const BIN = fileURLToPath(new URL('../bin/site-audit-nl.js', import.meta.url));

/** @param {string[]} args */
function cli(args) {
  return new Promise((resolve) => {
    execFile(process.execPath, [BIN, ...args], { env: { ...process.env, NO_COLOR: '1' } }, (error, stdout, stderr) => {
      resolve({ code: error ? error.code : 0, stdout, stderr });
    });
  });
}

test('--version and --help', async () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal((/** @type {any} */ (await cli(['--version']))).stdout.trim(), pkg.version);
  const help = /** @type {any} */ (await cli(['--help', '--lang', 'en']));
  assert.match(help.stdout, /--fail-on <error\|warning>/);
});

test('bad options exit with code 2', async () => {
  assert.equal((/** @type {any} */ (await cli(['https://x.nl', '--format', 'pdf']))).code, 2);
  assert.equal((/** @type {any} */ (await cli(['https://x.nl', '--lang', 'de']))).code, 2);
});

test('json to stdout, report files, and --fail-on', async () => {
  const srv = await startFixtureServer('bad');
  const dir = mkdtempSync(join(tmpdir(), 'site-audit-nl-'));
  const base = [srv.base, '--allow-private', '--delay', '0', '--quiet'];
  try {
    const json = /** @type {any} */ (await cli([...base, '--format', 'json']));
    assert.equal(json.code, 0);
    const data = JSON.parse(json.stdout);
    assert.equal(data.tool.name, 'site-audit-nl');
    assert.match(json.stderr, /Score: \d+\/100/, 'summary goes to stderr when the report is on stdout');

    const htmlFile = join(dir, 'rapport.html');
    const html = /** @type {any} */ (await cli([...base, '--out', htmlFile, '--fail-on', 'error']));
    assert.equal(html.code, 1, 'errors exist, so --fail-on error exits 1');
    assert.match(readFileSync(htmlFile, 'utf8'), /^<!doctype html>/);
    assert.match(html.stdout, /Top 10 problemen/);

    const mdFile = join(dir, 'rapport.md');
    const md = /** @type {any} */ (await cli([...base, '--out', mdFile, '--lang', 'en']));
    assert.equal(md.code, 0);
    assert.match(readFileSync(mdFile, 'utf8'), /^# SEO audit:/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    await srv.close();
  }
});

test('private addresses are refused by the CLI', async () => {
  const srv = await startFixtureServer('good');
  try {
    const r = /** @type {any} */ (await cli([srv.base, '--quiet']));
    assert.equal(r.code, 2);
    assert.match(r.stderr, /private or local/);
  } finally {
    await srv.close();
  }
});
