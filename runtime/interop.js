/**
 * Pulse Interop - Universal bridges between pulses and other reactive protocols
 * @module pulse-js-framework/runtime/interop
 *
 * Pulses speak the protocols other libraries already understand, in both
 * directions:
 *
 * | Protocol                     | Pulse -> protocol   | Protocol -> pulse     |
 * |------------------------------|---------------------|-----------------------|
 * | Observable (RxJS, TC39 draft) | toObservable()     | fromObservable()      |
 * | Svelte store contract        | toStore()           | fromStore()           |
 * | Async iteration              | toAsyncIterable()   | fromAsyncIterable()   |
 * | DOM / Node events            | -                   | fromEvent()           |
 * | TC39 Signals (proposal)      | toSignal()          | fromSignal()          |
 *
 * Every pulse is also directly an Observable (`from(count)` in RxJS) and an
 * async iterable (`for await (const v of count)`), without importing this module.
 *
 * The `from*` functions return an "external pulse": a regular pulse holding the
 * latest value, plus `error` and `done` pulses and a `dispose()` method. Created
 * inside an effect or a component, it is disposed with it.
 *
 * @example
 * import { fromEvent, toStore } from 'pulse-js-framework/runtime/interop';
 *
 * const width = fromEvent(window, 'resize', { map: () => innerWidth, initial: innerWidth });
 * effect(() => console.log(width.get()));
 *
 * // Use a pulse in a Svelte component: $count
 * export const count = toStore(pulse(0));
 */

import { Pulse, pulse, computed, effect, untrack, batch, onCleanup } from './pulse.js';

const hasSymbolObservable = () => typeof Symbol === 'function' && typeof Symbol.observable === 'symbol';

/**
 * Validate a pulse source; a function is turned into a computed owned by the caller.
 * @param {Pulse|function(): *} source
 * @param {string} fnName - Caller name, for the error message
 * @returns {{ pulse: Pulse, release: function(): void }}
 * @private
 */
function resolveSource(source, fnName) {
  if (source instanceof Pulse) return { pulse: source, release: () => {} };
  if (typeof source === 'function') {
    const derived = computed(source);
    let released = false;
    return {
      pulse: derived,
      release: () => {
        if (released) return;
        released = true;
        derived.dispose();
      }
    };
  }
  throw new TypeError(`${fnName}() expects a pulse or a function reading pulses`);
}

/**
 * Normalize the various unsubscribe shapes (function, Subscription object).
 * @param {*} handle
 * @returns {function(): void}
 * @private
 */
function toTeardown(handle) {
  if (typeof handle === 'function') return handle;
  if (handle && typeof handle.unsubscribe === 'function') return () => handle.unsubscribe();
  return () => {};
}

/**
 * Create an external pulse fed by a connector.
 * @param {*} initialValue
 * @param {function({next: Function, error: Function, complete: Function}): (function(): void|void)} connect
 * @returns {Pulse & { error: Pulse, done: Pulse<boolean>, dispose: function(): void }}
 * @private
 */
function external(initialValue, connect) {
  const value = pulse(initialValue);
  const error = pulse(undefined);
  const done = pulse(false);
  let teardown = null;
  let disposed = false;
  let finished = false;
  let transientError = false;

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    const fn = teardown;
    teardown = null;
    if (fn) fn();
    done.set(true);
  };

  const sink = {
    next(v) {
      if (disposed || finished) return;
      if (transientError) {
        transientError = false;
        batch(() => {
          error.set(undefined);
          value.set(v);
        });
        return;
      }
      value.set(v);
    },
    // Recoverable error (signals, event mappers): cleared by the next value
    fail(err) {
      if (disposed || finished) return;
      transientError = true;
      error.set(err);
    },
    // Terminal error (observables, iterables)
    error(err) {
      if (disposed || finished) return;
      finished = true;
      batch(() => {
        error.set(err);
        done.set(true);
      });
    },
    complete() {
      if (disposed || finished) return;
      finished = true;
      done.set(true);
    }
  };

  value.error = error;
  value.done = done;
  value.dispose = dispose;

  const handle = connect(sink);
  teardown = handle ? toTeardown(handle) : null;
  // A connector may finish synchronously and be disposed while connecting
  if (disposed && teardown) {
    const fn = teardown;
    teardown = null;
    fn();
  }

  onCleanup(dispose);
  return value;
}

// =============================================================================
// Observable
// =============================================================================

/**
 * Get an Observable for a pulse, or for a function reading pulses.
 * Subscribers receive the current value, then each change.
 * @template T
 * @param {Pulse<T>|function(): T} source
 * @returns {{ subscribe: Function }} Observable-like object (RxJS `from()` accepts it)
 * @example
 * import { from } from 'rxjs';
 * from(toObservable(() => a.get() + b.get())).pipe(debounceTime(100)).subscribe(save);
 */
export function toObservable(source) {
  if (source instanceof Pulse) return source['@@observable']();
  resolveSource(source, 'toObservable').release(); // validate eagerly

  const observable = {
    subscribe(...args) {
      const { pulse: derived, release } = resolveSource(source, 'toObservable');
      const subscription = derived['@@observable']().subscribe(...args);
      return {
        unsubscribe() {
          subscription.unsubscribe();
          release();
        },
        get closed() { return subscription.closed; }
      };
    },
    '@@observable'() { return observable; }
  };
  if (hasSymbolObservable()) observable[Symbol.observable] = observable['@@observable'];
  return observable;
}

/**
 * Mirror an Observable (RxJS, zen-observable, anything with `subscribe`) into a pulse.
 * @template T
 * @param {{ subscribe: Function }} observable
 * @param {T} [initialValue]
 * @returns {Pulse<T> & { error: Pulse<unknown>, done: Pulse<boolean>, dispose: function(): void }}
 * @example
 * const ticks = fromObservable(interval(1000), 0);
 */
export function fromObservable(observable, initialValue) {
  let target = observable;
  if (observable && hasSymbolObservable() && typeof observable[Symbol.observable] === 'function') {
    target = observable[Symbol.observable]();
  } else if (observable && typeof observable['@@observable'] === 'function') {
    target = observable['@@observable']();
  }
  if (!target || typeof target.subscribe !== 'function') {
    throw new TypeError('fromObservable() expects an object with a subscribe() method');
  }
  return external(initialValue, sink => target.subscribe({
    next: v => sink.next(v),
    error: e => sink.error(e),
    complete: () => sink.complete()
  }));
}

// =============================================================================
// Svelte store contract
// =============================================================================

/**
 * Expose a pulse with the Svelte store contract (`$store` syntax, `get(store)`).
 * Writable pulses give a writable store; computed pulses a readable one.
 * @template T
 * @param {Pulse<T>} source
 * @returns {{ subscribe: function(function(T): void): function(): void, set?: function(T): void, update?: function(function(T): T): void }}
 */
export function toStore(source) {
  if (!(source instanceof Pulse)) {
    throw new TypeError('toStore() expects a pulse');
  }
  const store = {
    subscribe(run) {
      return effect(() => {
        const value = source.get();
        untrack(() => run(value));
      });
    }
  };
  // computed() replaces set/update with own throwing methods
  if (!Object.prototype.hasOwnProperty.call(source, 'set')) {
    store.set = value => source.set(value);
    store.update = fn => source.update(fn);
  }
  return store;
}

/**
 * Mirror a store following the Svelte contract (Svelte, nanostores, ...) into a pulse.
 * @template T
 * @param {{ subscribe: function(function(T): void): (function(): void|{unsubscribe: function(): void}) }} store
 * @param {T} [initialValue] - Used until the store emits (Svelte stores emit synchronously)
 * @returns {Pulse<T> & { error: Pulse<unknown>, done: Pulse<boolean>, dispose: function(): void }}
 */
export function fromStore(store, initialValue) {
  if (!store || typeof store.subscribe !== 'function') {
    throw new TypeError('fromStore() expects an object with a subscribe() method');
  }
  return external(initialValue, sink => store.subscribe(v => sink.next(v)));
}

// =============================================================================
// Async iteration
// =============================================================================

/**
 * Async iterable over a pulse's values (current value first, then changes,
 * conflated to the latest value).
 * @template T
 * @param {Pulse<T>|function(): T} source
 * @param {{ signal?: AbortSignal }} [options] - `signal` ends the iteration when aborted
 * @returns {AsyncIterable<T>}
 * @example
 * for await (const query of toAsyncIterable(search, { signal })) {
 *   results.set(await fetchResults(query));
 * }
 */
export function toAsyncIterable(source, options = {}) {
  resolveSource(source, 'toAsyncIterable').release(); // validate eagerly
  const { signal } = options;

  return {
    [Symbol.asyncIterator]() {
      const { pulse: target, release } = resolveSource(source, 'toAsyncIterable');
      const iterator = target[Symbol.asyncIterator]();
      const end = () => {
        iterator.return();
        release();
      };
      if (signal) {
        if (signal.aborted) end();
        else signal.addEventListener('abort', end, { once: true });
      }
      return {
        next: () => iterator.next(),
        return() {
          signal?.removeEventListener('abort', end);
          end();
          return Promise.resolve({ value: undefined, done: true });
        },
        [Symbol.asyncIterator]() { return this; }
      };
    }
  };
}

/**
 * Mirror an async iterable (async generator, Node stream, ReadableStream...) into a pulse.
 * Disposing stops the iteration (`return()` is called on the iterator).
 * @template T
 * @param {AsyncIterable<T>} iterable
 * @param {T} [initialValue]
 * @returns {Pulse<T> & { error: Pulse<unknown>, done: Pulse<boolean>, dispose: function(): void }}
 */
export function fromAsyncIterable(iterable, initialValue) {
  if (!iterable || typeof iterable[Symbol.asyncIterator] !== 'function') {
    throw new TypeError('fromAsyncIterable() expects an async iterable');
  }
  return external(initialValue, sink => {
    const iterator = iterable[Symbol.asyncIterator]();
    let stopped = false;

    (async () => {
      try {
        while (!stopped) {
          const result = await iterator.next();
          if (stopped) return;
          if (result.done) {
            sink.complete();
            return;
          }
          sink.next(result.value);
        }
      } catch (err) {
        if (!stopped) sink.error(err);
      }
    })();

    return () => {
      stopped = true;
      if (typeof iterator.return === 'function') {
        Promise.resolve()
          .then(() => iterator.return())
          .catch(() => {});
      }
    };
  });
}

// =============================================================================
// Events
// =============================================================================

/**
 * Mirror the latest event of an EventTarget (DOM element, window, AbortSignal,
 * WebSocket...) or Node EventEmitter into a pulse.
 * @template T
 * @param {EventTarget|{on: Function, off: Function}} target
 * @param {string} type - Event name
 * @param {{ map?: function(*): T, initial?: T, capture?: boolean, passive?: boolean, once?: boolean }} [options]
 * @returns {Pulse<T> & { error: Pulse<unknown>, done: Pulse<boolean>, dispose: function(): void }}
 * @example
 * const online = fromEvent(window, 'online', { map: () => true, initial: navigator.onLine });
 */
export function fromEvent(target, type, options = {}) {
  const { map, initial, ...listenerOptions } = options;
  const isEventTarget = target && typeof target.addEventListener === 'function';
  const isEmitter = target && typeof target.on === 'function';
  if (!isEventTarget && !isEmitter) {
    throw new TypeError('fromEvent() expects an EventTarget or an EventEmitter');
  }

  return external(initial, sink => {
    const handler = (...args) => {
      let value = args[0];
      if (map) {
        try {
          value = map(...args);
        } catch (err) {
          sink.fail(err);
          return;
        }
      }
      sink.next(value);
    };

    if (isEventTarget) {
      target.addEventListener(type, handler, listenerOptions);
      return () => target.removeEventListener(type, handler, listenerOptions);
    }
    target.on(type, handler);
    return () => (typeof target.off === 'function'
      ? target.off(type, handler)
      : target.removeListener(type, handler));
  });
}

// =============================================================================
// TC39 Signals
// =============================================================================

/**
 * @param {*} Signal - Signal namespace given by the caller, or the global one
 * @param {string} fnName
 * @returns {*} The Signal namespace
 * @private
 */
function resolveSignalNamespace(Signal, fnName) {
  const ns = Signal ?? globalThis.Signal;
  if (!ns || typeof ns.State !== 'function' || typeof ns.Computed !== 'function' || !ns.subtle) {
    throw new TypeError(
      `${fnName}() needs a TC39 Signal implementation: pass { Signal } (for example from 'signal-polyfill') or define globalThis.Signal`
    );
  }
  return ns;
}

/**
 * Expose a pulse as a read-only TC39 signal (`Signal.Computed`).
 * The signal is kept in sync as long as the source lives; stop it earlier with
 * `options.signal` (AbortSignal), or create it inside an effect or component.
 * @template T
 * @param {Pulse<T>|function(): T} source
 * @param {{ Signal?: *, signal?: AbortSignal }} [options]
 * @returns {*} A `Signal.Computed<T>`
 */
export function toSignal(source, options = {}) {
  const ns = resolveSignalNamespace(options.Signal, 'toSignal');
  const { pulse: target, release } = resolveSource(source, 'toSignal');

  const state = new ns.State(untrack(() => target.peek()));
  const stop = effect(() => {
    const value = target.get();
    untrack(() => state.set(value));
  });

  let stopped = false;
  const dispose = () => {
    if (stopped) return;
    stopped = true;
    stop();
    release();
  };
  const { signal } = options;
  if (signal) {
    if (signal.aborted) dispose();
    else signal.addEventListener('abort', dispose, { once: true });
  }
  onCleanup(dispose);

  return new ns.Computed(() => state.get());
}

/**
 * Mirror a TC39 signal (`Signal.State` or `Signal.Computed`) into a pulse.
 * Updates propagate in a microtask, as the Watcher API requires.
 * @template T
 * @param {*} signal - A TC39 signal
 * @param {{ Signal?: * }} [options]
 * @returns {Pulse<T> & { error: Pulse<unknown>, done: Pulse<boolean>, dispose: function(): void }}
 */
export function fromSignal(signal, options = {}) {
  const ns = resolveSignalNamespace(options.Signal, 'fromSignal');
  if (!signal || typeof signal.get !== 'function') {
    throw new TypeError('fromSignal() expects a TC39 signal');
  }

  const watched = new ns.Computed(() => signal.get());
  let initial;
  let initialError;
  try {
    initial = ns.subtle.untrack(() => watched.get());
  } catch (err) {
    initialError = { err };
  }

  return external(initial, sink => {
    if (initialError) sink.fail(initialError.err);

    let stopped = false;
    let scheduled = false;
    const watcher = new ns.subtle.Watcher(() => {
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        if (stopped) return;
        try {
          sink.next(watched.get());
        } catch (err) {
          sink.fail(err);
        }
        watcher.watch();
      });
    });
    watcher.watch(watched);

    return () => {
      stopped = true;
      watcher.unwatch(watched);
    };
  });
}

export default {
  toObservable,
  fromObservable,
  toStore,
  fromStore,
  toAsyncIterable,
  fromAsyncIterable,
  fromEvent,
  toSignal,
  fromSignal
};
