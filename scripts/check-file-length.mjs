#!/usr/bin/env node
/**
 * Fails when any source file is longer than MAX_LINES, so large files get split
 * into focused modules. Applies to TS/TSX/JS, Kotlin and Swift sources.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

const MAX_LINES = 400;
const ROOTS = ['src', 'modules', 'scripts', 'app.config.ts'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.kt', '.swift']);
const SKIP_DIRS = new Set(['node_modules', 'build', '.gradle', 'Pods']);

function* walk(path) {
  const stat = statSync(path, { throwIfNoEntry: false });
  if (!stat) return;
  if (stat.isFile()) {
    yield path;
    return;
  }
  for (const entry of readdirSync(path)) {
    if (!SKIP_DIRS.has(entry)) yield* walk(join(path, entry));
  }
}

const offenders = [];
let checked = 0;
for (const root of ROOTS) {
  for (const file of walk(root)) {
    if (!EXTENSIONS.has(extname(file))) continue;
    checked++;
    const lines = readFileSync(file, 'utf8').split('\n').length;
    if (lines > MAX_LINES) offenders.push(`${relative('.', file)}: ${lines} lines`);
  }
}

if (offenders.length > 0) {
  console.error(`Files over ${MAX_LINES} lines (split them):\n  ${offenders.join('\n  ')}`);
  process.exit(1);
}
console.log(`File length OK: ${checked} files, all <= ${MAX_LINES} lines.`);
