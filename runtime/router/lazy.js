/**
 * Pulse Router - Lazy Loading
 *
 * Lazy loading utilities for code-split route components
 *
 * @module pulse-js-framework/runtime/router/lazy
 */

import { el } from '../dom.js';
import { loggers } from '../logger.js';
import { createVersionedAsync } from '../async.js';
import { Errors } from '../errors.js';

const log = loggers.router;

/**
 * Render a loaded module: a component function, { default }, or { render }.
 * The same rules on first load and from the cache.
 * @param {*} module
 * @param {Object} ctx - Route context
 * @returns {*}
 */
function renderModule(module, ctx) {
  const Component = module && module.default !== undefined ? module.default : module;
  if (typeof Component === 'function') return Component(ctx);
  if (Component && typeof Component.render === 'function') return Component.render(ctx);
  return Component;
}

/**
 * Lazy load helper for route components
 * Wraps a dynamic import to provide loading states and error handling
 *
 * MEMORY SAFETY: Uses load version tracking to prevent stale promise callbacks
 * from updating containers that are no longer in the DOM (e.g., after navigation).
 *
 * @param {function} importFn - Dynamic import function () => import('./Component.js')
 * @param {Object} options - Lazy loading options
 * @param {function} options.loading - Loading component function
 * @param {function} options.error - Error component function
 * @param {number} options.timeout - Timeout in ms (default: 10000)
 * @param {number} options.delay - Delay before showing loading (default: 200)
 * @returns {function} Lazy route handler
 *
 * @example
 * const routes = {
 *   '/dashboard': lazy(() => import('./Dashboard.js')),
 *   '/settings': lazy(() => import('./Settings.js'), {
 *     loading: () => el('div.spinner', 'Loading...'),
 *     error: (err) => el('div.error', `Failed to load: ${err.message}`),
 *     timeout: 5000
 *   })
 * };
 */
export function lazy(importFn, options = {}) {
  const {
    loading: LoadingComponent = null,
    error: ErrorComponent = null,
    timeout = 10000,
    delay = 200
  } = options;

  // Cache for loaded component
  let cachedComponent = null;
  let loadPromise = null;

  // Use centralized versioned async for race condition handling
  const versionController = createVersionedAsync();

  /**
   * Start (or join) the import and cache the module once loaded.
   * @returns {Promise<*>} The module
   */
  function load() {
    if (!loadPromise) {
      loadPromise = Promise.resolve()
        .then(importFn)
        .then(module => {
          cachedComponent = module;
          return module;
        }, err => {
          loadPromise = null; // Allow retry
          throw err;
        });
    }
    return loadPromise;
  }

  function lazyHandler(ctx) {
    // Return cached component if already loaded
    if (cachedComponent) {
      return renderModule(cachedComponent, ctx);
    }

    // Create container for async loading
    const container = el('div.lazy-route');

    // Start a new versioned load operation
    const loadCtx = versionController.begin();

    // Attach abort method to container for cleanup on navigation
    container._pulseAbortLazyLoad = () => versionController.abort();

    // Start loading if not already
    const modulePromise = load();

    // Delay showing loading state to avoid flash (uses versioned timer)
    if (LoadingComponent && delay > 0) {
      loadCtx.setTimeout(() => {
        if (!cachedComponent && loadCtx.isCurrent()) {
          container.replaceChildren(LoadingComponent());
        }
      }, delay);
    } else if (LoadingComponent) {
      container.replaceChildren(LoadingComponent());
    }

    // Set timeout for loading, cleared as soon as the load settles
    let timeoutTimer = null;
    let timeoutPromise = null;
    if (timeout > 0) {
      timeoutPromise = new Promise((_, reject) => {
        timeoutTimer = setTimeout(() => {
          reject(Errors.lazyTimeout(timeout));
        }, timeout);
      });
    }

    // Race between load and timeout
    const loadWithTimeout = timeoutPromise
      ? Promise.race([modulePromise, timeoutPromise])
      : modulePromise;

    loadWithTimeout
      .finally(() => clearTimeout(timeoutTimer))
      .then(module => {
        // Skip DOM updates if this load attempt is stale (navigation occurred)
        if (loadCtx.isStale()) {
          return;
        }

        const result = renderModule(module, ctx);

        // Replace loading with actual component
        loadCtx.ifCurrent(() => {
          if (result instanceof Node) {
            container.replaceChildren(result);
          }
        });
      })
      .catch(err => {
        // Ignore if this load attempt is stale
        if (loadCtx.isStale()) {
          return;
        }

        if (ErrorComponent) {
          container.replaceChildren(ErrorComponent(err));
        } else {
          log.error('Lazy load error:', err);
          container.replaceChildren(
            el('div.lazy-error', `Failed to load component: ${err.message}`)
          );
        }
      });

    return container;
  }

  // Used by preload(): load without rendering anything
  lazyHandler.load = load;
  return lazyHandler;
}

/**
 * Preload a lazy component without rendering
 * Useful for prefetching on hover or when likely to navigate
 *
 * @param {function} lazyHandler - Lazy handler created with lazy()
 * @returns {Promise} Resolves when component is loaded
 *
 * @example
 * const DashboardLazy = lazy(() => import('./Dashboard.js'));
 * // Preload on link hover
 * link.addEventListener('mouseenter', () => preload(DashboardLazy));
 */
export function preload(lazyHandler) {
  // lazy() handlers load their module without rendering anything
  if (lazyHandler && typeof lazyHandler.load === 'function') {
    return lazyHandler.load();
  }
  // Other async handlers: call them and wait for what they return
  return Promise.resolve(typeof lazyHandler === 'function' ? lazyHandler({}) : lazyHandler);
}
