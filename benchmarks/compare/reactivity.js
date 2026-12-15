#!/usr/bin/env node
/**
 * Reactivity comparison: Pulse and other signal libraries, same scenarios.
 *
 * Each scenario checks the work done (effect runs, computed evaluations,
 * values seen by effects) before it is timed, so a library that skips work
 * or glitches is reported instead of looking fast. Work counts are
 * deterministic: test/perf-budgets.test.js enforces Pulse's. Times depend on
 * the machine and are published, not enforced.
 *
 * Usage:
 *   node benchmarks/compare/reactivity.js            Markdown table
 *   node benchmarks/compare/reactivity.js --json     JSON results
 *   node benchmarks/compare/reactivity.js --write    Also update benchmarks/COMPARISON.md
 *   node benchmarks/compare/reactivity.js --rounds 5 Fewer rounds (default 15)
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { cpus, platform, arch } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function versionOf(name) {
  try {
    // Read from node_modules: some packages do not export ./package.json
    return JSON.parse(readFileSync(join(ROOT, 'node_modules', ...name.split('/'), 'package.json'), 'utf8')).version;
  } catch {
    return null;
  }
}

// =============================================================================
// Adapters: one small API over every library
// =============================================================================

/**
 * @typedef {Object} Adapter
 * @property {string} name
 * @property {string} version
 * @property {(value: any) => { get(): any, set(value: any): void }} signal
 * @property {(fn: () => any) => { get(): any }} computed
 * @property {(fn: () => void) => () => void} effect - Runs fn now and on changes; returns dispose
 * @property {((fn: () => void) => void) | null} batch - null when the library has no batching
 */

/** @returns {Promise<Adapter[]>} */
export async function loadAdapters() {
  const adapters = [];

  const pulseLib = await import('../../runtime/pulse.js');
  adapters.push({
    name: 'Pulse',
    version: JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version,
    signal: value => { const p = pulseLib.pulse(value); return { get: () => p.get(), set: v => p.set(v) }; },
    computed: fn => { const c = pulseLib.computed(fn); return { get: () => c.get() }; },
    effect: fn => pulseLib.effect(() => { fn(); }),
    batch: fn => pulseLib.batch(fn)
  });

  const optional = [
    ['@preact/signals-core', lib => ({
      name: 'Preact Signals',
      signal: value => { const s = lib.signal(value); return { get: () => s.value, set: v => { s.value = v; } }; },
      computed: fn => { const c = lib.computed(fn); return { get: () => c.value }; },
      effect: fn => lib.effect(() => { fn(); }),
      batch: fn => lib.batch(fn)
    })],
    ['alien-signals', lib => ({
      name: 'alien-signals',
      signal: value => { const s = lib.signal(value); return { get: () => s(), set: v => s(v) }; },
      computed: fn => { const c = lib.computed(fn); return { get: () => c() }; },
      effect: fn => lib.effect(() => { fn(); }),
      batch: fn => { lib.startBatch(); try { fn(); } finally { lib.endBatch(); } }
    })],
    ['@vue/reactivity', lib => ({
      name: 'Vue reactivity',
      signal: value => { const r = lib.shallowRef(value); return { get: () => r.value, set: v => { r.value = v; } }; },
      computed: fn => { const c = lib.computed(fn); return { get: () => c.value }; },
      effect: fn => { const runner = lib.effect(() => { fn(); }); return () => lib.stop(runner); },
      // No public batch API
      batch: null
    })]
  ];

  for (const [pkg, make] of optional) {
    let lib;
    try {
      lib = await import(pkg);
    } catch {
      continue; // not installed: compared libraries are dev dependencies
    }
    adapters.push({ ...make(lib), version: versionOf(pkg) });
  }
  return adapters;
}

// =============================================================================
// Scenarios
// =============================================================================

/**
 * @typedef {Object} Scenario
 * @property {string} id
 * @property {string} title
 * @property {string} expectation - The work a correct library does
 * @property {(lib: Adapter, size: number) => { run(): void, check(): string|null, dispose(): void } | null} setup
 *   null when the library cannot run the scenario
 */

/** @type {Scenario[]} */
export const SCENARIOS = [
  {
    id: 'create',
    title: 'Create and dispose (signal + computed + effect) x N',
    expectation: 'each effect runs once',
    setup(lib, n) {
      let runs = 0;
      let disposers = [];
      return {
        run() {
          for (let i = 0; i < n; i++) {
            const s = lib.signal(i);
            const c = lib.computed(() => s.get() * 2);
            disposers.push(lib.effect(() => { c.get(); runs++; }));
          }
          for (const dispose of disposers) dispose();
          disposers = [];
        },
        check: () => (runs === n ? null : `${runs} effect runs, expected ${n}`),
        dispose() { for (const dispose of disposers) dispose(); }
      };
    }
  },
  {
    id: 'fan-out',
    title: '1 signal -> N effects, 100 writes',
    expectation: 'N effect runs per write',
    setup(lib, n) {
      const source = lib.signal(0);
      let runs = 0;
      const disposers = [];
      for (let i = 0; i < n; i++) disposers.push(lib.effect(() => { source.get(); runs++; }));
      runs = 0;
      return {
        run() { for (let i = 1; i <= 100; i++) source.set(source.get() + 1); },
        check: () => (runs === n * 100 ? null : `${runs} effect runs, expected ${n * 100}`),
        dispose() { for (const dispose of disposers) dispose(); }
      };
    }
  },
  {
    id: 'deep',
    title: 'Chain of N computeds, 100 writes',
    expectation: '1 effect run per write, final value correct',
    setup(lib, n) {
      const source = lib.signal(0);
      let node = source;
      for (let i = 0; i < n; i++) {
        const prev = node;
        node = lib.computed(() => prev.get() + 1);
      }
      const last = node;
      let runs = 0;
      let seen = null;
      const dispose = lib.effect(() => { seen = last.get(); runs++; });
      runs = 0;
      return {
        run() { for (let i = 1; i <= 100; i++) source.set(source.get() + 1); },
        check() {
          if (runs !== 100) return `${runs} effect runs, expected 100`;
          return seen === source.get() + n ? null : `effect saw ${seen}, expected ${source.get() + n}`;
        },
        dispose
      };
    }
  },
  {
    id: 'diamond',
    title: 'Diamond a -> (b, c) -> d, N writes',
    expectation: 'd computed once per write, effect never sees a mixed state',
    setup(lib, n) {
      const a = lib.signal(0);
      const b = lib.computed(() => a.get() + 1);
      const c = lib.computed(() => a.get() * 2);
      let evaluations = 0;
      const d = lib.computed(() => { evaluations++; return b.get() + c.get(); });
      let runs = 0;
      let glitches = 0;
      const dispose = lib.effect(() => {
        const value = d.get();
        if (value !== (a.get() + 1) + a.get() * 2) glitches++;
        runs++;
      });
      runs = 0;
      evaluations = 0;
      return {
        run() { for (let i = 1; i <= n; i++) a.set(i); },
        check() {
          if (glitches) return `${glitches} inconsistent values seen`;
          if (evaluations !== n) return `d evaluated ${evaluations} times, expected ${n}`;
          return runs === n ? null : `${runs} effect runs, expected ${n}`;
        },
        dispose
      };
    }
  },
  {
    id: 'batch',
    title: 'Batch writes to N signals, 100 batches',
    expectation: '1 effect run per batch',
    setup(lib, n) {
      if (!lib.batch) return null;
      const signals = Array.from({ length: n }, (_, i) => lib.signal(i));
      let runs = 0;
      let sum = 0;
      const dispose = lib.effect(() => { sum = 0; for (const s of signals) sum += s.get(); runs++; });
      runs = 0;
      let round = 0;
      return {
        run() {
          for (let r = 0; r < 100; r++) {
            round++;
            lib.batch(() => { for (const s of signals) s.set(s.get() + 1); });
          }
        },
        check() {
          if (runs !== round) return `${runs} effect runs for ${round} batches`;
          const expected = (n * (n - 1)) / 2 + n * round;
          return sum === expected ? null : `effect saw sum ${sum}, expected ${expected}`;
        },
        dispose
      };
    }
  },
  {
    id: 'dynamic',
    title: 'Conditional dependencies, N toggles',
    expectation: 'writes to the inactive branch do not rerun the effect',
    setup(lib, n) {
      const cond = lib.signal(true);
      const left = lib.signal(0);
      const right = lib.signal(0);
      let runs = 0;
      const dispose = lib.effect(() => { (cond.get() ? left : right).get(); runs++; });
      runs = 0;
      return {
        run() {
          for (let i = 0; i < n; i++) {
            cond.set(!cond.get());
            // inactive branch now
            (cond.get() ? right : left).set(i);
          }
        },
        check: () => (runs === n ? null : `${runs} effect runs, expected ${n}`),
        dispose
      };
    }
  }
];

/** Scenario sizes for the published comparison */
export const SIZES = { create: 1000, 'fan-out': 1000, deep: 1000, diamond: 10000, batch: 100, dynamic: 10000 };

/**
 * Run one scenario once and check the work done.
 * @returns {string|null|undefined} null when correct, a message when not, undefined when unsupported
 */
export function verify(lib, scenario, size) {
  const instance = scenario.setup(lib, size);
  if (!instance) return undefined;
  try {
    instance.run();
    return instance.check();
  } finally {
    instance.dispose();
  }
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Time a scenario: median of `rounds` runs on fresh instances, after warmup.
 * @returns {number} milliseconds
 */
export function time(lib, scenario, size, rounds) {
  const samples = [];
  for (let i = 0; i < rounds + 3; i++) {
    const instance = scenario.setup(lib, size);
    const start = performance.now();
    instance.run();
    const elapsed = performance.now() - start;
    instance.dispose();
    if (i >= 3) samples.push(elapsed);
  }
  return median(samples);
}

/** Run the whole comparison */
export async function runComparison({ rounds = 15, sizes = SIZES } = {}) {
  const adapters = await loadAdapters();
  const results = [];
  for (const scenario of SCENARIOS) {
    const row = { id: scenario.id, title: scenario.title, size: sizes[scenario.id], results: {} };
    for (const lib of adapters) {
      const problem = verify(lib, scenario, sizes[scenario.id]);
      if (problem === undefined) {
        row.results[lib.name] = { supported: false };
      } else if (problem) {
        row.results[lib.name] = { supported: true, correct: false, problem };
      } else {
        row.results[lib.name] = { supported: true, correct: true, ms: time(lib, scenario, sizes[scenario.id], rounds) };
      }
    }
    results.push(row);
  }
  return {
    libraries: adapters.map(a => ({ name: a.name, version: a.version })),
    environment: { node: process.version, platform: `${platform()} ${arch()}`, cpu: cpus()[0]?.model?.trim() ?? 'unknown' },
    rounds,
    scenarios: results
  };
}

/** Markdown table: median ms, and the ratio to the fastest correct library */
export function toMarkdown(report) {
  const names = report.libraries.map(l => l.name);
  const lines = [
    `| Scenario (N) | ${names.join(' | ')} |`,
    `|---|${names.map(() => '---:').join('|')}|`
  ];
  for (const row of report.scenarios) {
    const times = Object.values(row.results).filter(r => r.correct).map(r => r.ms);
    const best = Math.min(...times);
    const cells = names.map(name => {
      const r = row.results[name];
      if (!r || !r.supported) return 'n/a';
      if (!r.correct) return `wrong: ${r.problem}`;
      const ratio = r.ms / best;
      return `${r.ms.toFixed(2)} ms${ratio < 1.005 ? ' (fastest)' : ` (x${ratio.toFixed(2)})`}`;
    });
    lines.push(`| ${row.title} (${row.size}) | ${cells.join(' | ')} |`);
  }
  return lines.join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const roundsIndex = args.indexOf('--rounds');
  const rounds = roundsIndex !== -1 ? Math.max(1, Number(args[roundsIndex + 1]) || 15) : 15;
  const report = await runComparison({ rounds });

  if (args.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(toMarkdown(report));
  }

  if (args.includes('--write')) {
    const { checkBudgets, measure, COMPARISON_ENTRIES, formatTable } = await import('../../scripts/size-budget.js');
    const pulseCore = await measure({ name: 'Pulse (pulse, computed, effect, batch)', code: "export { pulse, computed, effect, batch } from './runtime/pulse.js';" });
    const others = await Promise.all(COMPARISON_ENTRIES.map(measure));
    const budgets = await checkBudgets();
    const env = report.environment;
    const doc = `# Pulse benchmarks

Generated by \`npm run bench:compare -- --write\`. Re-run it on your machine:
times vary between machines, ratios much less.

Environment: Node ${env.node}, ${env.platform}, ${env.cpu}, median of ${report.rounds} rounds after 3 warmup rounds.
Libraries: ${report.libraries.map(l => `${l.name} ${l.version}`).join(', ')}.

## Reactivity

Every library runs the same scenarios through the same small adapter
(benchmarks/compare/reactivity.js). Before timing, each run is checked:
number of effect runs and computed evaluations, and values seen by effects.
A library that does less work than the scenario requires, or exposes an
inconsistent state, is reported as wrong instead of timed.

${toMarkdown(report)}

What each scenario checks:

${SCENARIOS.map(s => `- **${s.title}**: ${s.expectation}`).join('\n')}

## Bundle size

The same API (signal, computed, effect, batch), bundled with esbuild,
minified, tree shaken:

${formatTable([pulseCore, ...others], { withBudget: false })}

What a Pulse application ships, with the gzip budgets enforced in CI
(benchmarks/size-budget.json, \`npm run size\`):

${formatTable(budgets)}

## What CI enforces

- Bundle sizes: \`npm run size\` fails when an entry exceeds its gzip budget.
- Work: test/perf-budgets.test.js fails when Pulse runs an effect or a
  computed more often than these scenarios allow (glitch-free diamonds, one
  run per batch, no rerun for inactive dependencies).
- Time: the benchmarks workflow compares each run with the previous
  baseline and flags slowdowns over 10%. Absolute times are not enforced.
`;
    writeFileSync(join(ROOT, 'benchmarks', 'COMPARISON.md'), doc);
    console.error('Wrote benchmarks/COMPARISON.md');
  }
}
