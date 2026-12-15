/**
 * Pulse Framework - Router Type Definitions
 * @module pulse-js-framework/runtime/router
 */

import { Pulse } from './pulse.js';

/** Route parameters object */
export type RouteParams = Record<string, string>;

/** Query parameters object */
export type QueryParams = Record<string, string | string[]>;

/** Route meta information */
export type RouteMeta = Record<string, unknown>;

/** Navigation target (to/from) */
export interface NavigationTarget {
  path: string;
  params: RouteParams;
  query: QueryParams;
  meta: RouteMeta;
  matched?: RouteDefinition[];
  /** Hash of the target, with its '#' ('' when none) */
  hash?: string;
  /** Path, query string and hash, as put in the URL */
  fullPath?: string;
}

/** Navigation guard return type */
export type NavigationGuardReturn = boolean | string | void | Promise<boolean | string | void>;

/** Navigation guard function */
export type NavigationGuard = (
  to: NavigationTarget,
  from: NavigationTarget
) => NavigationGuardReturn;

/** After navigation hook */
export type AfterNavigationHook = (to: NavigationTarget) => void | Promise<void>;

/** Scroll position */
export interface ScrollPosition {
  x?: number;
  y?: number;
  selector?: string;
  behavior?: ScrollBehavior;
}

/** Scroll behavior function */
export type ScrollBehaviorFn = (
  to: NavigationTarget,
  from: NavigationTarget,
  savedPosition: ScrollPosition | null
) => ScrollPosition | null | void;

/** Route handler (component) */
export type RouteHandler =
  | (() => Node)
  | (() => Promise<{ default: () => Node }>)
  | { render: () => Node };

/** Route definition */
export interface RouteDefinition {
  handler?: RouteHandler;
  meta?: RouteMeta;
  beforeEnter?: NavigationGuard;
  children?: Routes;
}

/** Routes configuration object */
export interface Routes {
  [path: string]: RouteHandler | RouteDefinition;
}

// =============================================================================
// Middleware Types
// =============================================================================

/** Middleware context passed to each middleware function */
export interface MiddlewareContext {
  /** Target route */
  to: NavigationTarget;
  /** Source route */
  from: NavigationTarget;
  /** Shared metadata between middlewares */
  meta: Record<string, unknown>;
  /** Redirect to another path */
  redirect(path: string): void;
  /** Abort navigation */
  abort(): void;
}

/** Middleware function */
export type MiddlewareFn = (
  ctx: MiddlewareContext,
  next: () => Promise<void>
) => void | Promise<void>;

// =============================================================================
// Lazy Loading Types
// =============================================================================

/** Lazy loading options */
export interface LazyOptions {
  /** Loading component shown while loading */
  loading?: () => Node;
  /** Error component shown on failure */
  error?: (err: Error) => Node;
  /** Timeout in milliseconds (default: 10000) */
  timeout?: number;
  /** Delay before showing loading component (default: 200) */
  delay?: number;
}

/** Lazy route handler */
export interface LazyRouteHandler {
  (ctx: RouteContext): Node;
  /** Load the module without rendering it (used by preload()) */
  load(): Promise<unknown>;
}

/** Router options */
export interface RouterOptions {
  routes?: Routes;
  mode?: 'history' | 'hash';
  base?: string;
  scrollBehavior?: ScrollBehaviorFn;
  /** Middleware functions */
  middleware?: MiddlewareFn[];
  /** CSS class-based route transitions */
  transition?: RouteTransitionConfig | null;
  /**
   * Run navigations in document.startViewTransition() where supported.
   * Each transition gets the type `pulse-forward`, `pulse-back` or
   * `pulse-replace` (also set as `data-pulse-navigation` on <html>).
   */
  viewTransitions?: boolean | ViewTransitionsConfig;
}

/** CSS class-based route transition config */
export interface RouteTransitionConfig {
  enterClass?: string;
  enterActiveClass?: string;
  leaveClass?: string;
  leaveActiveClass?: string;
  /** Duration in ms (capped at 10000) */
  duration?: number;
}

/** Direction of a navigation, as seen by view transitions */
export type NavigationDirection = 'forward' | 'back' | 'replace';

/** View Transitions API config */
export interface ViewTransitionsConfig {
  /** Extra transition types, added after the direction type */
  types?: string[] | ((context: { to: NavigationTarget; from: NavigationTarget; direction: NavigationDirection }) => string[]);
  /** Skip view transitions when the user prefers reduced motion (default true) */
  respectReducedMotion?: boolean;
}

/** Navigation options */
export interface NavigateOptions {
  replace?: boolean;
  query?: Record<string, string | number>;
  state?: unknown;
  /** Set false to skip the view transition for this navigation */
  viewTransition?: boolean;
}

/** Route context passed to route handlers */
export interface RouteContext {
  params: RouteParams;
  query: QueryParams;
  path: string;
  navigate: Router['navigate'];
  router: Router;
}

/** Link options */
export interface LinkOptions {
  exact?: boolean;
  activeClass?: string;
}

/** Matched route */
export interface MatchedRoute {
  route: RouteDefinition;
  params: RouteParams;
}

/** Router instance */
export interface Router {
  /** Current path (reactive) */
  path: Pulse<string>;

  /** Current route object (reactive) */
  route: Pulse<NavigationTarget | null>;

  /** Current route parameters (reactive) */
  params: Pulse<RouteParams>;

  /** Current query parameters (reactive) */
  query: Pulse<QueryParams>;

  /** Current route meta (reactive) */
  meta: Pulse<RouteMeta>;

  /** Loading state for async components (reactive) */
  loading: Pulse<boolean>;

  /** ViewTransition object while a view transition runs, else null (reactive) */
  viewTransition: Pulse<ViewTransition | null>;

  /**
   * Navigate to path
   * @returns Promise resolving to navigation success
   */
  navigate(path: string, options?: NavigateOptions): Promise<boolean>;

  /**
   * Create router link element
   */
  link(path: string, content: Node | string, options?: LinkOptions): HTMLAnchorElement;

  /**
   * Render current route component
   */
  outlet(container: string | HTMLElement): HTMLElement;

  /** Navigate back in history */
  back(): void;

  /** Navigate forward in history */
  forward(): void;

  /** Go to specific history entry */
  go(delta: number): void;

  /**
   * Add middleware dynamically
   * @returns Unregister function
   */
  use(middleware: MiddlewareFn): () => void;

  /**
   * Add global before-navigation guard
   * @returns Unregister function
   */
  beforeEach(hook: NavigationGuard): () => void;

  /**
   * Add before-resolve hook (after per-route guards)
   * @returns Unregister function
   */
  beforeResolve(hook: NavigationGuard): () => void;

  /**
   * Add after-navigation hook
   * @returns Unregister function
   */
  afterEach(hook: AfterNavigationHook): () => void;

  /**
   * Check if route matches
   */
  isActive(path: string, exact?: boolean): boolean;

  /**
   * Get all matched routes (for nested routes)
   */
  getMatchedRoutes(path: string): MatchedRoute[];

  /**
   * Start listening to navigation events, and navigate to the current URL
   * (redirect routes, aliases and guards apply to the first load)
   * @returns Stop function
   */
  start(): () => void;

  /**
   * Resolves once the first navigation started by start() is done,
   * guards included, with whether it happened
   */
  isReady(): Promise<boolean>;

  /**
   * Match path against pattern
   */
  matchRoute(pattern: string, path: string): RouteParams | null;

  /**
   * Parse query string to object
   */
  parseQuery(search: string): QueryParams;
}

/**
 * Create router instance
 */
export declare function createRouter(options?: RouterOptions): Router;

/**
 * Name an element for view transitions (`view-transition-name`) so it morphs
 * between routes. Accepts a reactive name; null or '' removes it.
 */
export declare function viewTransitionName<E extends Element>(
  element: E,
  name: string | null | Pulse<string | null> | (() => string | null)
): E;

/**
 * Quick router setup (creates, starts, and mounts)
 */
export declare function simpleRouter(routes: Routes, target?: string): Router;

/**
 * Create a lazy-loaded route handler
 * Wraps a dynamic import with loading states and error handling
 *
 * @example
 * const routes = {
 *   '/dashboard': lazy(() => import('./Dashboard.js')),
 *   '/settings': lazy(() => import('./Settings.js'), {
 *     loading: () => el('div.spinner', 'Loading...'),
 *     error: (err) => el('div.error', `Failed: ${err.message}`),
 *     timeout: 5000
 *   })
 * };
 */
export declare function lazy(
  importFn: () => Promise<{ default: RouteHandler | (() => Node) }>,
  options?: LazyOptions
): LazyRouteHandler;

/**
 * Preload a lazy component without rendering
 * Useful for prefetching on hover or when likely to navigate
 *
 * @example
 * const DashboardLazy = lazy(() => import('./Dashboard.js'));
 * link.addEventListener('mouseenter', () => preload(DashboardLazy));
 */
export declare function preload(lazyHandler: LazyRouteHandler | RouteHandler): Promise<unknown>;

// =============================================================================
// Standalone navigation hooks and history helpers
// =============================================================================

/**
 * Run a callback before leaving the current route (on the active router);
 * return false to block the navigation. Returns an unsubscribe function.
 */
export declare function onBeforeLeave(
  callback: (to: NavigationTarget, from: NavigationTarget) => boolean | void | Promise<boolean | void>
): () => void;

/** Run a callback after each navigation. Returns an unsubscribe function. */
export declare function onAfterEnter(callback: (to: NavigationTarget) => void): () => void;

/** Go back one history entry; resolves after the navigation */
export declare function back(): Promise<void>;

/** Go forward one history entry; resolves after the navigation */
export declare function forward(): Promise<void>;

/** Move through history (negative: back); resolves after the navigation */
export declare function go(delta: number): Promise<void>;

/** Save the scroll position, then resolve on the next popstate (or a timeout) */
export declare function saveScrollAndWaitForPopState(): Promise<void>;

/** Scroll position store used by the router */
export interface ScrollManager {
  saveScrollPosition(path: string): void;
  getScrollPosition(path: string): { x: number; y: number } | undefined;
  persistScrollPositions(): void;
}

/** Create a scroll position store (persisted in sessionStorage with persist: true) */
export declare function createScrollManager(options?: { persist?: boolean; persistKey?: string }): ScrollManager;

/** Apply the scroll behavior after a navigation (top of the page by default) */
export declare function handleScroll(
  to: NavigationTarget,
  from: NavigationTarget,
  savedPosition: ScrollPosition | null,
  scrollBehavior?: ScrollBehaviorFn | null
): void;

/** Outcome of a middleware chain */
export interface MiddlewareResult {
  aborted: boolean;
  redirectPath: string | null;
  meta: Record<string, unknown>;
}

/** Compose middlewares into a runner (used by the router) */
export declare function createMiddlewareRunner(
  middlewares: MiddlewareFn[]
): (context: { to: NavigationTarget; from: NavigationTarget }) => Promise<MiddlewareResult>;

// =============================================================================
// Route utilities
// =============================================================================

/** Compiled route pattern */
export interface ParsedPattern {
  regex: RegExp;
  paramNames: string[];
}

/** Compile a pattern such as '/users/:id' or '/files/*path' */
export declare function parsePattern(pattern: string): ParsedPattern;

/** decodeURIComponent that returns the raw text when it is malformed */
export declare function safeDecode(value: string): string;

/** Split '/path?query#hash' into its parts (search keeps '?', hash keeps '#') */
export declare function splitPath(location: string): { path: string; search: string; hash: string };

/** Whether `path` is `prefix` or below it, segment by segment */
export declare function isPathWithin(path: string, prefix: string): boolean;

/** Route configuration in its normalized form */
export interface NormalizedRoute {
  pattern: string;
  handler: RouteHandler | undefined;
  meta: RouteMeta;
  beforeEnter: NavigationGuard | null;
  children: Routes | null;
  redirect?: string | null;
  alias?: string | string[] | null;
  layout?: unknown;
  group?: boolean;
}

/** Normalize a route handler or definition */
export declare function normalizeRoute(pattern: string, config: RouteHandler | RouteDefinition | (() => unknown)): NormalizedRoute;

/** Match a path against a pattern: the decoded params, or null */
export declare function matchRoute(pattern: string, path: string): Record<string, string> | null;

/**
 * Parse a query string (with or without '?'). With typed: true, numbers and
 * booleans are converted. Oversized queries are truncated.
 */
export declare function parseQuery(
  search: string,
  options?: { typed?: boolean }
): Record<string, string | number | boolean | Array<string | number | boolean>>;

/** Build a query string (without '?'); arrays repeat the key, null and undefined are skipped */
export declare function buildQueryString(query: Record<string, unknown>): string;

// =============================================================================
// Server Components navigation (PSC)
// =============================================================================

/** Options for fetching a Server Components payload */
export interface PSCFetchOptions {
  /** Query parameters */
  query?: Record<string, string>;
  signal?: AbortSignal;
}

/** Options for navigatePSC() and prefetchPSC() */
export interface PSCNavigateOptions extends PSCFetchOptions {
  /** Cache key (default: url + query) */
  cacheKey?: string;
  /** Age after which a cached payload is fetched again, in ms (default 60000) */
  staleTime?: number;
}

/** LRU cache of Server Components payloads */
export interface PSCCache {
  readonly size: number;
  maxSize: number;
  get(key: string): { payload: unknown; timestamp: number } | null;
  set(key: string, value: { payload: unknown; timestamp: number }): void;
  has(key: string): boolean;
  clear(): void;
}

/** Shared payload cache */
export declare const pscCache: PSCCache;

/** Fetch the Server Components payload of a URL */
export declare function fetchPSCPayload<T = unknown>(url: string, options?: PSCFetchOptions): Promise<T>;

/** Fetch a payload, from the cache when fresh */
export declare function navigatePSC<T = unknown>(url: string, options?: PSCNavigateOptions): Promise<T>;

/** Fetch and cache a payload ahead of a navigation (errors are logged) */
export declare function prefetchPSC(url: string, options?: PSCNavigateOptions): Promise<void>;

/** Empty the payload cache */
export declare function clearPSCCache(): void;

/** Payload cache statistics */
export declare function getPSCCacheStats(): { size: number; maxSize: number; prefetching: number };

/** Configure the payload cache */
export declare function configurePSCCache(options?: { maxSize?: number }): void;

declare const _default: {
  createRouter: typeof createRouter;
  simpleRouter: typeof simpleRouter;
  lazy: typeof lazy;
  preload: typeof preload;
  matchRoute: typeof matchRoute;
  parseQuery: typeof parseQuery;
  buildQueryString: typeof buildQueryString;
  onBeforeLeave: typeof onBeforeLeave;
  onAfterEnter: typeof onAfterEnter;
  fetchPSCPayload: typeof fetchPSCPayload;
  navigatePSC: typeof navigatePSC;
  prefetchPSC: typeof prefetchPSC;
  clearPSCCache: typeof clearPSCCache;
  getPSCCacheStats: typeof getPSCCacheStats;
  configurePSCCache: typeof configurePSCCache;
};
export default _default;
