/**
 * Pulse Store - Global state management
 * @module pulse-js-framework/runtime/store
 *
 * A simple but powerful store that integrates with Pulse reactivity.
 *
 * @example
 * import { createStore, createActions, createGetters } from './store.js';
 *
 * const store = createStore({ count: 0, name: 'App' });
 * const actions = createActions(store, {
 *   increment: (store) => store.count.update(n => n + 1)
 * });
 *
 * actions.increment();
 */

import { pulse, computed, effect, batch, untrack } from './pulse.js';
import { loggers, createLogger } from './logger.js';
import { Errors, createErrorMessage } from './errors.js';
import { DANGEROUS_KEYS } from './security.js';

const log = loggers.store;

/**
 * Maximum nesting depth for nested objects to prevent abuse
 * @type {number}
 */
const MAX_NESTING_DEPTH = 10;

/**
 * @typedef {Object} StoreOptions
 * @property {boolean} [persist=false] - Persist state to localStorage
 * @property {string} [storageKey='pulse-store'] - Key for localStorage persistence
 */

/**
 * @typedef {Object} Store
 * @property {function(): Object} $getState - Get current state snapshot
 * @property {function(Object): void} $setState - Update multiple values at once
 * @property {function(): void} $reset - Reset to initial state
 * @property {function(function): function} $subscribe - Subscribe to state changes
 * @property {Object.<string, Pulse>} $pulses - Access underlying pulse objects
 */

/**
 * @typedef {Object} ModuleDef
 * @property {Object} [state] - Initial module state
 * @property {Object.<string, function>} [actions] - Module actions
 * @property {Object.<string, function>} [getters] - Module getters
 */

/**
 * @typedef {function(Store): Store} StorePlugin
 */

// DANGEROUS_KEYS imported from security.js (single source of truth — 16 entries)

/**
 * Invalid value types that cannot be stored in state
 * @type {Set<string>}
 */
const INVALID_TYPES = new Set(['function', 'symbol']);

/**
 * Store methods: state keys with these names would hide them
 * @type {Set<string>}
 */
const STORE_METHODS = new Set(['$getState', '$setState', '$reset', '$subscribe', '$pulses']);

/**
 * Whether a value is a plain object (literal or Object.create(null)), the
 * only objects split into nested pulses: a Date, Map or class instance
 * stays one value.
 * @private
 * @param {*} value
 * @returns {boolean}
 */
function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// ============================================================================
// Validation Cache - Optimized O(1) for unchanged values
// ============================================================================

/**
 * Cache for validated objects - maps object to its validation timestamp
 * Uses WeakMap to allow garbage collection of unreferenced objects
 * @type {WeakMap<Object, {keys: string[], values: any[]}>}
 */
let _validationCache = new WeakMap();

/**
 * Check shallow equality between cached and current object
 * @private
 * @param {Object} obj - Current object
 * @param {{keys: string[], values: any[]}} cached - Cached structure
 * @returns {boolean} True if object structure is unchanged
 */
function _shallowEqual(obj, cached) {
  const keys = Object.keys(obj);
  if (keys.length !== cached.keys.length) return false;

  for (let i = 0; i < keys.length; i++) {
    if (keys[i] !== cached.keys[i]) return false;
    if (obj[keys[i]] !== cached.values[i]) return false;
  }
  return true;
}

/**
 * Cache an object's structure for future shallow equality checks
 * @private
 * @param {Object} obj - Object to cache
 */
function _cacheObject(obj) {
  const keys = Object.keys(obj);
  const values = keys.map(k => obj[k]);
  _validationCache.set(obj, { keys, values });
}

/**
 * Clear validation cache (for testing)
 * @returns {void}
 */
export function clearValidationCache() {
  _validationCache = new WeakMap();
}

/**
 * Validate state values with shallow equality caching
 * O(1) for unchanged objects, O(m) for changed subtrees
 *
 * @private
 * @param {*} value - Value to validate
 * @param {string} path - Current path for error messages
 * @param {WeakSet} seen - Set of objects already visited (for circular detection)
 * @param {boolean} [useCache=true] - Whether to use validation cache
 * @throws {TypeError} If value contains invalid types or circular references
 */
function validateStateValue(value, path = 'state', seen = new WeakSet(), useCache = true) {
  const valueType = typeof value;

  // Check for invalid types
  if (INVALID_TYPES.has(valueType)) {
    throw Errors.invalidStoreValue(valueType);
  }

  // Check objects for circular references and nested invalid types
  if (value !== null && valueType === 'object') {
    // Check for circular reference
    // `seen` holds the objects on the current path only: the same object
    // under two keys is shared, not circular
    if (seen.has(value)) {
      const error = new TypeError(
        createErrorMessage({
          code: 'STORE_TYPE_ERROR',
          message: `Circular reference detected at "${path}".`,
          context: 'State must not contain circular references for persistence.',
          suggestion: 'Remove the circular reference or exclude this value from the store.'
        })
      );
      throw error;
    }
    seen.add(value);
    try {
      // Optimization: an object whose own values did not change only needs
      // its nested objects checked (they may have been mutated)
      if (useCache && !Array.isArray(value)) {
        const cached = _validationCache.get(value);
        if (cached && _shallowEqual(value, cached)) {
          for (let i = 0; i < cached.values.length; i++) {
            const val = cached.values[i];
            if (val !== null && typeof val === 'object') {
              validateStateValue(val, `${path}.${cached.keys[i]}`, seen, useCache);
            }
          }
          return;
        }
      }

      // Validate array elements
      if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) {
          validateStateValue(value[i], `${path}[${i}]`, seen, useCache);
        }
      } else {
        // Validate object properties
        for (const [key, val] of Object.entries(value)) {
          validateStateValue(val, `${path}.${key}`, seen, useCache);
        }
        // Cache this object for future shallow equality checks
        if (useCache) {
          _cacheObject(value);
        }
      }
    } finally {
      seen.delete(value);
    }
  }
}

/**
 * Recursively sanitize a value, removing dangerous keys from nested objects.
 * @private
 * @param {*} value - Value to sanitize
 * @param {number} depth - Current nesting depth
 * @returns {*} Sanitized value
 */
function sanitizeValue(value, depth = 0) {
  // Prevent deep nesting attacks
  if (depth > MAX_NESTING_DEPTH) {
    log.warn('Maximum nesting depth exceeded in persisted state');
    return null;
  }

  if (value === null || typeof value !== 'object') {
    return value;
  }

  if (Array.isArray(value)) {
    // Recursively sanitize array elements
    return value.map(item => sanitizeValue(item, depth + 1));
  }

  // Sanitize object
  const result = {};
  for (const [key, val] of Object.entries(value)) {
    // Block dangerous keys at every nesting level
    if (DANGEROUS_KEYS.has(key)) {
      log.warn(`Blocked dangerous key in persisted state: "${key}"`);
      continue;
    }
    result[key] = sanitizeValue(val, depth + 1);
  }
  return result;
}

/**
 * Safely deserialize persisted state, preventing prototype pollution
 * and property injection attacks.
 *
 * SECURITY: Validates at every nesting level including arrays.
 * - Blocks __proto__, constructor, prototype keys
 * - Enforces maximum nesting depth
 * - Only allows keys defined in schema
 *
 * @private
 * @param {Object} savedState - The parsed JSON state
 * @param {Object} schema - The initial state defining allowed keys
 * @returns {Object} Sanitized state object
 */
function safeDeserialize(savedState, schema) {
  if (typeof savedState !== 'object' || savedState === null || Array.isArray(savedState)) {
    return {};
  }

  const result = {};
  for (const [key, value] of Object.entries(savedState)) {
    // Block dangerous keys that could pollute prototypes
    if (DANGEROUS_KEYS.has(key)) {
      log.warn(`Blocked dangerous key in persisted state: "${key}"`);
      continue;
    }

    // Only allow keys that exist in the schema (own keys, not 'toString')
    if (!Object.prototype.hasOwnProperty.call(schema, key)) {
      continue;
    }

    const expected = schema[key];

    // A nested object keeps its shape: saved keys over the schema defaults,
    // so keys added to the app since the save still exist
    if (isPlainObject(expected)) {
      if (isPlainObject(value)) {
        result[key] = { ...expected, ...safeDeserialize(value, expected) };
      }
      // Anything else where an object is expected is dropped
      continue;
    }

    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      // Object saved where the schema has no object: sanitize it
      result[key] = sanitizeValue(value, 0);
    } else if (Array.isArray(value)) {
      // Sanitize arrays to remove dangerous keys from nested objects
      result[key] = sanitizeValue(value, 0);
    } else {
      result[key] = value;
    }
  }

  return result;
}

/**
 * Create a global store with reactive state properties.
 * @template T
 * @param {T} [initialState={}] - Initial state object
 * @param {StoreOptions} [options={}] - Store configuration
 * @returns {T & Store} Store with reactive properties and helper methods
 * @example
 * // Basic store
 * const store = createStore({ count: 0, user: null });
 * store.count.get(); // 0
 * store.count.set(5);
 *
 * // With persistence
 * const store = createStore(
 *   { theme: 'dark', lang: 'en' },
 *   { persist: true, storageKey: 'app-settings' }
 * );
 *
 * // Batch updates
 * store.$setState({ theme: 'light', lang: 'fr' });
 */
export function createStore(initialState = {}, options = {}) {
  const { persist = false, storageKey = 'pulse-store' } = options;
  const canPersist = persist && typeof localStorage !== 'undefined';

  // Validate initial state
  validateStateValue(initialState, 'initialState');

  // Load persisted state if enabled
  let state = initialState;
  if (canPersist) {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        const sanitized = safeDeserialize(parsed, initialState);
        state = { ...initialState, ...sanitized };
      }
    } catch (e) {
      log.warn('Failed to load persisted state:', e);
    }
  }

  // Every pulse of the store, by full key ('count', 'user', 'user.name')
  /** @type {Object.<string, Pulse>} */
  const pulses = {};
  const store = {};
  // Top-level state keys: what snapshots, persistence and reset cover
  const topKeys = [];
  // Raw set of each pulse (without the parent/child syncing below)
  const rawSets = new Map();
  // fullKey -> { parentKey, name } for nested pulses
  const parents = new Map();
  // fullKey -> child names, for nested objects
  const containers = new Map();

  /**
   * Set a pulse and its nested pulses, without syncing upwards
   * @private
   */
  function setDown(fullKey, value) {
    rawSets.get(fullKey)(value);
    const children = containers.get(fullKey);
    if (children) {
      const obj = isPlainObject(value) ? value : null;
      for (const name of children) {
        setDown(`${fullKey}.${name}`, obj ? obj[name] : undefined);
      }
    }
  }

  /**
   * After a nested pulse changed, give its parents a new object with it
   * @private
   */
  function setUp(fullKey, value) {
    const link = parents.get(fullKey);
    if (!link) return;
    const parentPulse = pulses[link.parentKey];
    const current = parentPulse.peek();
    if (isPlainObject(current) && current[link.name] === value) return;
    const next = { ...(isPlainObject(current) ? current : {}), [link.name]: value };
    rawSets.get(link.parentKey)(next);
    setUp(link.parentKey, next);
  }

  /**
   * Register a pulse. Its set() keeps the tree consistent: setting a nested
   * object updates its children, setting a child updates its parents.
   * @private
   */
  function register(fullKey, p) {
    pulses[fullKey] = p;
    const rawSet = p.set.bind(p);
    rawSets.set(fullKey, rawSet);
    p.set = (value) => {
      batch(() => {
        setDown(fullKey, value);
        setUp(fullKey, value);
      });
    };
    return p;
  }

  /**
   * Create a pulse for a state value, handling nested objects
   * @private
   * @param {string} key - Full state key
   * @param {*} value - Initial value
   * @param {number} [depth=0] - Current nesting depth
   * @param {*} [shape=value] - Initial-state value: it decides the store's
   *   shape, whatever was persisted
   * @returns {Pulse|Object} Pulse or nested object of pulses
   */
  function createPulse(key, value, depth = 0, shape = value) {
    // Prevent excessive nesting depth
    if (depth > MAX_NESTING_DEPTH) {
      log.warn(`Max nesting depth (${MAX_NESTING_DEPTH}) exceeded for key: "${key}". Flattening to single pulse.`);
      return register(key, pulse(value));
    }

    if (isPlainObject(value) && isPlainObject(shape)) {
      // A pulse for the nested object itself (for $setState and snapshots)
      register(key, pulse(value));

      // And nested pulses for its properties
      const nested = {};
      const children = [];
      for (const [k, v] of Object.entries(value)) {
        if (isIgnoredKey(`${key}.${k}`, k)) continue;
        children.push(k);
        parents.set(`${key}.${k}`, { parentKey: key, name: k });
        nested[k] = createPulse(`${key}.${k}`, v, depth + 1, shape[k]);
      }
      containers.set(key, children);
      return nested;
    }

    return register(key, pulse(value));
  }

  // Initialize state
  for (const [key, value] of Object.entries(state)) {
    if (isIgnoredKey(key, key)) continue;
    topKeys.push(key);
    store[key] = createPulse(key, value, 0, initialState[key]);
  }

  /**
   * Whether a state key is dropped: dangerous ('__proto__') or, at the top
   * level, the name of a store method ('$reset')
   * @private
   */
  function isIgnoredKey(fullKey, name) {
    if (!DANGEROUS_KEYS.has(name) && (fullKey !== name || !STORE_METHODS.has(name))) return false;
    log.warn(`Ignored state key "${fullKey}" (dangerous or reserved)`);
    return true;
  }

  /**
   * Snapshot of the top-level state; nested objects come from their pulse,
   * kept in step with the nested pulses
   * @private
   */
  function snapshot(read) {
    const result = {};
    for (const key of topKeys) {
      result[key] = read(pulses[key]);
    }
    return result;
  }

  // Persist state changes
  if (canPersist) {
    effect(() => {
      const data = snapshot(p => p.get());
      try {
        localStorage.setItem(storageKey, JSON.stringify(data));
      } catch (e) {
        log.warn('Failed to persist state:', e);
      }
    });
  }

  /**
   * Get a snapshot of the current state (without tracking)
   * @returns {Object} Plain object with current values
   */
  function getState() {
    return snapshot(p => p.peek());
  }

  /**
   * Set multiple values at once (batched)
   * Supports both top-level and nested object updates
   *
   * Validation: Uses cached shallow equality to validate updates efficiently.
   *
   * A nested object is replaced: its pulses for keys the new object lacks
   * become undefined.
   *
   * @param {Object} updates - Key-value pairs to update
   * @returns {void}
   * @throws {TypeError} If updates contain invalid types (functions, symbols, circular refs)
   * @example
   * // Top-level update
   * store.$setState({ count: 5 });
   *
   * // Nested object update
   * store.$setState({ user: { name: 'Jane', age: 25 } });
   */
  function setState(updates) {
    // Validate updates before applying (uses cached validation for efficiency)
    validateStateValue(updates, '$setState', new WeakSet(), true);

    batch(() => {
      for (const [key, value] of Object.entries(updates)) {
        // Own keys only: 'constructor' or 'toString' are not state
        if (Object.prototype.hasOwnProperty.call(pulses, key)) {
          pulses[key].set(value);
        } else {
          log.warn(`$setState: unknown state key "${key}" ignored`);
        }
      }
    });
  }

  /**
   * Reset state to initial values (nested values included)
   * @returns {void}
   */
  function reset() {
    batch(() => {
      for (const key of topKeys) {
        if (Object.prototype.hasOwnProperty.call(initialState, key)) {
          pulses[key].set(initialState[key]);
        }
      }
    });
  }

  /**
   * Subscribe to all state changes. The callback runs now and after each
   * change; what it reads is not tracked.
   * @param {function(Object): void} callback - Called with current state on each change
   * @returns {function(): void} Unsubscribe function
   */
  function subscribe(callback) {
    return effect(() => {
      const current = snapshot(p => p.get());
      untrack(() => callback(current));
    });
  }

  // Attach methods to store
  store.$getState = getState;
  store.$setState = setState;
  store.$reset = reset;
  store.$subscribe = subscribe;
  store.$pulses = pulses;

  return store;
}

/**
 * Create bound actions that can modify the store.
 * Actions receive the store as their first argument.
 * @template T
 * @param {Store} store - The store to bind actions to
 * @param {Object.<string, function(Store, ...any): any>} actions - Action definitions
 * @returns {Object.<string, function(...any): any>} Bound action functions
 * @example
 * const store = createStore({ count: 0 });
 *
 * const actions = createActions(store, {
 *   increment: (store) => store.count.update(n => n + 1),
 *   decrement: (store) => store.count.update(n => n - 1),
 *   add: (store, amount) => store.count.update(n => n + amount)
 * });
 *
 * actions.increment();
 * actions.add(10);
 */
export function createActions(store, actions) {
  const boundActions = {};

  for (const [name, action] of Object.entries(actions)) {
    boundActions[name] = (...args) => {
      return action(store, ...args);
    };
  }

  return boundActions;
}

/**
 * Create computed getters for the store.
 * Getters are memoized and update automatically when dependencies change.
 * @param {Store} store - The store to create getters for
 * @param {Object.<string, function(Store): any>} getters - Getter definitions
 * @returns {Object.<string, Pulse>} Object of computed pulses
 * @example
 * const store = createStore({ items: [], filter: '' });
 *
 * const getters = createGetters(store, {
 *   filteredItems: (store) => {
 *     const items = store.items.get();
 *     const filter = store.filter.get();
 *     return items.filter(i => i.includes(filter));
 *   },
 *   itemCount: (store) => store.items.get().length
 * });
 *
 * getters.filteredItems.get(); // Computed value
 */
export function createGetters(store, getters) {
  const boundGetters = {};

  for (const [name, getter] of Object.entries(getters)) {
    boundGetters[name] = computed(() => getter(store));
  }

  return boundGetters;
}

/**
 * Combine multiple stores into a single object.
 * Each store is namespaced under its key.
 * @param {Object.<string, Store>} stores - Stores to combine
 * @returns {Object.<string, Store>} Combined stores object
 * @example
 * const userStore = createStore({ name: '', email: '' });
 * const settingsStore = createStore({ theme: 'dark' });
 *
 * const rootStore = combineStores({
 *   user: userStore,
 *   settings: settingsStore
 * });
 *
 * rootStore.user.name.get();
 * rootStore.settings.theme.set('light');
 */
export function combineStores(stores) {
  const combined = {};

  for (const [namespace, store] of Object.entries(stores)) {
    combined[namespace] = store;
  }

  return combined;
}

/**
 * Create a module-based store similar to Vuex modules.
 * Each module has its own state, actions, and getters.
 * @param {Object.<string, ModuleDef>} modules - Module definitions
 * @returns {Object} Root store with namespaced modules
 * @example
 * const store = createModuleStore({
 *   user: {
 *     state: { name: '', loggedIn: false },
 *     actions: {
 *       login: (store, name) => {
 *         store.name.set(name);
 *         store.loggedIn.set(true);
 *       }
 *     },
 *     getters: {
 *       displayName: (store) => store.loggedIn.get() ? store.name.get() : 'Guest'
 *     }
 *   },
 *   cart: {
 *     state: { items: [] },
 *     actions: {
 *       addItem: (store, item) => store.items.update(arr => [...arr, item])
 *     }
 *   }
 * });
 *
 * store.user.login('John');
 * store.cart.addItem({ id: 1, name: 'Product' });
 * store.$getState(); // { user: {...}, cart: {...} }
 */
export function createModuleStore(modules) {
  const stores = {};
  const rootStore = {};

  for (const [name, module] of Object.entries(modules)) {
    const { state = {}, actions = {}, getters = {} } = module;

    // Actions and getters get the whole module (state, actions, getters),
    // so an action can call another action or read a getter
    const moduleStore = { ...createStore(state) };
    Object.assign(moduleStore, createActions(moduleStore, actions));
    Object.assign(moduleStore, createGetters(moduleStore, getters));

    stores[name] = moduleStore;

    // Also expose at root level
    rootStore[name] = stores[name];
  }

  /**
   * Get combined state from all modules
   * @returns {Object} State from all modules
   */
  rootStore.$getState = () => {
    const state = {};
    for (const [name, store] of Object.entries(stores)) {
      state[name] = store.$getState();
    }
    return state;
  };

  /**
   * Reset all modules to initial state
   * @returns {void}
   */
  rootStore.$reset = () => {
    for (const store of Object.values(stores)) {
      store.$reset();
    }
  };

  return rootStore;
}

/**
 * Apply a plugin to a store.
 * Plugins can extend store functionality.
 * @param {Store} store - The store to enhance
 * @param {StorePlugin} plugin - Plugin function
 * @returns {Store} Enhanced store
 * @example
 * const store = createStore({ count: 0 });
 * usePlugin(store, loggerPlugin);
 * usePlugin(store, historyPlugin);
 */
export function usePlugin(store, plugin) {
  return plugin(store);
}

/**
 * Logger plugin - logs all state changes to console.
 * Useful for debugging store updates.
 * @param {Store} store - The store to add logging to
 * @returns {Store} Store with logging enabled
 * @example
 * const store = createStore({ count: 0 });
 * usePlugin(store, loggerPlugin);
 *
 * store.$setState({ count: 5 });
 * // Console: [Store:Update] State Change
 * //   Previous: { count: 0 }
 * //   Updates: { count: 5 }
 * //   Next: { count: 5 }
 */
export function loggerPlugin(store) {
  const originalSetState = store.$setState;
  const pluginLog = createLogger('Store:Update');

  store.$setState = (updates) => {
    pluginLog.group('State Change');
    pluginLog.debug('Previous:', store.$getState());
    pluginLog.debug('Updates:', updates);
    originalSetState(updates);
    pluginLog.debug('Next:', store.$getState());
    pluginLog.groupEnd();
  };

  return store;
}

/**
 * History plugin - enables undo/redo functionality.
 * Tracks state changes and allows reverting to previous states.
 * @param {Store} store - The store to add history to
 * @param {number} [maxHistory=50] - Maximum number of history states to keep
 * @returns {Store & {$undo: function, $redo: function, $canUndo: function, $canRedo: function}} Store with history methods
 * @example
 * const store = createStore({ count: 0 });
 * usePlugin(store, (s) => historyPlugin(s, 100));
 *
 * store.$setState({ count: 1 });
 * store.$setState({ count: 2 });
 *
 * store.$canUndo(); // true
 * store.$undo();    // count = 1
 * store.$redo();    // count = 2
 */
export function historyPlugin(store, maxHistory = 50) {
  /** @type {Array<Object>} */
  const history = [store.$getState()];
  /** @type {number} */
  let currentIndex = 0;

  const originalSetState = store.$setState;

  store.$setState = (updates) => {
    // Apply first: an invalid update throws and must not drop the redo states
    originalSetState(updates);

    // Remove any future states if we're not at the end
    if (currentIndex < history.length - 1) {
      history.splice(currentIndex + 1);
    }

    // Add new state to history
    history.push(store.$getState());
    if (history.length > maxHistory) {
      history.shift();
    } else {
      currentIndex++;
    }
  };

  /**
   * Undo the last state change
   * @returns {void}
   */
  store.$undo = () => {
    if (currentIndex > 0) {
      currentIndex--;
      const state = history[currentIndex];
      batch(() => {
        for (const [key, value] of Object.entries(state)) {
          if (store.$pulses[key]) {
            store.$pulses[key].set(value);
          }
        }
      });
    }
  };

  /**
   * Redo a previously undone state change
   * @returns {void}
   */
  store.$redo = () => {
    if (currentIndex < history.length - 1) {
      currentIndex++;
      const state = history[currentIndex];
      batch(() => {
        for (const [key, value] of Object.entries(state)) {
          if (store.$pulses[key]) {
            store.$pulses[key].set(value);
          }
        }
      });
    }
  };

  /**
   * Check if undo is available
   * @returns {boolean} True if there are states to undo
   */
  store.$canUndo = () => currentIndex > 0;

  /**
   * Check if redo is available
   * @returns {boolean} True if there are states to redo
   */
  store.$canRedo = () => currentIndex < history.length - 1;

  return store;
}

export default {
  createStore,
  createActions,
  createGetters,
  combineStores,
  createModuleStore,
  usePlugin,
  loggerPlugin,
  historyPlugin,
  clearValidationCache
};
