#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { writeFileSync } from 'node:fs';
import { extname } from 'node:path';
import { runAudit, countAtLevel, VERSION } from '../src/audit.js';
import { getStrings } from '../src/i18n/index.js';
import { renderTerminal } from '../src/report/terminal.js';
import { renderHtml } from '../src/report/html.js';
import { renderJson } from '../src/report/json.js';
import { renderMarkdown } from '../src/report/markdown.js';

const RENDERERS = { html: renderHtml, json: renderJson, md: renderMarkdown };

/**
 * @param {string} message
 */
function fail(message) {
  process.stderr.write(`site-audit-nl: ${message}\n`);
  process.exit(2);
}

/**
 * @param {string | undefined} value
 * @param {string} name
 * @param {number} fallback
 * @param {number} min
 * @param {number} max
 */
function intOption(value, name, fallback, min, max) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) fail(`--${name} must be a whole number from ${min} to ${max}`);
  return n;
}

async function main() {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        format: { type: 'string' },
        out: { type: 'string', short: 'o' },
        lang: { type: 'string', default: 'nl' },
        'max-pages': { type: 'string' },
        concurrency: { type: 'string' },
        delay: { type: 'string' },
        timeout: { type: 'string' },
        'check-links': { type: 'boolean', default: false },
        'ignore-robots': { type: 'boolean', default: false },
        'allow-private': { type: 'boolean', default: false },
        lighthouse: { type: 'boolean', default: false },
        'lighthouse-pages': { type: 'string' },
        'fail-on': { type: 'string' },
        quiet: { type: 'boolean', short: 'q', default: false },
        help: { type: 'boolean', short: 'h', default: false },
        version: { type: 'boolean', short: 'v', default: false },
      },
    });
  } catch (err) {
    fail(`${/** @type {Error} */ (err).message}\nRun "site-audit-nl --help" for usage.`);
    return;
  }
  const { values, positionals } = parsed;
  if (values.lang !== 'nl' && values.lang !== 'en') fail('--lang must be nl or en');
  const lang = /** @type {'nl' | 'en'} */ (values.lang);
  const t = getStrings(lang);

  if (values.version) {
    process.stdout.write(`${VERSION}\n`);
    return;
  }
  if (values.help || positionals.length === 0) {
    process.stdout.write(t.help);
    if (!values.help) process.exitCode = 2;
    return;
  }
  if (positionals.length > 1) fail('give exactly one URL');

  let format = values.format;
  if (!format && values.out) {
    const ext = extname(values.out).toLowerCase();
    format = ext === '.json' ? 'json' : ext === '.md' || ext === '.markdown' ? 'md' : 'html';
  }
  if (format && !(format in RENDERERS)) fail('--format must be html, json or md');
  if (values['fail-on'] && values['fail-on'] !== 'error' && values['fail-on'] !== 'warning') fail('--fail-on must be error or warning');

  const reportToStdout = Boolean(format && !values.out);
  const summaryStream = reportToStdout ? process.stderr : process.stdout;
  const interactive = process.stderr.isTTY && !values.quiet;
  /** @param {string} msg */
  const log = (msg) => {
    if (values.quiet) return;
    if (interactive) process.stderr.write('\r\x1b[2K');
    process.stderr.write(`${msg}\n`);
  };
  /** @param {string} msg */
  const progress = (msg) => {
    if (values.quiet) return;
    if (interactive) process.stderr.write(`\r\x1b[2K${msg}`);
  };

  let result;
  try {
    result = await runAudit(positionals[0], {
      lang,
      maxPages: intOption(values['max-pages'], 'max-pages', 200, 1, 100000),
      concurrency: intOption(values.concurrency, 'concurrency', 4, 1, 32),
      delayMs: intOption(values.delay, 'delay', 100, 0, 60000),
      timeoutMs: intOption(values.timeout, 'timeout', 15, 1, 600) * 1000,
      checkLinks: values['check-links'],
      ignoreRobots: values['ignore-robots'],
      allowPrivate: values['allow-private'],
      lighthouse: values.lighthouse,
      lighthousePages: intOption(values['lighthouse-pages'], 'lighthouse-pages', 5, 0, 50),
      log,
      progress,
    });
  } catch (err) {
    if (interactive) process.stderr.write('\r\x1b[2K');
    fail(/** @type {Error} */ (err).message);
    return;
  }
  if (interactive) process.stderr.write('\r\x1b[2K');

  const useColor = Boolean(summaryStream.isTTY) && !process.env.NO_COLOR;
  summaryStream.write(renderTerminal(result, { color: useColor }));

  if (format) {
    const output = RENDERERS[/** @type {'html'} */ (format)](result);
    if (values.out) {
      writeFileSync(values.out, output);
      summaryStream.write(`\n${t.ui.reportWritten(values.out)}\n`);
    } else {
      process.stdout.write(output);
    }
  }

  const failOn = /** @type {'error' | 'warning' | undefined} */ (values['fail-on']);
  if (failOn) {
    const n = countAtLevel(result, failOn);
    if (n > 0) {
      process.stderr.write(`${t.ui.failOn(failOn, n)}\n`);
      process.exitCode = 1;
    }
  }
}

main();
