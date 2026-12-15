/**
 * Pulse Sync - Local-first primitives
 * @module pulse-js-framework/runtime/sync
 *
 * - `syncTabs()` keeps a pulse or a store in sync across the tabs of an origin
 *   (BroadcastChannel). Concurrent writes are resolved per key, last writer
 *   wins by Lamport clock; a tab that opens catches up from the others.
 * - `createOfflineQueue()` stores mutations durably (any persistence adapter)
 *   and replays them in order when the network is back, with retry backoff.
 * - `optimistic()` applies an update at once and rolls it back if the commit
 *   fails, without overwriting changes made in the meantime.
 *
 * They compose: persist a store with withPersistence(), sync it with
 * syncTabs(), and send its mutations through optimistic() + an offline queue.
 *
 * @example
 * import { syncTabs, createOfflineQueue, optimistic } from 'pulse-js-framework/runtime/sync';
 * import { createIndexedDBAdapter } from 'pulse-js-framework/runtime/persistence';
 *
 * const cart = createStore({ items: [] });
 * syncTabs(cart, { channel: 'cart' });
 *
 * const queue = createOfflineQueue({
 *   adapter: createIndexedDBAdapter({ dbName: 'app' }),
 *   handlers: { saveCart: items => http.put('/api/cart', items) }
 * });
 *
 * function addItem(item) {
 *   return optimistic(cart, s => ({ items: [...s.items, item] }),
 *     state => queue.enqueue('saveCart', state.items, { key: 'cart' }));
 * }
 */

import { Pulse, pulse, computed, effect, batch, untrack } from './pulse.js';
import { loggers } from './logger.js';

const log = loggers.store;

/** Keys never applied from messages or snapshots */
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Key used when syncing a single pulse */
const VALUE_KEY = '$value';

/**
 * Random identifier (tab ids, queue item ids).
 * @returns {string}
 * @private
 */
function randomId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/**
 * @param {*} target
 * @returns {boolean} Whether target is a store created by createStore()
 * @private
 */
function isStore(target) {
  return target !== null && typeof target === 'object'
    && typeof target.$getState === 'function' && typeof target.$setState === 'function';
}

// =============================================================================
// Cross-tab sync
// =============================================================================

/**
 * Keep a pulse or a store in sync across tabs (same origin).
 *
 * @param {Pulse|Object} target - A pulse or a store (createStore)
 * @param {Object} options
 * @param {string} options.channel - Channel name, shared by the tabs to sync
 * @param {string[]} [options.include] - Store keys to sync (default: all)
 * @param {string[]} [options.exclude] - Store keys not to sync
 * @param {Function} [options.BroadcastChannel] - BroadcastChannel implementation (default: global)
 * @returns {{ tabId: string, supported: boolean, dispose: function(): void }}
 */
export function syncTabs(target, options = {}) {
  const { channel: channelName, include = null, exclude = null } = options;
  const Channel = 'BroadcastChannel' in options ? options.BroadcastChannel : globalThis.BroadcastChannel;

  if (typeof channelName !== 'string' || channelName === '') {
    throw new TypeError('syncTabs() needs a channel name');
  }
  const storeTarget = isStore(target);
  if (!storeTarget && !(target instanceof Pulse)) {
    throw new TypeError('syncTabs() expects a pulse or a store');
  }

  const tabId = randomId();
  if (typeof Channel !== 'function') {
    log.warn('syncTabs(): BroadcastChannel is not available, tabs will not be synced');
    return { tabId, supported: false, dispose() {} };
  }

  const syncsKey = key => !FORBIDDEN_KEYS.has(key)
    && (!include || include.includes(key))
    && (!exclude || !exclude.includes(key));

  // Top-level store keys (nested 'a.b' pulses follow their parent object)
  const readState = () => {
    if (!storeTarget) return { [VALUE_KEY]: target.get() };
    const pulses = target.$pulses || {};
    const result = {};
    for (const key of Object.keys(target.$getState())) {
      if (key.includes('.') || !syncsKey(key)) continue;
      const source = pulses[key];
      // get() so that the sync effect tracks the store
      result[key] = source && typeof source.get === 'function' ? source.get() : target.$getState()[key];
    }
    return result;
  };

  let clock = 0;
  /** key -> [clock, tabId] of the write that produced the current value */
  const versions = new Map();
  let applying = false;
  let disposed = false;
  const channel = new Channel(channelName);

  const post = message => {
    try {
      channel.postMessage(message);
    } catch (err) {
      log.warn(`syncTabs(${channelName}): could not send state:`, err.message);
    }
  };

  const isNewer = (key, version, from) => {
    const current = versions.get(key);
    if (!current) return true;
    return version > current[0] || (version === current[0] && from > current[1]);
  };

  const apply = entries => {
    const accepted = {};
    let any = false;
    for (const [key, value, version, from] of entries) {
      if (typeof key !== 'string' || !syncsKey(key)) continue;
      if (storeTarget ? key === VALUE_KEY : key !== VALUE_KEY) continue;
      if (typeof version !== 'number' || typeof from !== 'string') continue;
      if (!isNewer(key, version, from)) continue;
      versions.set(key, [version, from]);
      accepted[key] = value;
      any = true;
    }
    if (!any) return;
    applying = true;
    try {
      if (storeTarget) target.$setState(accepted);
      else target.set(accepted[VALUE_KEY]);
    } catch (err) {
      log.warn(`syncTabs(${channelName}): rejected remote state:`, err.message);
    } finally {
      applying = false;
    }
  };

  let last = untrack(readState);
  const stop = effect(() => {
    const state = readState();
    const previous = last;
    last = state;
    if (applying) return;
    const changes = [];
    for (const key of Object.keys(state)) {
      if (!Object.is(state[key], previous[key])) changes.push(key);
    }
    if (changes.length === 0) return;
    clock++;
    const entries = changes.map(key => {
      versions.set(key, [clock, tabId]);
      return [key, state[key], clock, tabId];
    });
    post({ type: 'update', from: tabId, clock, entries });
  });

  channel.onmessage = event => {
    if (disposed) return;
    const message = event?.data;
    if (!message || typeof message !== 'object' || message.from === tabId) return;
    if (typeof message.clock === 'number') clock = Math.max(clock, message.clock);

    if (message.type === 'update' && Array.isArray(message.entries)) {
      apply(message.entries);
    } else if (message.type === 'hello') {
      const state = untrack(readState);
      const entries = Object.keys(state)
        .filter(key => versions.has(key))
        .map(key => [key, state[key], ...versions.get(key)]);
      if (entries.length > 0) post({ type: 'snapshot', from: tabId, to: message.from, clock, entries });
    } else if (message.type === 'snapshot' && message.to === tabId && Array.isArray(message.entries)) {
      apply(message.entries);
    }
  };

  // Ask the open tabs for their state
  post({ type: 'hello', from: tabId, clock });

  return {
    tabId,
    supported: true,
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      channel.onmessage = null;
      channel.close();
    }
  };
}

// =============================================================================
// Offline queue
// =============================================================================

/**
 * Default retry delay: exponential backoff, 1s to 30s.
 * @param {number} attempt - Failed attempts so far (1+)
 * @returns {number} Delay in ms
 * @private
 */
const defaultRetryDelay = attempt => Math.min(1000 * 2 ** (attempt - 1), 30000);

/**
 * Default scheduler, returns a cancel function.
 * @private
 */
function defaultSchedule(fn, delay) {
  const timer = setTimeout(fn, delay);
  if (typeof timer?.unref === 'function') timer.unref();
  return () => clearTimeout(timer);
}

/**
 * Create a durable queue of mutations, replayed in order while online.
 *
 * Items are processed first-in first-out; a failing item blocks the ones
 * after it (to keep their order) and is retried with backoff, until
 * `maxAttempts` where it moves to `failed`.
 *
 * @param {Object} options
 * @param {Object<string, function(*, Object): Promise<*>>} options.handlers - Mutation name -> async handler(payload, item)
 * @param {Object} [options.adapter] - Persistence adapter (getItem/setItem), e.g. createIndexedDBAdapter(); memory only if omitted
 * @param {string} [options.key='pulse-offline-queue'] - Storage key
 * @param {Pulse<boolean>|function(): boolean} [options.online] - Online state (default: navigator.onLine + online/offline events)
 * @param {number} [options.maxAttempts=5]
 * @param {function(number): number} [options.retryDelay] - Delay before retry n (ms)
 * @param {function(Function, number): Function} [options.schedule] - Timer used for retries, returns a cancel function
 * @param {function(Error, Object): void} [options.onError] - Called on each failed attempt
 * @returns {OfflineQueue}
 */
export function createOfflineQueue(options = {}) {
  const {
    handlers = {},
    adapter = null,
    key: storageKey = 'pulse-offline-queue',
    maxAttempts = 5,
    retryDelay = defaultRetryDelay,
    schedule = defaultSchedule,
    onError = null
  } = options;

  const pending = pulse([]);
  const failed = pulse([]);
  const flushing = pulse(false);
  const size = computed(() => pending.get().length);

  let cleanupOnline = null;
  let online = options.online;
  if (online === undefined) {
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    const state = pulse(nav && typeof nav.onLine === 'boolean' ? nav.onLine : true);
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const up = () => state.set(true);
      const down = () => state.set(false);
      window.addEventListener('online', up);
      window.addEventListener('offline', down);
      cleanupOnline = () => {
        window.removeEventListener('online', up);
        window.removeEventListener('offline', down);
      };
    }
    online = state;
  }
  const readOnline = () => (typeof online === 'function' ? online() : online.get());

  let cancelRetry = null;
  let disposed = false;
  let flushPromise = null;
  let flushAgain = false;
  let saveChain = Promise.resolve();

  const save = () => {
    if (!adapter) return saveChain;
    const snapshot = { pending: pending.peek(), failed: failed.peek() };
    saveChain = saveChain
      .then(() => adapter.setItem(storageKey, snapshot))
      .catch(err => log.warn('Offline queue: could not persist:', err.message));
    return saveChain;
  };

  const isItem = item => item && typeof item === 'object'
    && typeof item.id === 'string' && typeof item.name === 'string';

  const ready = (async () => {
    if (!adapter) return;
    try {
      const stored = await adapter.getItem(storageKey);
      if (stored && typeof stored === 'object') {
        const restored = Array.isArray(stored.pending) ? stored.pending.filter(isItem) : [];
        const restoredFailed = Array.isArray(stored.failed) ? stored.failed.filter(isItem) : [];
        batch(() => {
          // Items enqueued before the load completed go after the stored ones
          pending.set([...restored, ...pending.peek()]);
          failed.set([...restoredFailed, ...failed.peek()]);
        });
      }
    } catch (err) {
      log.warn('Offline queue: could not load:', err.message);
    }
  })();

  async function runFlush() {
    await ready;
    flushing.set(true);
    try {
      while (!disposed && readOnline()) {
        const [item] = pending.peek();
        if (!item) break;
        const handler = handlers[item.name];
        try {
          if (typeof handler !== 'function') {
            throw new Error(`No handler for queued mutation "${item.name}"`);
          }
          await handler(item.payload, item);
          pending.set(pending.peek().filter(entry => entry.id !== item.id));
          await save();
        } catch (err) {
          const attempts = item.attempts + 1;
          if (onError) {
            try {
              onError(err, item);
            } catch {
              // ignore errors of the error callback
            }
          }
          if (attempts >= maxAttempts || typeof handler !== 'function') {
            batch(() => {
              pending.set(pending.peek().filter(entry => entry.id !== item.id));
              failed.set([...failed.peek(), { ...item, attempts, error: String(err?.message ?? err) }]);
            });
            await save();
            continue;
          }
          pending.set(pending.peek().map(entry => (entry.id === item.id ? { ...entry, attempts } : entry)));
          await save();
          if (!disposed && !cancelRetry) {
            cancelRetry = schedule(() => {
              cancelRetry = null;
              queue.flush();
            }, retryDelay(attempts));
          }
          break;
        }
      }
    } finally {
      flushing.set(false);
    }
  }

  const queue = {
    pending,
    failed,
    flushing,
    size,
    ready,

    /**
     * Add a mutation. With `key`, replaces a queued (not yet sent) item with
     * the same key, so only the latest state is sent.
     * @param {string} name - Handler name
     * @param {*} payload - Must be serializable when an adapter is used
     * @param {{ key?: string }} [itemOptions]
     * @returns {Promise<void>} Resolves once stored (not once sent)
     */
    async enqueue(name, payload, itemOptions = {}) {
      if (typeof name !== 'string' || !name) throw new TypeError('enqueue() needs a mutation name');
      const item = {
        id: randomId(),
        name,
        payload,
        key: itemOptions.key ?? null,
        attempts: 0,
        createdAt: Date.now()
      };
      let items = pending.peek();
      if (item.key !== null) {
        // The head may be in flight: only replace items after it
        const inFlight = flushing.peek() ? items[0] : null;
        items = items.filter(entry => entry === inFlight || entry.key !== item.key);
      }
      pending.set([...items, item]);
      await save();
      queue.flush();
    },

    /**
     * Send the queued mutations now (no-op while offline or already flushing).
     * @returns {Promise<void>}
     */
    flush() {
      if (disposed) return Promise.resolve();
      if (cancelRetry) {
        cancelRetry();
        cancelRetry = null;
      }
      if (flushPromise) {
        // The running flush may already be past its online check: run again
        flushAgain = true;
        return flushPromise;
      }
      flushPromise = (async () => {
        do {
          flushAgain = false;
          await runFlush();
        } while (flushAgain && !disposed && !cancelRetry);
      })().finally(() => {
        flushPromise = null;
      });
      return flushPromise;
    },

    /**
     * Move failed items back to the queue and flush.
     * @returns {Promise<void>}
     */
    retryFailed() {
      const items = failed.peek().map(({ error, ...item }) => ({ ...item, attempts: 0 }));
      batch(() => {
        failed.set([]);
        pending.set([...pending.peek(), ...items]);
      });
      save();
      return queue.flush();
    },

    /**
     * Remove pending and failed items.
     * @returns {Promise<void>}
     */
    clear() {
      batch(() => {
        pending.set([]);
        failed.set([]);
      });
      return save();
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      stopOnline();
      if (cancelRetry) cancelRetry();
      cancelRetry = null;
      if (cleanupOnline) cleanupOnline();
    }
  };

  // Flush when coming back online
  let wasOnline = untrack(readOnline);
  const stopOnline = effect(() => {
    const isOnline = readOnline();
    if (isOnline && !wasOnline) untrack(() => queue.flush());
    wasOnline = isOnline;
  });

  // Send what was stored by a previous session
  ready.then(() => {
    if (!disposed && pending.peek().length > 0) queue.flush();
  });

  return queue;
}

// =============================================================================
// Optimistic updates
// =============================================================================

/**
 * Apply an update immediately, then commit it; roll it back if the commit fails.
 *
 * Only values still equal to the optimistic ones are rolled back: a change
 * made in the meantime is kept and reported in `conflicts`.
 *
 * @template R
 * @param {Pulse|Object} target - A pulse or a store
 * @param {*|function(*): *} update - New value (pulse) or partial state (store), or a function of the current one
 * @param {function(*): (R|Promise<R>)} commit - Receives the optimistic value/state
 * @param {{ onRollback?: function({ error: *, conflicts: string[] }): void }} [options]
 * @returns {Promise<R>} The commit result; rejects with its error after the rollback
 */
export async function optimistic(target, update, commit, options = {}) {
  const storeTarget = isStore(target);
  if (!storeTarget && !(target instanceof Pulse)) {
    throw new TypeError('optimistic() expects a pulse or a store');
  }
  if (typeof commit !== 'function') {
    throw new TypeError('optimistic() expects a commit function');
  }

  let before;
  let after;
  if (storeTarget) {
    before = target.$getState();
    const changes = typeof update === 'function' ? update(before) : update;
    target.$setState(changes);
    after = target.$getState();
  } else {
    before = target.peek();
    target.set(typeof update === 'function' ? update(before) : update);
    after = target.peek();
  }

  try {
    return await commit(after);
  } catch (error) {
    const conflicts = [];
    if (storeTarget) {
      const current = target.$getState();
      const restore = {};
      let any = false;
      for (const key of Object.keys(after)) {
        if (Object.is(after[key], before[key])) continue;
        if (Object.is(current[key], after[key])) {
          restore[key] = before[key];
          any = true;
        } else {
          conflicts.push(key);
        }
      }
      if (any) target.$setState(restore);
    } else if (Object.is(target.peek(), after)) {
      target.set(before);
    } else {
      conflicts.push(VALUE_KEY);
    }
    if (options.onRollback) options.onRollback({ error, conflicts });
    throw error;
  }
}

export default {
  syncTabs,
  createOfflineQueue,
  optimistic
};
