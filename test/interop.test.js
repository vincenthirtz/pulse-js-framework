/**
 * Interop tests: pulses <-> Observables, Svelte stores, async iterables,
 * events and TC39 signals (checked against the reference signal-polyfill).
 */

import { describe, test } from 'node:test';
import assert from 'node:assert';
import { EventEmitter } from 'node:events';
import { Signal } from 'signal-polyfill';
import { pulse, computed, effect } from '../runtime/pulse.js';
import {
  toObservable,
  fromObservable,
  toStore,
  fromStore,
  toAsyncIterable,
  fromAsyncIterable,
  fromEvent,
  toSignal,
  fromSignal
} from '../runtime/interop.js';

/** Let pending microtasks and promise chains settle */
const settle = () => new Promise(resolve => setImmediate(resolve));

/** Minimal Observable, shaped like RxJS / zen-observable */
class TestObservable {
  constructor(producer) {
    this.producer = producer;
  }
  subscribe(observer) {
    let closed = false;
    const guarded = {
      next: v => { if (!closed) observer.next?.(v); },
      error: e => { if (!closed) { closed = true; observer.error?.(e); } },
      complete: () => { if (!closed) { closed = true; observer.complete?.(); } }
    };
    const cleanup = this.producer(guarded);
    return {
      unsubscribe() {
        closed = true;
        cleanup?.();
      }
    };
  }
  ['@@observable']() { return this; }
}

/** Minimal writable store following the Svelte contract */
function writable(value) {
  const subscribers = new Set();
  return {
    subscribe(run) {
      subscribers.add(run);
      run(value);
      return () => subscribers.delete(run);
    },
    set(v) {
      value = v;
      for (const run of subscribers) run(v);
    },
    get size() { return subscribers.size; }
  };
}

describe('Pulse as an Observable', () => {
  test('emits the current value, then each change', () => {
    const count = pulse(1);
    const seen = [];
    const sub = count['@@observable']().subscribe(v => seen.push(v));
    count.set(2);
    count.set(2); // same value: no emission
    count.set(3);
    assert.deepStrictEqual(seen, [1, 2, 3]);
    assert.strictEqual(sub.closed, false);
    sub.unsubscribe();
    assert.strictEqual(sub.closed, true);
    count.set(4);
    assert.deepStrictEqual(seen, [1, 2, 3]);
  });

  test('accepts an observer object and returns itself from @@observable', () => {
    const count = pulse('a');
    const observable = count['@@observable']();
    assert.strictEqual(observable['@@observable'](), observable);
    const seen = [];
    const sub = observable.subscribe({ next: v => seen.push(v) });
    count.set('b');
    sub.unsubscribe();
    assert.deepStrictEqual(seen, ['a', 'b']);
  });

  test('the observer does not subscribe to pulses it reads', () => {
    const source = pulse(0);
    const other = pulse(0);
    let calls = 0;
    const sub = source['@@observable']().subscribe(() => {
      calls++;
      other.get();
    });
    other.set(1);
    assert.strictEqual(calls, 1);
    sub.unsubscribe();
  });
});

describe('Pulse as an async iterable', () => {
  test('yields the current value then changes, and stops on break', async () => {
    const count = pulse(0);
    const seen = [];
    const loop = (async () => {
      for await (const value of count) {
        seen.push(value);
        if (value === 2) break;
      }
    })();
    await settle();
    count.set(1);
    await settle();
    count.set(2);
    await loop;
    count.set(3);
    await settle();
    assert.deepStrictEqual(seen, [0, 1, 2]);
  });

  test('conflates to the latest value for slow consumers', async () => {
    const count = pulse(0);
    const iterator = count[Symbol.asyncIterator]();
    assert.deepStrictEqual(await iterator.next(), { value: 0, done: false });
    count.set(1);
    count.set(2);
    count.set(3);
    assert.deepStrictEqual(await iterator.next(), { value: 3, done: false });
    assert.deepStrictEqual(await iterator.return(), { value: undefined, done: true });
    assert.deepStrictEqual(await iterator.next(), { value: undefined, done: true });
  });

  test('return() resolves a pending next()', async () => {
    const count = pulse(0);
    const iterator = count[Symbol.asyncIterator]();
    await iterator.next();
    const pending = iterator.next();
    await iterator.return();
    assert.deepStrictEqual(await pending, { value: undefined, done: true });
  });
});

describe('toObservable / fromObservable', () => {
  test('toObservable of a pulse is its own observable view', () => {
    const count = pulse(5);
    const seen = [];
    const sub = toObservable(count).subscribe(v => seen.push(v));
    count.set(6);
    sub.unsubscribe();
    assert.deepStrictEqual(seen, [5, 6]);
  });

  test('toObservable of a function tracks the pulses it reads', () => {
    const a = pulse(1);
    const b = pulse(2);
    const sum = toObservable(() => a.get() + b.get());
    const seen = [];
    const sub = sum.subscribe(v => seen.push(v));
    a.set(10);
    b.set(20);
    sub.unsubscribe();
    a.set(100);
    assert.deepStrictEqual(seen, [3, 12, 30]);
    assert.strictEqual(sum['@@observable'](), sum);
  });

  test('fromObservable mirrors values, then completion', () => {
    let emit;
    const source = new TestObservable(observer => {
      emit = observer;
      observer.next('first');
    });
    const value = fromObservable(source, 'initial');
    assert.strictEqual(value.get(), 'first');
    emit.next('second');
    assert.strictEqual(value.get(), 'second');
    assert.strictEqual(value.done.get(), false);
    emit.complete();
    assert.strictEqual(value.done.get(), true);
    assert.strictEqual(value.error.get(), undefined);
  });

  test('fromObservable exposes a terminal error', () => {
    let emit;
    const value = fromObservable(new TestObservable(observer => { emit = observer; }), 0);
    const failure = new Error('boom');
    emit.error(failure);
    assert.strictEqual(value.error.get(), failure);
    assert.strictEqual(value.done.get(), true);
  });

  test('dispose unsubscribes from the source', () => {
    let cleaned = false;
    const value = fromObservable(new TestObservable(() => () => { cleaned = true; }));
    assert.strictEqual(value.get(), undefined);
    value.dispose();
    value.dispose(); // idempotent
    assert.strictEqual(cleaned, true);
    assert.strictEqual(value.done.get(), true);
  });

  test('round-trips through a pulse observable', () => {
    const source = pulse(1);
    const mirror = fromObservable(toObservable(source));
    assert.strictEqual(mirror.get(), 1);
    source.set(2);
    assert.strictEqual(mirror.get(), 2);
    mirror.dispose();
    source.set(3);
    assert.strictEqual(mirror.get(), 2);
  });

  test('rejects invalid sources', () => {
    assert.throws(() => toObservable(42), TypeError);
    assert.throws(() => fromObservable({}), TypeError);
  });
});

describe('toStore / fromStore (Svelte store contract)', () => {
  test('subscribe runs synchronously with the current value', () => {
    const count = pulse(1);
    const store = toStore(count);
    const seen = [];
    const unsubscribe = store.subscribe(v => seen.push(v));
    assert.deepStrictEqual(seen, [1]);
    count.set(2);
    unsubscribe();
    count.set(3);
    assert.deepStrictEqual(seen, [1, 2]);
  });

  test('a writable pulse gives a writable store', () => {
    const count = pulse(1);
    const store = toStore(count);
    store.set(5);
    assert.strictEqual(count.get(), 5);
    store.update(n => n * 2);
    assert.strictEqual(count.get(), 10);
  });

  test('a computed pulse gives a readable store', () => {
    const count = pulse(2);
    const doubled = computed(() => count.get() * 2);
    const store = toStore(doubled);
    assert.strictEqual('set' in store, false);
    assert.strictEqual('update' in store, false);
    const seen = [];
    const unsubscribe = store.subscribe(v => seen.push(v));
    count.set(3);
    unsubscribe();
    assert.deepStrictEqual(seen, [4, 6]);
  });

  test('fromStore mirrors a store and releases it on dispose', () => {
    const store = writable('a');
    const value = fromStore(store);
    assert.strictEqual(value.get(), 'a');
    store.set('b');
    assert.strictEqual(value.get(), 'b');
    assert.strictEqual(store.size, 1);
    value.dispose();
    assert.strictEqual(store.size, 0);
  });

  test('rejects invalid stores', () => {
    assert.throws(() => toStore({ subscribe() {} }), TypeError);
    assert.throws(() => fromStore(null), TypeError);
  });
});

describe('toAsyncIterable / fromAsyncIterable', () => {
  test('toAsyncIterable of a function, ended by an AbortSignal', async () => {
    const a = pulse(1);
    const controller = new AbortController();
    const seen = [];
    const loop = (async () => {
      for await (const value of toAsyncIterable(() => a.get() * 10, { signal: controller.signal })) {
        seen.push(value);
      }
    })();
    await settle();
    a.set(2);
    await settle();
    controller.abort();
    await loop;
    assert.deepStrictEqual(seen, [10, 20]);
  });

  test('an already aborted signal yields nothing', async () => {
    const seen = [];
    for await (const value of toAsyncIterable(pulse(1), { signal: AbortSignal.abort() })) {
      seen.push(value);
    }
    assert.deepStrictEqual(seen, []);
  });

  test('fromAsyncIterable mirrors values, then completion', async () => {
    async function* numbers() {
      yield 1;
      yield 2;
    }
    const value = fromAsyncIterable(numbers(), 0);
    assert.strictEqual(value.get(), 0);
    await settle();
    assert.strictEqual(value.get(), 2);
    assert.strictEqual(value.done.get(), true);
  });

  test('fromAsyncIterable exposes errors', async () => {
    const failure = new Error('stream failed');
    async function* failing() {
      yield 'ok';
      throw failure;
    }
    const value = fromAsyncIterable(failing());
    await settle();
    assert.strictEqual(value.get(), 'ok');
    assert.strictEqual(value.error.get(), failure);
    assert.strictEqual(value.done.get(), true);
  });

  test('dispose stops the iterator', async () => {
    let finalized = false;
    const gate = pulse(0);
    async function* endless() {
      try {
        for await (const n of gate) yield n;
      } finally {
        finalized = true;
      }
    }
    const value = fromAsyncIterable(endless());
    await settle();
    assert.strictEqual(value.get(), 0);
    value.dispose();
    gate.set(1);
    await settle();
    assert.strictEqual(finalized, true);
    assert.strictEqual(value.get(), 0);
  });

  test('rejects invalid iterables', () => {
    assert.throws(() => toAsyncIterable('nope'), TypeError);
    assert.throws(() => fromAsyncIterable([1, 2]), TypeError);
  });
});

describe('fromEvent', () => {
  test('mirrors an EventTarget with map and initial value', () => {
    const target = new EventTarget();
    const last = fromEvent(target, 'ping', { map: e => e.detail, initial: 'none' });
    assert.strictEqual(last.get(), 'none');
    target.dispatchEvent(new CustomEvent('ping', { detail: 'one' }));
    assert.strictEqual(last.get(), 'one');
    last.dispose();
    target.dispatchEvent(new CustomEvent('ping', { detail: 'two' }));
    assert.strictEqual(last.get(), 'one');
  });

  test('mirrors a Node EventEmitter', () => {
    const emitter = new EventEmitter();
    const last = fromEvent(emitter, 'data', { map: (a, b) => a + b });
    emitter.emit('data', 1, 2);
    assert.strictEqual(last.get(), 3);
    last.dispose();
    assert.strictEqual(emitter.listenerCount('data'), 0);
  });

  test('a throwing map sets a recoverable error', () => {
    const emitter = new EventEmitter();
    const last = fromEvent(emitter, 'n', {
      map: n => {
        if (n < 0) throw new RangeError('negative');
        return n;
      }
    });
    emitter.emit('n', -1);
    assert.ok(last.error.get() instanceof RangeError);
    assert.strictEqual(last.done.get(), false);
    emitter.emit('n', 4);
    assert.strictEqual(last.get(), 4);
    assert.strictEqual(last.error.get(), undefined);
    last.dispose();
  });

  test('is disposed with the effect that created it', () => {
    const emitter = new EventEmitter();
    let last;
    const stop = effect(() => {
      last = fromEvent(emitter, 'tick');
    });
    assert.strictEqual(emitter.listenerCount('tick'), 1);
    stop();
    assert.strictEqual(emitter.listenerCount('tick'), 0);
    assert.strictEqual(last.done.get(), true);
  });

  test('rejects invalid targets', () => {
    assert.throws(() => fromEvent({}, 'x'), TypeError);
  });
});

describe('TC39 signals (signal-polyfill)', () => {
  test('toSignal gives a read-only signal kept in sync', () => {
    const count = pulse(1);
    const signal = toSignal(count, { Signal });
    assert.ok(signal instanceof Signal.Computed);
    assert.strictEqual(signal.get(), 1);
    count.set(2);
    assert.strictEqual(signal.get(), 2);
    const doubled = new Signal.Computed(() => signal.get() * 2);
    count.set(5);
    assert.strictEqual(doubled.get(), 10);
  });

  test('toSignal notifies TC39 watchers', () => {
    const count = pulse(0);
    const signal = toSignal(count, { Signal });
    let notified = 0;
    const watcher = new Signal.subtle.Watcher(() => { notified++; });
    watcher.watch(signal);
    signal.get();
    count.set(1);
    assert.strictEqual(notified, 1);
    watcher.unwatch(signal);
  });

  test('toSignal of a function stops syncing once aborted', () => {
    const a = pulse(1);
    const controller = new AbortController();
    const signal = toSignal(() => a.get() + 1, { Signal, signal: controller.signal });
    a.set(2);
    assert.strictEqual(signal.get(), 3);
    controller.abort();
    a.set(10);
    assert.strictEqual(signal.get(), 3);
  });

  test('fromSignal mirrors a signal, propagating in a microtask', async () => {
    const state = new Signal.State(1);
    const value = fromSignal(state, { Signal });
    assert.strictEqual(value.get(), 1);
    state.set(2);
    assert.strictEqual(value.get(), 1);
    await settle();
    assert.strictEqual(value.get(), 2);
    state.set(3);
    await settle();
    assert.strictEqual(value.get(), 3);
    value.dispose();
    state.set(4);
    await settle();
    assert.strictEqual(value.get(), 3);
  });

  test('fromSignal reports recoverable errors of a computed signal', async () => {
    const input = new Signal.State(1);
    const checked = new Signal.Computed(() => {
      if (input.get() < 0) throw new RangeError('negative');
      return input.get();
    });
    const value = fromSignal(checked, { Signal });
    input.set(-1);
    await settle();
    assert.ok(value.error.get() instanceof RangeError);
    assert.strictEqual(value.get(), 1);
    input.set(7);
    await settle();
    assert.strictEqual(value.get(), 7);
    assert.strictEqual(value.error.get(), undefined);
    value.dispose();
  });

  test('round-trips pulse -> signal -> pulse', async () => {
    const source = pulse('x');
    const mirror = fromSignal(toSignal(source, { Signal }), { Signal });
    source.set('y');
    await settle();
    assert.strictEqual(mirror.get(), 'y');
    mirror.dispose();
  });

  test('requires a Signal implementation', () => {
    assert.strictEqual(globalThis.Signal, undefined);
    assert.throws(() => toSignal(pulse(1)), /TC39 Signal implementation/);
    assert.throws(() => fromSignal(new Signal.State(1)), /TC39 Signal implementation/);
    assert.throws(() => fromSignal({}, { Signal }), TypeError);
  });
});
