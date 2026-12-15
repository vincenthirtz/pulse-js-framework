/**
 * Pulse Suspense - Async UI: resources, Suspense boundaries and transitions
 * @module pulse-js-framework/runtime/suspense
 *
 * - `createResource()` loads async data as reactive state, refetching when its
 *   source changes (previous requests are aborted, stale responses ignored).
 * - `Suspense()` shows a fallback while the resources created inside it load,
 *   and an optional error view (with retry) when one fails.
 * - `startTransition()` / `createTransition()` mark updates whose loading should
 *   keep the current content on screen instead of going back to the fallback.
 *
 * Server-side, resources register their promises with the SSR async context,
 * so `renderToString()` waits for them and renders the resolved content.
 *
 * @example
 * import { createResource, Suspense } from 'pulse-js-framework/runtime/suspense';
 *
 * const userId = pulse(1);
 * const view = Suspense({ fallback: () => el('p', 'Loading...') }, () => {
 *   const user = createResource(userId, (id, { signal }) =>
 *     fetch(`/api/users/${id}`, { signal }).then(r => r.json()));
 *   return el('h1', () => user.value.get()?.name);
 * });
 */

import { pulse, computed, effect, batch, untrack, onCleanup, isSSRMode } from './pulse.js';
import { getAdapter } from './dom-adapter.js';
import { isCollectingAsync, registerAsync, hasCachedAsync, getCachedAsync } from './ssr-async.js';

/** Boundary collecting the resources created while rendering its content */
let currentBoundary = null;

/** Transition active while startTransition() runs */
let activeTransition = null;

const isThenable = value => value !== null
  && (typeof value === 'object' || typeof value === 'function')
  && typeof value.then === 'function';

// =============================================================================
// Transitions
// =============================================================================

/**
 * Create a transition: updates started with `start()` keep the content of
 * already revealed Suspense boundaries on screen while they load, and
 * `isPending` tells whether loads they triggered are still running.
 * @returns {{ isPending: import('./pulse.js').Pulse<boolean>, start: function(function(): void): Promise<void> }}
 * @example
 * const tab = createTransition();
 * button.onclick = () => tab.start(() => page.set(2));
 * effect(() => spinner.hidden = !tab.isPending.get());
 */
export function createTransition() {
  const pendingCount = pulse(0);
  let waiters = [];

  const transition = {
    isPending: computed(() => pendingCount.get() > 0),
    _begin() {
      pendingCount.update(n => n + 1);
      let ended = false;
      return () => {
        if (ended) return;
        ended = true;
        pendingCount.update(n => n - 1);
        if (pendingCount.peek() === 0) {
          const settled = waiters;
          waiters = [];
          for (const resolve of settled) resolve();
        }
      };
    },
    /**
     * Run `fn` as a transition. Resolves when the loads it triggered settle.
     * @param {function(): void} fn
     * @returns {Promise<void>}
     */
    start(fn) {
      const previous = activeTransition;
      activeTransition = transition;
      try {
        batch(fn);
      } finally {
        activeTransition = previous;
      }
      if (pendingCount.peek() === 0) return Promise.resolve();
      return new Promise(resolve => waiters.push(resolve));
    }
  };
  return transition;
}

const defaultTransition = createTransition();

/**
 * Run `fn` in the global transition (see createTransition()).
 * @param {function(): void} fn
 * @returns {Promise<void>} Resolves when the loads it triggered settle
 */
export function startTransition(fn) {
  return defaultTransition.start(fn);
}

/**
 * Whether loads started by startTransition() are still pending.
 * @returns {boolean}
 */
export function isTransitionPending() {
  return defaultTransition.isPending.get();
}

// =============================================================================
// Resources
// =============================================================================

/**
 * Read a resource source: pulse, function or plain value.
 * @private
 */
function readSource(source) {
  if (typeof source === 'function') return source();
  if (source && typeof source.get === 'function') return source.get();
  return source;
}

/**
 * Key under which a load is registered for SSR.
 * @private
 */
function ssrKeyFor(key, fetcher, sourceValue, hasSource) {
  if (!hasSource) return key ?? fetcher;
  let suffix;
  try {
    suffix = JSON.stringify(sourceValue);
  } catch {
    suffix = String(sourceValue);
  }
  return `${String(key ?? (fetcher.name || 'resource'))}:${suffix}`;
}

/**
 * Create a resource: async data as reactive state.
 *
 * Signatures:
 * - `createResource(fetcher, options?)`: fetches once (and on refetch()).
 * - `createResource(source, fetcher, options?)`: fetches each time `source`
 *   (pulse, function or value) changes. A `null`, `undefined` or `false`
 *   source means "not ready": nothing is fetched.
 *
 * The fetcher receives the source value and `{ value, refetching, signal }`;
 * `signal` aborts when a newer load starts or the resource is disposed.
 *
 * @template T
 * @param {*} sourceOrFetcher
 * @param {Function|Object} [fetcherOrOptions]
 * @param {Object} [maybeOptions]
 * @param {T} [maybeOptions.initialValue] - Value before the first load resolves (state 'ready')
 * @param {boolean} [maybeOptions.fetchInitial=true] - Set false to keep initialValue without fetching (e.g. hydrated SSR data)
 * @param {string} [maybeOptions.key] - Stable key for SSR (defaults to the fetcher)
 * @param {string} [maybeOptions.name] - Name for debugging
 * @returns {Resource<T>}
 */
export function createResource(sourceOrFetcher, fetcherOrOptions, maybeOptions) {
  const hasSource = typeof fetcherOrOptions === 'function';
  const source = hasSource ? sourceOrFetcher : undefined;
  const fetcher = hasSource ? fetcherOrOptions : sourceOrFetcher;
  const options = (hasSource ? maybeOptions : fetcherOrOptions) || {};

  if (typeof fetcher !== 'function') {
    throw new TypeError('createResource() expects a fetcher function');
  }

  const { initialValue, fetchInitial = true, key } = options;
  const boundary = currentBoundary;

  const value = pulse(initialValue);
  const error = pulse(undefined);
  const state = pulse(initialValue !== undefined ? 'ready' : 'unresolved');
  const loading = computed(() => {
    const s = state.get();
    return s === 'pending' || s === 'refreshing';
  });

  let version = 0;
  let controller = null;
  let release = null; // ends the boundary/transition tracking of the current load
  let lastSource = true;
  let lastPromise = Promise.resolve();
  let disposed = false;
  let hasData = initialValue !== undefined;

  const settleTracking = () => {
    if (release) {
      const fn = release;
      release = null;
      fn();
    }
  };

  const track = () => {
    const transition = activeTransition;
    const keepContent = transition !== null && boundary !== null && boundary._revealed;
    const endBoundary = boundary ? boundary._begin(keepContent) : null;
    const endTransition = transition ? transition._begin() : null;
    return () => {
      if (endBoundary) endBoundary();
      if (endTransition) endTransition();
    };
  };

  const succeed = data => {
    hasData = true;
    batch(() => {
      value.set(data);
      error.set(undefined);
      state.set('ready');
    });
    if (boundary) boundary._clearError(resource);
  };

  const fail = err => {
    batch(() => {
      error.set(err);
      state.set('errored');
    });
    if (boundary) boundary._reportError(resource, err);
  };

  const load = (sourceValue, refetching) => {
    if (disposed) return Promise.resolve(value.peek());
    const current = ++version;
    if (controller) controller.abort();
    settleTracking();
    controller = typeof AbortController === 'function' ? new AbortController() : null;
    lastSource = sourceValue;

    const ssrKey = isSSRMode() ? ssrKeyFor(key, fetcher, sourceValue, hasSource) : undefined;
    if (ssrKey !== undefined && hasCachedAsync(ssrKey)) {
      succeed(getCachedAsync(ssrKey));
      return Promise.resolve(value.peek());
    }

    let result;
    try {
      result = untrack(() => fetcher(sourceValue, {
        value: value.peek(),
        refetching,
        signal: controller ? controller.signal : undefined
      }));
    } catch (err) {
      fail(err);
      return Promise.resolve(undefined);
    }

    if (!isThenable(result)) {
      succeed(result);
      return Promise.resolve(result);
    }

    if (ssrKey !== undefined && isCollectingAsync()) {
      registerAsync(ssrKey, Promise.resolve(result));
    }

    batch(() => {
      error.set(undefined);
      state.set(hasData ? 'refreshing' : 'pending');
    });
    if (boundary) boundary._clearError(resource);
    release = track();

    const promise = Promise.resolve(result).then(
      data => {
        if (current !== version || disposed) return value.peek();
        settleTracking();
        succeed(data);
        return data;
      },
      err => {
        if (current !== version || disposed) return value.peek();
        settleTracking();
        fail(err);
        return undefined;
      }
    );
    lastPromise = promise;
    return promise;
  };

  let stopSource = null;
  const resource = {
    value,
    error,
    state,
    loading,
    /**
     * Read the value (tracked). Same as `value.get()`.
     * @returns {T|undefined}
     */
    read() {
      return value.get();
    },
    /**
     * Load again with the last source value.
     * @returns {Promise<T|undefined>}
     */
    refetch() {
      return load(lastSource, true);
    },
    /**
     * Set the value locally (optimistic update), cancelling the pending load.
     * @param {T|function(T): T} next
     */
    mutate(next) {
      version++;
      if (controller) controller.abort();
      settleTracking();
      succeed(typeof next === 'function' ? next(value.peek()) : next);
    },
    /**
     * Promise of the load in progress (or the last one).
     * @returns {Promise<T|undefined>}
     */
    get promise() {
      return lastPromise;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (stopSource) stopSource();
      if (controller) controller.abort();
      settleTracking();
      if (boundary) boundary._clearError(resource);
    }
  };

  if (hasSource) {
    let first = true;
    stopSource = effect(() => {
      const sourceValue = readSource(source);
      const skipInitial = first && !fetchInitial;
      first = false;
      if (sourceValue === null || sourceValue === undefined || sourceValue === false) {
        untrack(() => {
          version++;
          if (controller) controller.abort();
          settleTracking();
          if (state.peek() === 'pending') state.set('unresolved');
        });
        return;
      }
      if (skipInitial) {
        lastSource = sourceValue;
        return;
      }
      untrack(() => load(sourceValue, false));
    });
  } else if (fetchInitial) {
    load(true, false);
  }

  onCleanup(() => resource.dispose());
  return resource;
}

// =============================================================================
// Suspense boundaries
// =============================================================================

/**
 * Normalize a template result to a list of nodes.
 * @private
 */
function toNodes(dom, result) {
  if (result === null || result === undefined || result === false) return [];
  const list = Array.isArray(result) ? result : [result];
  const nodes = [];
  for (const item of list) {
    if (dom.isNode(item)) nodes.push(item);
    else if (item !== null && item !== undefined && item !== false) nodes.push(dom.createTextNode(String(item)));
  }
  return nodes;
}

/**
 * Suspense boundary: renders `content` once, shows `fallback` while resources
 * created inside it are loading, and `error` (if given) when one fails.
 *
 * Once revealed, loads started inside startTransition() keep the content on
 * screen; other loads show the fallback again.
 *
 * @param {Object} options
 * @param {function(): (Node|Node[]|string)} [options.fallback] - Loading view
 * @param {function(Error, function(): void): (Node|Node[]|string)} [options.error] - Error view, with a retry callback
 * @param {function(): (Node|Node[]|string)} content - Content factory, called once
 * @returns {DocumentFragment} Fragment holding the boundary
 */
export function Suspense(options, content) {
  if (typeof content !== 'function') {
    throw new TypeError('Suspense() expects a content function');
  }
  const { fallback = null, error: errorView = null } = options || {};
  const dom = getAdapter();
  const container = dom.createDocumentFragment();
  const start = dom.createComment('suspense');
  const end = dom.createComment('/suspense');
  dom.appendChild(container, start);
  dom.appendChild(container, end);

  const pending = pulse(0);
  const errors = pulse([]);

  const boundary = {
    _revealed: false,
    _begin(keepContent) {
      if (keepContent) return () => {};
      pending.update(n => n + 1);
      let ended = false;
      return () => {
        if (ended) return;
        ended = true;
        pending.update(n => n - 1);
      };
    },
    _reportError(resource, err) {
      const list = errors.peek().filter(entry => entry.resource !== resource);
      list.push({ resource, error: err });
      errors.set(list);
    },
    _clearError(resource) {
      const list = errors.peek();
      if (list.some(entry => entry.resource === resource)) {
        errors.set(list.filter(entry => entry.resource !== resource));
      }
    }
  };

  // Render the content once, with this boundary collecting its resources
  const previousBoundary = currentBoundary;
  currentBoundary = boundary;
  let contentNodes;
  try {
    contentNodes = toNodes(dom, content());
  } finally {
    currentBoundary = previousBoundary;
  }

  const retry = () => {
    for (const { resource } of errors.peek()) resource.refetch();
  };

  let shownNodes = [];
  let shownView = null;
  let fallbackNodes = null;

  const show = (view, nodes) => {
    if (view === shownView && view !== 'error') return;
    for (const node of shownNodes) dom.removeNode(node);
    shownNodes = nodes;
    shownView = view;
    const fragment = dom.createDocumentFragment();
    for (const node of nodes) dom.appendChild(fragment, node);
    const parent = dom.getParentNode(end);
    if (parent) dom.insertBefore(parent, fragment, end);
  };

  const stop = effect(() => {
    const failures = errors.get();
    const loadingCount = pending.get();
    untrack(() => {
      if (failures.length > 0 && errorView) {
        show('error', toNodes(dom, errorView(failures[0].error, retry)));
      } else if (loadingCount > 0) {
        if (fallbackNodes === null) fallbackNodes = toNodes(dom, fallback ? fallback() : null);
        show('fallback', fallbackNodes);
      } else {
        boundary._revealed = true;
        show('content', contentNodes);
      }
    });
  });
  onCleanup(stop);

  return container;
}

export default {
  createResource,
  Suspense,
  startTransition,
  createTransition,
  isTransitionPending
};
