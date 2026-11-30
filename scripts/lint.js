#!/usr/bin/env node
/**
 * Dependency-free lint:
 *  1. every .js file passes `node --check` (syntax),
 *  2. no en dash or em dash anywhere in code, docs or fixtures (house style),
 *  3. no trailing whitespace and a final newline in text files.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SKIP = new Set(['node_modules', '.git', 'coverage']);
const TEXT = new Set(['.js', '.json', '.md', '.yml', '.yaml', '.html', '.xml', '.txt']);
const DASHES = /[\u2013\u2014]/;

/** @param {string} dir @returns {string[]} */
function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const problems = [];
const files = walk(ROOT).filter((f) => TEXT.has(extname(f)) || f.endsWith('LICENSE'));
for (const file of files) {
  const rel = relative(ROOT, file);
  const text = readFileSync(file, 'utf8');
  text.split('\n').forEach((line, i) => {
    if (DASHES.test(line)) problems.push(`${rel}:${i + 1}: en dash or em dash`);
    if (/[ \t]+$/.test(line)) problems.push(`${rel}:${i + 1}: trailing whitespace`);
  });
  if (text.length && !text.endsWith('\n')) problems.push(`${rel}: missing final newline`);
  if (extname(file) === '.js') {
    try {
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    } catch (err) {
      problems.push(`${rel}: ${String(/** @type {any} */ (err).stderr).trim()}`);
    }
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} problem(s)`);
  process.exit(1);
}
console.log(`lint ok (${files.length} files)`);
