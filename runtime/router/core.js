/**
 * Pulse Router - Core
 *
 * Core router implementation with RouteTrie, createRouter, and main router logic
 *
 * @module pulse-js-framework/runtime/router/core
 */

import { pulse, effect, batch, untrack } from '../pulse.js';
import { el } from '../dom.js';
import { loggers } from '../logger.js';
import { Errors } from '../errors.js';
import { parsePattern, normalizeRoute, matchRoute, parseQuery, buildQueryString, safeDecode, splitPath, isPathWithin } from './utils.js';
import { createMiddlewareRunner } from './guards.js';
import { createScrollManager, handleScroll, back, forward, go } from './history.js';

const log = loggers.router;

/** Most redirects one navigation may follow (redirect routes and guards) */
const MAX_REDIRECTS = 10;

/** navigate() option set by start(): keep the URL as loaded, restore scroll */
const INITIAL_NAVIGATION = Symbol('pulse.router.initial');

/**
 * History entry a router sent the browser back to, after blocking a
 * back/forward. Shared by every router of the page, so none of them takes
 * the undo for a user navigation (two blocking routers would otherwise undo
 * each other forever). One event object reaches every listener: it is
 * remembered. Only the next popstate can be the undo.
 */
let pendingUndoIndex = null;
const undoPopStateEvents = new WeakSet();

/**
 * Whether a popstate event is one of our undos, to be ignored
 * @param {Event} event
 * @returns {boolean}
 */
function isUndoPopState(event) {
  if (event && typeof event === 'object' && undoPopStateEvents.has(event)) return true;
  if (pendingUndoIndex === null) return false;
  const expected = pendingUndoIndex;
  pendingUndoIndex = null;
  if (event?.state?.__pulseIdx === expected) {
    undoPopStateEvents.add(event);
    return true;
  }
  return false;
}

/**
 * Render what a route handler or async component gave: a node, a component
 * function, a module ({ default }) or an object with render().
 * @param {*} component
 * @param {Object} ctx - Route context
 * @returns {*} Usually a Node
 */
function renderComponent(component, ctx) {
  let value = component;
  const isNode = typeof Node !== 'undefined' && value instanceof Node;
  if (!isNode && value && typeof value === 'object' && 'default' in value) {
    value = value.default;
  }
  if (typeof value === 'function') return value(ctx);
  if (value && typeof value === 'object' && typeof value.render === 'function'
    && !(typeof Node !== 'undefined' && value instanceof Node)) {
    return value.render(ctx);
  }
  return value;
}

/**
 * Radix Trie for efficient route matching
 * Provides O(path length) lookup instead of O(routes count)
 */
class RouteTrie {
  constructor() {
    this.root = { children: new Map(), route: null, paramName: null, isWildcard: false };
  }

  /**
   * Insert a route into the trie
   */
  insert(pattern, route) {
    const segments = pattern === '/' ? [''] : pattern.split('/').filter(Boolean);
    let node = this.root;

    for (const segment of segments) {
      let key;
      let paramName = null;
      let isWildcard = false;

      if (segment.startsWith(':')) {
        // Dynamic segment - :param
        key = ':';
        paramName = segment.slice(1);
      } else if (segment.startsWith('*')) {
        // Wildcard segment - *path
        key = '*';
        paramName = segment.slice(1) || 'wildcard';
        isWildcard = true;
      } else {
        // Static segment
        key = segment;
      }

      if (!node.children.has(key)) {
        node.children.set(key, {
          children: new Map(),
          route: null,
          paramName,
          isWildcard
        });
      }
      node = node.children.get(key);
    }

    node.route = route;
  }

  /**
   * Find a matching route for a path
   */
  find(path) {
    const segments = path === '/' ? [''] : path.split('/').filter(Boolean);
    return this._findRecursive(this.root, segments, 0, {});
  }

  _findRecursive(node, segments, index, params) {
    // End of path
    if (index === segments.length) {
      if (node.route) {
        return { route: node.route, params };
      }
      return null;
    }

    const segment = segments[index];

    // Try static match first (most specific)
    if (node.children.has(segment)) {
      const result = this._findRecursive(node.children.get(segment), segments, index + 1, params);
      if (result) return result;
    }

    // Try dynamic param match
    if (node.children.has(':')) {
      const paramNode = node.children.get(':');
      const newParams = { ...params, [paramNode.paramName]: safeDecode(segment) };
      const result = this._findRecursive(paramNode, segments, index + 1, newParams);
      if (result) return result;
    }

    // Try wildcard match (catches all remaining segments)
    if (node.children.has('*')) {
      const wildcardNode = node.children.get('*');
      if (!wildcardNode.route) return null;
      const remaining = segments.slice(index).map(safeDecode).join('/');
      return {
        route: wildcardNode.route,
        params: { ...params, [wildcardNode.paramName]: remaining }
      };
    }

    return null;
  }
}

// Issue #66: Active router instance for standalone lifecycle exports
let _activeRouter = null;

/**
 * Create a router instance
 */
export function createRouter(options = {}) {
  const {
    routes = {},
    mode = 'history', // 'history' or 'hash'
    base: rawBase = '',
    scrollBehavior = null, // Function to control scroll restoration
    middleware: initialMiddleware = [], // Middleware functions
    persistScroll = false, // Persist scroll positions to sessionStorage
    persistScrollKey = 'pulse-router-scroll', // Storage key for scroll persistence
    parseQueryTypes = false, // Parse typed query params (numbers, booleans)
    transition = null, // CSS transition config { enterClass, enterActiveClass, leaveClass, leaveActiveClass, duration }
    viewTransitions = false // View Transitions API: true or { types, respectReducedMotion }
  } = options;

  // Base without its trailing slash: '/app/' and '/app' are the same base
  const base = rawBase && rawBase !== '/' ? String(rawBase).replace(/\/+$/, '') : '';

  // View Transitions API config (document.startViewTransition)
  const viewTransitionConfig = viewTransitions ? {
    types: typeof viewTransitions === 'object' ? (viewTransitions.types ?? null) : null,
    respectReducedMotion: typeof viewTransitions === 'object'
      ? viewTransitions.respectReducedMotion !== false
      : true
  } : null;

  // Validate transition duration to prevent DoS (max 10s)
  const transitionConfig = transition ? {
    enterClass: transition.enterClass || 'route-enter',
    enterActiveClass: transition.enterActiveClass || 'route-enter-active',
    leaveClass: transition.leaveClass || 'route-leave',
    leaveActiveClass: transition.leaveActiveClass || 'route-leave-active',
    duration: Math.min(Math.max(transition.duration || 300, 0), 10000)
  } : null;

  // Middleware array (mutable for dynamic registration)
  const middleware = [...initialMiddleware];

  // Reactive state
  const currentPath = pulse(getPath());
  const currentRoute = pulse(null);
  const currentParams = pulse({});
  const currentQuery = pulse({});
  const currentMeta = pulse({});
  const isLoading = pulse(false);
  const routeError = pulse(null);
  const activeViewTransition = pulse(null);

  // Position in the session history, to tell back from forward navigations
  let historyIndex = 0;
  // True while a view transition update callback renders the new route
  let renderingInViewTransition = false;
  // Pending async route component render (awaited by view transitions)
  let pendingRender = null;
  // Id of the latest navigation: an older one stops at its next await
  let navigationId = 0;
  // router.loading is on while guards run or an async component loads
  let navLoading = false;
  let renderLoading = false;
  // Initial navigation started by start()
  let readyPromise = null;

  // Route error handler (configurable)
  let onRouteError = options.onRouteError || null;

  // Scroll manager
  const scrollManager = createScrollManager({ persist: persistScroll, persistKey: persistScrollKey });

  // Route trie for O(path length) lookups
  const routeTrie = new RouteTrie();

  // Compile routes (supports nested routes)
  const compiledRoutes = [];

  function compileRoutes(routeConfig, parentPath = '', parentLayout = null) {
    for (const [pattern, config] of Object.entries(routeConfig)) {
      const normalized = normalizeRoute(pattern, config);

      // Issue #71: Route groups — key starting with _ and group: true
      // Group children get NO URL prefix from the group key
      if (normalized.group && normalized.children) {
        const groupLayout = normalized.layout || parentLayout;
        compileRoutes(normalized.children, parentPath, groupLayout);
        continue;
      }

      const fullPattern = parentPath + pattern;

      // Inherit layout from parent group if not specified
      const routeLayout = normalized.layout || parentLayout;

      const route = {
        ...normalized,
        pattern: fullPattern,
        layout: routeLayout,
        ...parsePattern(fullPattern)
      };

      compiledRoutes.push(route);

      // Insert into trie for fast lookup
      routeTrie.insert(fullPattern, route);

      // Issue #68: Route aliases — the alias route is already in the trie at its own path
      // (e.g., '/fake' with alias: '/real'). The navigate() function resolves
      // aliases by following the alias chain to find the target handler.

      // Compile children (nested routes)
      if (normalized.children) {
        compileRoutes(normalized.children, fullPattern, routeLayout);
      }
    }
  }

  compileRoutes(routes);

  // Hooks
  const beforeHooks = [];
  const resolveHooks = [];
  const afterHooks = [];

  // Issue #66: Route lifecycle hooks (per-route, registered by components)
  const beforeLeaveHooks = new Map(); // path → [callbacks]
  const afterEnterHooks = new Map();  // path → [callbacks]

  // Issue #72: Loading change listeners
  const loadingListeners = [];

  /**
   * Get current path based on mode
   */
  function getPath() {
    return getLocation().path;
  }

  /**
   * Current location split into path, query string and hash, in either mode.
   * In hash mode the query lives in the hash: '#/search?q=x'.
   * @returns {{path: string, search: string, hash: string}}
   */
  function getLocation() {
    if (mode === 'hash') {
      const { path, search, hash } = splitPath(window.location.hash.slice(1) || '/');
      return { path: path.startsWith('/') ? path : '/' + path, search, hash };
    }
    let path = window.location.pathname || '/';
    if (base && (path === base || path.startsWith(base + '/'))) {
      path = path.slice(base.length) || '/';
    }
    return { path, search: window.location.search || '', hash: window.location.hash || '' };
  }

  function setNavLoading(value) {
    navLoading = value;
    isLoading.set(navLoading || renderLoading);
  }

  function setRenderLoading(value) {
    renderLoading = value;
    isLoading.set(navLoading || renderLoading);
  }

  /**
   * Find matching route using trie for O(path length) lookup
   */
  function findRoute(path) {
    // Use trie for efficient lookup
    const result = routeTrie.find(path);
    if (result && result.route) {
      // Routes sharing a trie node can name their params differently
      // ('/users/:id' and '/users/:userId/edit'): name them from the route
      const { route } = result;
      if (route.paramNames && route.paramNames.length > 0 && route.regex) {
        const normalized = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
        const m = route.regex.exec(normalized);
        if (m) {
          const params = {};
          route.paramNames.forEach((name, i) => {
            params[name] = safeDecode(m[i + 1] ?? '');
          });
          return { route, params };
        }
      }
      return result;
    }

    // Fallback to catch-all route if exists
    for (const route of compiledRoutes) {
      if (route.pattern === '*') {
        return { route, params: {} };
      }
    }

    return null;
  }

  /**
   * Find a route, following alias chains (with loop protection)
   * @param {string} path - Path without query or hash
   */
  function resolveMatch(path) {
    let match = findRoute(path);
    // Issue #68: Resolve alias — follow alias chain (with loop protection)
    const visited = new Set();
    while (match?.route?.alias && !visited.has(match.route.pattern)) {
      visited.add(match.route.pattern);
      const aliasMatch = findRoute(match.route.alias);
      if (!aliasMatch) break;
      match = aliasMatch;
    }
    return match;
  }

  /**
   * Whether a navigation has guards to run (and so must wait for them)
   */
  function hasGuards(match, leavePath) {
    return middleware.length > 0 || beforeHooks.length > 0 || resolveHooks.length > 0
      || Boolean(match?.route?.beforeEnter)
      || (beforeLeaveHooks.get(leavePath)?.length ?? 0) > 0;
  }

  /**
   * Run beforeLeave hooks, middleware, beforeEach, beforeEnter and
   * beforeResolve, in that order. Stops as soon as a newer navigation starts.
   * @returns {Promise<{ok: boolean, redirect?: string, options?: Object}>}
   */
  async function runGuards(to, from, match, isCurrent, redirectOptions) {
    // Issue #66: beforeLeave hooks of the current route
    const leaveCallbacks = beforeLeaveHooks.get(from.path);
    if (leaveCallbacks && leaveCallbacks.length > 0) {
      for (const cb of [...leaveCallbacks]) {
        const result = await cb(to, from);
        if (!isCurrent() || result === false) return { ok: false };
      }
    }

    if (middleware.length > 0) {
      const runMiddleware = createMiddlewareRunner(middleware);
      const result = await runMiddleware({ to, from });
      if (!isCurrent() || result.aborted) return { ok: false };
      if (result.redirectPath) return { ok: false, redirect: result.redirectPath, options: redirectOptions };
      // Merge middleware meta into this navigation's meta
      Object.assign(to.meta, result.meta);
    }

    const guards = [...beforeHooks];
    if (match?.route?.beforeEnter) guards.push(match.route.beforeEnter);
    guards.push(...resolveHooks);
    for (const guard of guards) {
      const result = await guard(to, from);
      if (!isCurrent() || result === false) return { ok: false };
      if (typeof result === 'string') return { ok: false, redirect: result, options: redirectOptions };
    }
    return { ok: true };
  }

  /**
   * Current route as a guard context
   */
  function currentLocation() {
    return {
      path: currentPath.peek(),
      params: currentParams.peek(),
      query: currentQuery.peek(),
      meta: currentMeta.peek()
    };
  }

  /**
   * Run the afterEnter hooks registered for a path
   */
  function runAfterEnter(to) {
    const enterCallbacks = afterEnterHooks.get(to.path);
    if (enterCallbacks && enterCallbacks.length > 0) {
      for (const cb of [...enterCallbacks]) {
        cb(to);
      }
    }
  }

  /**
   * Navigate to a path
   * @param {string} path - Target, may carry a query string and a hash
   * @param {Object} [options] - replace, query, state, viewTransition
   * @param {number} [redirects=0] - Redirects followed so far (internal)
   * @returns {Promise<boolean>} Whether the navigation happened
   */
  async function navigate(path, options = {}, redirects = 0) {
    const { replace = false, query = {}, state = null } = options;
    const initial = options[INITIAL_NAVIGATION] === true;

    // A newer navigation makes this one stop at its next await
    const navId = ++navigationId;
    const isCurrent = () => navId === navigationId;

    if (redirects > MAX_REDIRECTS) {
      log.error(`Navigation to "${path}" stopped after ${MAX_REDIRECTS} redirects (redirect loop?)`);
      setNavLoading(false);
      return false;
    }

    // '/search?q=x#top': route on the path, keep the query and hash
    const target = splitPath(path);
    const routePath = target.path;
    const match = resolveMatch(routePath);

    // Issue #70: query from the path, then options.query on top (null removes a key)
    const mergedQuery = target.search ? { ...parseQuery(target.search), ...query } : query;
    const queryString = buildQueryString(mergedQuery);
    const fullPath = routePath + (queryString ? '?' + queryString : '') + target.hash;

    // Handle redirect routes (a redirect keeps the push/replace of the navigation)
    if (match?.route?.redirect) {
      const redirectPath = typeof match.route.redirect === 'function'
        ? match.route.redirect({ params: match.params, query: mergedQuery })
        : match.route.redirect;
      return navigate(redirectPath, { replace: replace || initial, state }, redirects + 1);
    }

    const from = currentLocation();

    // Issue #70: Parse query with typed option
    const parsedQuery = parseQuery(queryString, { typed: parseQueryTypes });

    const to = {
      path: routePath,
      params: match?.params || {},
      query: parsedQuery,
      // A copy: middleware meta must not leak into the route definition
      meta: { ...(match?.route?.meta || {}) },
      hash: target.hash,
      fullPath
    };

    // Issue #72: loading while guards run; a navigation without guards
    // ends the loading state of the one it replaces
    const guarded = hasGuards(match, from.path);
    setNavLoading(guarded);

    try {
      if (guarded) {
        const outcome = await runGuards(to, from, match, isCurrent, { replace: replace || initial, state });
        if (outcome.redirect && isCurrent()) {
          return navigate(outcome.redirect, outcome.options, redirects + 1);
        }
        if (!outcome.ok) return false;
      }

      // Save scroll position before leaving (the first load has nothing to leave)
      if (!initial) scrollManager.saveScrollPosition(from.path);

      // Update URL (the first navigation keeps the URL as the browser loaded it)
      const url = initial
        ? (mode === 'hash' ? window.location.hash || `#${fullPath}` : `${window.location.pathname}${window.location.search}${window.location.hash}`)
        : (mode === 'hash' ? `#${fullPath}` : `${base}${fullPath}`);
      if (!replace && !initial) historyIndex++;
      const historyState = { ...(state || {}), path: fullPath, __pulseIdx: historyIndex };

      if (replace || initial) {
        window.history.replaceState(historyState, '', url);
      } else {
        window.history.pushState(historyState, '', url);
      }

      // Update reactive state and scroll, in a view transition when enabled.
      // A new page starts at the top; the first load restores its position.
      await commitNavigation(async () => {
        await updateRoute(routePath, parsedQuery, match, to.meta);
        const saved = initial ? scrollManager.getScrollPosition(routePath) : null;
        handleScroll(to, from, saved, scrollBehavior);
      // The first page load is not animated (no view transition)
      }, to, from, replace ? 'replace' : 'forward', initial ? false : options.viewTransition);

      // Issue #66: Run afterEnter hooks for the new route
      runAfterEnter(to);

      return true;
    } finally {
      // Issue #72: the latest navigation ends the loading state
      if (isCurrent()) setNavLoading(false);
    }
  }

  /** navigate() without its internal redirect counter */
  const publicNavigate = (path, options) => navigate(path, options);

  /**
   * Update the current route state
   */
  async function updateRoute(path, query = {}, match = null, meta = null) {
    if (!match) {
      match = findRoute(path);
    }
    const routeMeta = meta ?? match?.route?.meta ?? {};

    batch(() => {
      currentPath.set(path);
      currentQuery.set(query);

      if (match) {
        currentRoute.set(match.route);
        currentParams.set(match.params);
        currentMeta.set(routeMeta);
      } else {
        currentRoute.set(null);
        currentParams.set({});
        currentMeta.set({});
      }
    });

    // Run after hooks with full context
    const to = {
      path,
      params: match?.params || {},
      query,
      meta: routeMeta
    };

    for (const hook of afterHooks) {
      await hook(to);
    }
  }

  /**
   * Handle browser navigation (back/forward). Guards run as for navigate();
   * a blocked navigation puts the browser back on the entry it left.
   */
  async function handlePopState(event) {
    const index = event?.state?.__pulseIdx;

    // The browser coming back after a router undid a blocked back/forward
    if (isUndoPopState(event)) {
      if (typeof index === 'number') historyIndex = index;
      return false;
    }

    const loc = getLocation();
    const previousIndex = historyIndex;
    let direction = 'back';
    if (typeof index === 'number') {
      direction = index > historyIndex ? 'forward' : 'back';
    }

    const navId = ++navigationId;
    const isCurrent = () => navId === navigationId;
    const match = resolveMatch(loc.path);

    if (match?.route?.redirect) {
      if (typeof index === 'number') historyIndex = index;
      const redirectPath = typeof match.route.redirect === 'function'
        ? match.route.redirect({ params: match.params, query: parseQuery(loc.search) })
        : match.route.redirect;
      return navigate(redirectPath, { replace: true }, 1);
    }

    const query = parseQuery(loc.search, { typed: parseQueryTypes });
    const from = currentLocation();
    const to = {
      path: loc.path,
      params: match?.params || {},
      query,
      meta: { ...(match?.route?.meta || {}) },
      hash: loc.hash,
      fullPath: loc.path + loc.search + loc.hash
    };

    // Put the browser back on the entry it left
    const undo = () => {
      if (typeof index === 'number' && index !== previousIndex) {
        pendingUndoIndex = previousIndex;
        window.history.go(previousIndex - index);
      }
    };

    const guarded = hasGuards(match, from.path);
    setNavLoading(guarded);
    try {
      if (guarded) {
        let outcome;
        try {
          outcome = await runGuards(to, from, match, isCurrent, { replace: true });
        } catch (error) {
          // Nobody awaits a popstate listener: report instead of rejecting
          log.error('Back/forward navigation failed in a guard:', error);
          if (isCurrent()) undo();
          return false;
        }
        if (!isCurrent()) return false;
        if (outcome.redirect) {
          if (typeof index === 'number') historyIndex = index;
          return navigate(outcome.redirect, outcome.options, 1);
        }
        if (!outcome.ok) {
          undo();
          return false;
        }
      }

      if (typeof index === 'number') historyIndex = index;
      scrollManager.saveScrollPosition(from.path);

      await commitNavigation(async () => {
        await updateRoute(to.path, query, match, to.meta);
        handleScroll(to, from, scrollManager.getScrollPosition(to.path), scrollBehavior);
      }, to, from, direction);

      runAfterEnter(to);
      return true;
    } finally {
      if (isCurrent()) setNavLoading(false);
    }
  }

  /**
   * popstate listener: nobody awaits it, so failures are logged
   */
  function onPopState(event) {
    handlePopState(event).catch(error => {
      log.error('Back/forward navigation failed:', error);
    });
  }

  /**
   * Whether this navigation should run in a view transition.
   * @param {Object} to - Target route context
   * @param {boolean} [requested] - navigate() option; false disables it
   * @returns {boolean}
   */
  function shouldUseViewTransition(to, requested) {
    if (!viewTransitionConfig || requested === false) return false;
    if (to.meta && to.meta.viewTransition === false) return false;
    if (typeof document === 'undefined' || typeof document.startViewTransition !== 'function') return false;
    if (viewTransitionConfig.respectReducedMotion && typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return false;
    }
    return true;
  }

  /**
   * Apply a navigation's DOM update, inside document.startViewTransition()
   * when view transitions are enabled and supported. The update waits for
   * async route components, so the new view is captured once rendered.
   * @param {function(): Promise<void>|void} update
   * @param {Object} to
   * @param {Object} from
   * @param {'forward'|'back'|'replace'} direction
   * @param {boolean} [requested]
   * @returns {Promise<void>}
   */
  async function commitNavigation(update, to, from, direction, requested) {
    if (!shouldUseViewTransition(to, requested)) {
      await update();
      return;
    }

    const root = document.documentElement;
    if (root && root.dataset) root.dataset.pulseNavigation = direction;

    const types = [`pulse-${direction}`];
    const extra = typeof viewTransitionConfig.types === 'function'
      ? viewTransitionConfig.types({ to, from, direction })
      : viewTransitionConfig.types;
    if (Array.isArray(extra)) types.push(...extra);

    const run = async () => {
      renderingInViewTransition = true;
      try {
        await update();
        if (pendingRender) await pendingRender;
      } finally {
        renderingInViewTransition = false;
      }
    };

    let transition;
    try {
      // Level 2 form, with transition types
      transition = document.startViewTransition({ update: run, types });
    } catch {
      transition = document.startViewTransition(run);
    }

    activeViewTransition.set(transition);
    const clear = () => {
      if (activeViewTransition.peek() === transition) activeViewTransition.set(null);
    };
    if (transition.finished && typeof transition.finished.then === 'function') {
      transition.finished.then(clear, clear);
    } else {
      clear();
    }

    if (transition.updateCallbackDone) await transition.updateCallbackDone;
  }

  /**
   * Start listening to navigation events
   */
  function start() {
    window.addEventListener('popstate', onPopState);

    const history = window.history;
    const initialIndex = history?.state?.__pulseIdx;
    if (typeof initialIndex === 'number') historyIndex = initialIndex;

    // The router restores scroll positions itself
    let previousScrollRestoration = null;
    if (history && typeof history.scrollRestoration === 'string') {
      previousScrollRestoration = history.scrollRestoration;
      history.scrollRestoration = 'manual';
    }

    // Initial route: a real navigation, so redirects, aliases and guards apply
    const loc = getLocation();
    readyPromise = navigate(loc.path + loc.search + loc.hash, {
      replace: true,
      state: history?.state ?? null,
      [INITIAL_NAVIGATION]: true
    });
    // isReady() still rejects; without a caller the error is logged
    readyPromise.catch(error => log.error('Initial navigation failed:', error));

    return () => {
      window.removeEventListener('popstate', onPopState);
      if (previousScrollRestoration !== null) history.scrollRestoration = previousScrollRestoration;
    };
  }

  /**
   * Resolves once the initial navigation started by start() is done
   * (guards included), with whether it happened.
   * @returns {Promise<boolean>}
   */
  function isReady() {
    return readyPromise ?? Promise.resolve(true);
  }

  /**
   * Create a link element that uses the router
   */
  function link(path, content, options = {}) {
    const href = mode === 'hash' ? `#${path}` : `${base}${path}`;
    const a = el('a', content);
    a.href = href;

    const handleClick = (e) => {
      // Let the browser handle new tab/window, downloads and other buttons
      if (e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      if (typeof e.button === 'number' && e.button !== 0) return;
      const target = typeof a.getAttribute === 'function' ? a.getAttribute('target') : null;
      if (target && target !== '_self') return;

      e.preventDefault();
      navigate(path, options);
    };

    a.addEventListener('click', handleClick);

    // Active class (and aria-current) when the route matches; a link with
    // a query string or hash is compared on its path
    const linkPath = splitPath(path).path;
    const activeClass = options.activeClass || 'active';
    const disposeEffect = effect(() => {
      const current = currentPath.get();
      const active = options.exact === false ? isPathWithin(current, linkPath) : current === linkPath;
      if (active) {
        a.classList.add(activeClass);
      } else {
        a.classList.remove(activeClass);
      }
      if (typeof a.setAttribute === 'function') {
        if (current === linkPath) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      }
    });

    a.cleanup = () => {
      a.removeEventListener('click', handleClick);
      disposeEffect();
    };

    return a;
  }

  /**
   * Router outlet - renders the current route's component
   *
   * MEMORY SAFETY: Aborts any pending lazy loads when navigating away
   * to prevent stale callbacks from updating the DOM.
   *
   * Supports:
   * - Route groups with shared layouts (#71)
   * - CSS route transitions (#66)
   */
  function outlet(container) {
    if (typeof container === 'string') {
      const el = document.querySelector(container);
      if (!el) {
        throw new Error(`outlet(): no element found matching selector "${container}"`);
      }
      container = el;
    }

    let currentView = null;
    let cleanup = null;
    // Each route change gets a token; work of an older one is dropped
    let renderToken = 0;

    /**
     * Remove old view, optionally with CSS transition
     */
    function removeOldView(oldView, onDone) {
      if (!oldView) {
        onDone();
        return;
      }

      // Abort any pending lazy loads before removing the view
      if (oldView._pulseAbortLazyLoad) {
        oldView._pulseAbortLazyLoad();
      }

      // Issue #66: CSS transition on leave (the view transition animates otherwise)
      if (transitionConfig && !renderingInViewTransition && oldView.classList) {
        oldView.classList.add(transitionConfig.leaveClass);
        requestAnimationFrame(() => {
          oldView.classList.add(transitionConfig.leaveActiveClass);
        });
        setTimeout(() => {
          oldView.classList.remove(transitionConfig.leaveClass, transitionConfig.leaveActiveClass);
          // Remove only the leaving view: a newer route may already be shown
          if (oldView.parentNode === container) container.removeChild(oldView);
          onDone();
        }, transitionConfig.duration);
      } else {
        container.replaceChildren();
        onDone();
      }
    }

    /**
     * Add new view, optionally with CSS transition
     */
    function addNewView(view) {
      container.appendChild(view);
      currentView = view;

      // Issue #66: CSS transition on enter (the view transition animates otherwise)
      if (transitionConfig && !renderingInViewTransition && view.classList) {
        view.classList.add(transitionConfig.enterClass);
        requestAnimationFrame(() => {
          view.classList.add(transitionConfig.enterActiveClass);
          setTimeout(() => {
            view.classList.remove(transitionConfig.enterClass, transitionConfig.enterActiveClass);
          }, transitionConfig.duration);
        });
      }
    }

    effect(() => {
      const route = currentRoute.get();
      const params = currentParams.get();
      const query = currentQuery.get();

      const token = ++renderToken;
      const isCurrentRender = () => token === renderToken;

      // Cleanup previous view
      if (cleanup) cleanup();

      const oldView = currentView;
      currentView = null;
      // An async component of the previous route no longer loads anything shown
      if (renderLoading) setRenderLoading(false);

      function renderRoute() {
        // A newer route change happened during the leave transition
        if (!isCurrentRender()) return;
        // The handler runs untracked: signals it reads must not make the
        // outlet re-create the whole page when they change
        untrack(renderRouteNow);
      }

      function renderRouteNow() {
        if (route && route.handler) {
          // Create context for the route handler
          const ctx = {
            params,
            query,
            path: currentPath.peek(),
            navigate: publicNavigate,
            router
          };

          // Helper to handle errors
          const handleError = (error) => {
            routeError.set(error);
            log.error('Route component error:', error);

            if (onRouteError) {
              try {
                const errorView = onRouteError(error, ctx);
                if (errorView instanceof Node) {
                  addNewView(errorView);
                  return true;
                }
              } catch (handlerError) {
                log.error('Route error handler threw:', handlerError);
              }
            }

            const errorEl = el('div.route-error', [
              el('h2', 'Route Error'),
              el('p', error.message || 'Failed to load route component')
            ]);
            addNewView(errorEl);
            return true;
          };

          // Call handler and render result (with error handling)
          let result;
          try {
            result = typeof route.handler === 'function'
              ? route.handler(ctx)
              : route.handler;
          } catch (error) {
            handleError(error);
            return;
          }

          if (result instanceof Node) {
            // Issue #71: Wrap with layout if route has one
            let view = result;
            if (route.layout && typeof route.layout === 'function') {
              try {
                const layoutResult = route.layout(() => result, ctx);
                if (layoutResult instanceof Node) {
                  view = layoutResult;
                }
              } catch (error) {
                log.error('Layout error:', error);
              }
            }

            addNewView(view);
            routeError.set(null);
          } else if (result && typeof result.then === 'function') {
            // Async component
            setRenderLoading(true);
            routeError.set(null);
            const render = result
              .then(component => {
                // The user navigated elsewhere meanwhile: do not show it
                if (!isCurrentRender()) return;
                setRenderLoading(false);
                let view = untrack(() => renderComponent(component, ctx));
                if (view instanceof Node) {
                  // Issue #71: Wrap with layout
                  if (route.layout && typeof route.layout === 'function') {
                    try {
                      const layoutResult = route.layout(() => view, ctx);
                      if (layoutResult instanceof Node) {
                        view = layoutResult;
                      }
                    } catch (error) {
                      log.error('Layout error:', error);
                    }
                  }

                  addNewView(view);
                }
              })
              .catch(error => {
                if (!isCurrentRender()) return;
                setRenderLoading(false);
                handleError(error);
              });
            pendingRender = render;
            render.finally(() => {
              if (pendingRender === render) pendingRender = null;
            });
          }
        }
      }

      // Remove old view (with optional transition), then render new route
      removeOldView(oldView, renderRoute);
    });

    return container;
  }

  /**
   * Add middleware dynamically
   * @param {function} middlewareFn - Middleware function (ctx, next) => {}
   * @returns {function} Unregister function
   */
  function use(middlewareFn) {
    middleware.push(middlewareFn);
    return () => {
      const index = middleware.indexOf(middlewareFn);
      if (index > -1) middleware.splice(index, 1);
    };
  }

  /**
   * Add navigation guard
   */
  function beforeEach(hook) {
    beforeHooks.push(hook);
    return () => {
      const index = beforeHooks.indexOf(hook);
      if (index > -1) beforeHooks.splice(index, 1);
    };
  }

  /**
   * Add before resolve hook (runs after per-route guards)
   */
  function beforeResolve(hook) {
    resolveHooks.push(hook);
    return () => {
      const index = resolveHooks.indexOf(hook);
      if (index > -1) resolveHooks.splice(index, 1);
    };
  }

  /**
   * Add after navigation hook
   */
  function afterEach(hook) {
    afterHooks.push(hook);
    return () => {
      const index = afterHooks.indexOf(hook);
      if (index > -1) afterHooks.splice(index, 1);
    };
  }

  /**
   * Check if a path matches the current route
   * @param {string} path - Path to check
   * @param {boolean} [exact=false] - If true, requires exact match; if false, matches prefixes
   * @returns {boolean} True if path is active
   * @example
   * // Current path: /users/123
   * router.isActive('/users');      // true (prefix match)
   * router.isActive('/users', true); // false (not exact)
   * router.isActive('/users/123', true); // true (exact match)
   */
  function isActive(path, exact = false) {
    const current = currentPath.get();
    const target = splitPath(path).path;
    if (exact) {
      return current === target;
    }
    // Segment by segment: '/users' is not active on '/users-admin'
    return isPathWithin(current, target);
  }

  /**
   * Get all routes that match a given path (useful for nested routes)
   * @param {string} path - Path to match against routes
   * @returns {Array<{route: Object, params: Object}>} Array of matched routes with extracted params
   * @example
   * const matches = router.getMatchedRoutes('/admin/users/123');
   * // Returns: [{route: adminRoute, params: {}}, {route: userRoute, params: {id: '123'}}]
   */
  function getMatchedRoutes(path) {
    path = splitPath(path).path;
    const matches = [];
    for (const route of compiledRoutes) {
      const params = matchRoute(route.pattern, path);
      if (params !== null) {
        matches.push({ route, params });
      }
    }
    return matches;
  }

  /**
   * Set route error handler
   * @param {function} handler - Error handler (error, ctx) => Node
   * @returns {function} Previous handler
   */
  function setErrorHandler(handler) {
    const prev = onRouteError;
    onRouteError = handler;
    return prev;
  }

  /**
   * Issue #72: Subscribe to loading state changes
   * @param {function} callback - Called with (loading: boolean) when loading state changes
   * @returns {function} Unsubscribe function
   */
  function onLoadingChange(callback) {
    const dispose = effect(() => {
      callback(isLoading.get());
    });
    loadingListeners.push(dispose);
    return () => {
      dispose();
      const idx = loadingListeners.indexOf(dispose);
      if (idx > -1) loadingListeners.splice(idx, 1);
    };
  }

  /**
   * Issue #66: Register a callback to run before leaving the current route
   * If callback returns false, navigation is blocked
   * @param {function} callback - (to, from) => boolean|void
   * @returns {function} Unsubscribe function
   */
  function registerBeforeLeave(callback) {
    const path = currentPath.peek();
    if (!beforeLeaveHooks.has(path)) {
      beforeLeaveHooks.set(path, []);
    }
    beforeLeaveHooks.get(path).push(callback);

    return () => {
      const hooks = beforeLeaveHooks.get(path);
      if (hooks) {
        const idx = hooks.indexOf(callback);
        if (idx > -1) hooks.splice(idx, 1);
        if (hooks.length === 0) beforeLeaveHooks.delete(path);
      }
    };
  }

  /**
   * Issue #66: Register a callback to run after entering the current route
   * @param {function} callback - (to) => void
   * @returns {function} Unsubscribe function
   */
  function registerAfterEnter(callback) {
    const path = currentPath.peek();
    if (!afterEnterHooks.has(path)) {
      afterEnterHooks.set(path, []);
    }
    afterEnterHooks.get(path).push(callback);

    return () => {
      const hooks = afterEnterHooks.get(path);
      if (hooks) {
        const idx = hooks.indexOf(callback);
        if (idx > -1) hooks.splice(idx, 1);
        if (hooks.length === 0) afterEnterHooks.delete(path);
      }
    };
  }

  /**
   * Router instance with reactive state and navigation methods.
   *
   * Reactive properties (use .get() to read value, auto-updates in effects):
   * - path: Current URL path as string
   * - route: Current matched route object or null
   * - params: Route params object, e.g., {id: '123'}
   * - query: Query params object, e.g., {page: '1'}
   * - meta: Route meta data object
   * - loading: Boolean indicating async route loading
   * - error: Current route error or null
   *
   * @example
   * // Read reactive state
   * router.path.get();   // '/users/123'
   * router.params.get(); // {id: '123'}
   *
   * // Subscribe to changes
   * effect(() => {
   *   console.log('Path changed:', router.path.get());
   * });
   *
   * // Navigate
   * router.navigate('/users/456');
   * router.back();
   */
  const router = {
    // Reactive state (read-only) - use .get() to read, subscribe with effects
    path: currentPath,
    route: currentRoute,
    params: currentParams,
    query: currentQuery,
    meta: currentMeta,
    loading: isLoading,
    error: routeError,
    // Current ViewTransition object while one runs, else null
    viewTransition: activeViewTransition,

    // Navigation methods
    navigate: publicNavigate,
    start,
    isReady,
    link,
    outlet,
    back: () => {
      scrollManager.saveScrollPosition(currentPath.peek());
      return back();
    },
    forward: () => {
      scrollManager.saveScrollPosition(currentPath.peek());
      return forward();
    },
    go: (delta) => {
      scrollManager.saveScrollPosition(currentPath.peek());
      return go(delta);
    },

    // Guards and middleware
    use,
    beforeEach,
    beforeResolve,
    afterEach,
    setErrorHandler,

    // Issue #66: Route lifecycle hooks
    onBeforeLeave: registerBeforeLeave,
    onAfterEnter: registerAfterEnter,

    // Issue #72: Loading state listener
    onLoadingChange,

    // Route inspection
    isActive,
    getMatchedRoutes,

    // Utility functions
    matchRoute,
    parseQuery,
    buildQueryString
  };

  // Set as active router for standalone exports (onBeforeLeave, onAfterEnter)
  _activeRouter = router;

  return router;
}

/**
 * Create a simple router for quick setup
 */
export function simpleRouter(routes, target = '#app') {
  const router = createRouter({ routes });
  router.start();
  router.outlet(target);
  return router;
}

/**
 * Register a callback to run before leaving the current route
 * Must be called within a route handler context
 * @param {function} callback - (to, from) => boolean|void — return false to block
 * @returns {function} Unsubscribe function
 */
export function onBeforeLeave(callback) {
  if (!_activeRouter) {
    log.warn('onBeforeLeave() called outside of a router context');
    return () => {};
  }
  return _activeRouter.onBeforeLeave(callback);
}

/**
 * Register a callback to run after entering the current route
 * Must be called within a route handler context
 * @param {function} callback - (to) => void
 * @returns {function} Unsubscribe function
 */
export function onAfterEnter(callback) {
  if (!_activeRouter) {
    log.warn('onAfterEnter() called outside of a router context');
    return () => {};
  }
  return _activeRouter.onAfterEnter(callback);
}

/**
 * Name an element for the View Transitions API (`view-transition-name`), so it
 * morphs between routes (shared element transition: list thumbnail -> detail).
 * Accepts a reactive name (pulse or function); null/empty removes the name.
 * @param {HTMLElement} element
 * @param {string|null|import('../pulse.js').Pulse<string|null>|function(): (string|null)} name
 * @returns {HTMLElement} The element
 * @example
 * img(viewTransitionName(el('img'), `photo-${photo.id}`));
 */
export function viewTransitionName(element, name) {
  const apply = value => {
    if (element && element.style) element.style.viewTransitionName = value ? String(value) : '';
  };
  if (typeof name === 'function') {
    effect(() => apply(name()));
  } else if (name && typeof name.get === 'function') {
    effect(() => apply(name.get()));
  } else {
    apply(name);
  }
  return element;
}
