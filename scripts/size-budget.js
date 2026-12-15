#!/usr/bin/env node
/**
 * Bundle size budgets.
 *
 * Bundles what an application imports from Pulse (esbuild, minified, tree
 * shaken, browser ESM), measures it raw, gzip and brotli, and checks the
 * gzip size against benchmarks/size-budget.json.
 *
 * Usage:
 *   node scripts/size-budget.js            Check the budgets (exit 1 when over)
 *   node scripts/size-budget.js --json     Print the measures as JSON
 *   node scripts/size-budget.js --compare  Also measure other signal libraries
 */

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BUDGET_FILE = join(ROOT, 'benchmarks', 'size-budget.json');

/**
 * Same minimal API (signal, computed, effect, batch) in other libraries,
 * for the size comparison.
 */
export const COMPARISON_ENTRIES = [
  { name: '@preact/signals-core', code: "export { signal, computed, effect, batch } from '@preact/signals-core';" },
  { name: '@vue/reactivity', code: "export { shallowRef, computed, effect, stop } from '@vue/reactivity';" },
  { name: 'alien-signals', code: "export { signal, computed, effect, startBatch, endBatch } from 'alien-signals';" }
];

/** Read the budgets: [{ name, code, gzip }] */
export function readBudgets() {
  return JSON.parse(readFileSync(BUDGET_FILE, 'utf8')).entries;
}

/**
 * Bundle and measure an entry.
 * @param {{ name: string, code: string }} entry - ES module source importing the code to measure
 * @returns {Promise<{ name: string, minified: number, gzip: number, brotli: number }>}
 */
export async function measure(entry) {
  const { build } = await import('esbuild');
  const result = await build({
    stdin: { contents: entry.code, resolveDir: ROOT, loader: 'js', sourcefile: `${entry.name}.js` },
    bundle: true,
    minify: true,
    treeShaking: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    write: false,
    logLevel: 'silent',
    define: { 'process.env.NODE_ENV': '"production"' }
  });
  const bytes = Buffer.from(result.outputFiles[0].contents);
  return {
    name: entry.name,
    minified: bytes.length,
    gzip: gzipSync(bytes, { level: 9 }).length,
    brotli: brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length
  };
}

/**
 * Measure every budgeted entry and compare with its gzip budget.
 * @returns {Promise<Array<{ name: string, minified: number, gzip: number, brotli: number, budget: number, over: boolean }>>}
 */
export async function checkBudgets(entries = readBudgets()) {
  const results = [];
  for (const entry of entries) {
    const size = await measure(entry);
    results.push({ ...size, budget: entry.gzip, over: size.gzip > entry.gzip });
  }
  return results;
}

const kb = bytes => `${(bytes / 1024).toFixed(2)} KB`;

/** Markdown table of measures */
export function formatTable(results, { withBudget = true } = {}) {
  const head = withBudget
    ? '| Entry | Minified | Gzip | Brotli | Gzip budget |\n|---|---:|---:|---:|---:|'
    : '| Library | Minified | Gzip | Brotli |\n|---|---:|---:|---:|';
  const rows = results.map(r => withBudget
    ? `| ${r.name} | ${kb(r.minified)} | ${kb(r.gzip)} | ${kb(r.brotli)} | ${kb(r.budget)}${r.over ? ' **over**' : ''} |`
    : `| ${r.name} | ${kb(r.minified)} | ${kb(r.gzip)} | ${kb(r.brotli)} |`);
  return [head, ...rows].join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const results = await checkBudgets();
  const others = args.includes('--compare') ? await Promise.all(COMPARISON_ENTRIES.map(measure)) : [];
  if (args.includes('--json')) {
    console.log(JSON.stringify({ budgets: results, comparison: others }, null, 2));
  } else {
    console.log(formatTable(results));
    if (others.length) console.log(`\n${formatTable(others, { withBudget: false })}`);
  }
  const over = results.filter(r => r.over);
  if (over.length) {
    console.error(`\nOver budget: ${over.map(r => `${r.name} (${kb(r.gzip)} > ${kb(r.budget)})`).join(', ')}`);
    process.exit(1);
  }
}
