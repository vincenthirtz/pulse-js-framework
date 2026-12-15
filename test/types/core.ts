/**
 * Type tests: reactivity, DOM, context and store declarations.
 * Compile-time only (npm run typecheck); never executed.
 */
import { pulse, effect, batch, watch, onEffectError } from 'pulse-js-framework/runtime/pulse';
import type { EffectError } from 'pulse-js-framework/runtime/pulse';
import contextApi, { createContext } from 'pulse-js-framework/runtime/context';
import { match, el } from 'pulse-js-framework/runtime/dom';
import type { MatchCases } from 'pulse-js-framework/runtime/dom';
import { createStore, historyPlugin } from 'pulse-js-framework/runtime/store';
import type { HistoryStore } from 'pulse-js-framework/runtime/store';
import * as runtime from 'pulse-js-framework/runtime';

// --- pulse -------------------------------------------------------------------
const n = pulse(1);
const s = pulse('a');
const batched: number = batch(() => 42);
const dispose: () => void = effect(() => () => {}, {
  id: 'x',
  onError: (e: EffectError) => e.dependencyCount
});
watch(n, ([next], [prev]) => {
  const sum: number = next + prev;
});
watch([n, s] as const, ([a, b]) => {
  const num: number = a;
  const str: string = b;
});
const prevHandler = onEffectError(null);
onEffectError(prevHandler);
const fromIndex: typeof pulse = runtime.pulse;

// --- context: default export exposes the named exports -------------------------
const Theme = contextApi.createContext('light');
const sameFn: typeof createContext = contextApi.createContext;
contextApi.provideMany([[Theme, 'dark']], () => null);

// --- dom: match() cases with a default; a missing case may be undefined -------
const status = pulse<'idle' | 'busy'>('idle');
const cases: MatchCases = { idle: () => el('span'), default: () => null };
const tpl = cases['busy'];
if (tpl) tpl();
match(status, cases);

// --- store: history plugin --------------------------------------------------
const store = createStore({ count: 0 });
const history: HistoryStore<{ count: number }> = historyPlugin(store);
history.$undo();
history.$redo();
const canUndo: boolean = history.$canUndo();
// @ts-expect-error unknown members are rejected
history.$nope();
