/**
 * Performance budgets enforced in CI. Both are deterministic:
 * - work: effect runs and computed evaluations of the comparison scenarios
 *   (benchmarks/compare/reactivity.js), for Pulse and, as a check of the
 *   harness itself, for every compared library that is installed;
 * - size: gzip size of what applications import (benchmarks/size-budget.json).
 * Times are machine dependent: the benchmarks workflow tracks them.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert';
import { loadAdapters, SCENARIOS, verify } from '../benchmarks/compare/reactivity.js';

const SMALL = { create: 50, 'fan-out': 50, deep: 50, diamond: 200, batch: 20, dynamic: 200 };

describe('work budgets', async () => {
  const adapters = await loadAdapters();

  for (const scenario of SCENARIOS) {
    test(`Pulse: ${scenario.title} (${scenario.expectation})`, () => {
      const pulse = adapters.find(a => a.name === 'Pulse');
      assert.strictEqual(verify(pulse, scenario, SMALL[scenario.id]), null);
    });
  }

  test('the scenarios accept every compared library that is correct', () => {
    const problems = [];
    for (const lib of adapters.filter(a => a.name !== 'Pulse')) {
      for (const scenario of SCENARIOS) {
        const problem = verify(lib, scenario, SMALL[scenario.id]);
        if (problem) problems.push(`${lib.name} / ${scenario.id}: ${problem}`);
      }
    }
    assert.deepStrictEqual(problems, []);
  });

  test('a library doing redundant work is reported', () => {
    const pulse = adapters.find(a => a.name === 'Pulse');
    // Same adapter without batching: one run per write instead of per batch
    const unbatched = { ...pulse, batch: fn => fn() };
    const batch = SCENARIOS.find(s => s.id === 'batch');
    assert.match(verify(unbatched, batch, 5), /effect runs for/);
  });
});

describe('size budgets', () => {
  test('every entry is within its gzip budget', { timeout: 60000 }, async (t) => {
    let checkBudgets;
    try {
      await import('esbuild');
      ({ checkBudgets } = await import('../scripts/size-budget.js'));
    } catch {
      t.skip('esbuild is not installed');
      return;
    }
    const results = await checkBudgets();
    const over = results.filter(r => r.over).map(r => `${r.name}: ${r.gzip} > ${r.budget} bytes`);
    assert.deepStrictEqual(over, []);
    // Tree shaking: importing a few functions from the runtime entry costs
    // far less than the whole runtime
    const hello = results.find(r => r.name.startsWith('hello world'));
    const full = results.find(r => r.name === 'full runtime');
    assert.ok(hello.gzip < full.gzip / 4, `${hello.gzip} vs ${full.gzip}`);
  });
});
