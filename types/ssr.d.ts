/**
 * Pulse Framework - SSR (Server-Side Rendering) Type Definitions
 * @module pulse-js-framework/runtime/ssr
 */

// ============================================================================
// Options and Result Interfaces
// ============================================================================

/**
 * Options for renderToString
 */
export interface RenderToStringOptions {
  /** Wait for async operations before rendering (default: true) */
  waitForAsync?: boolean;

  /** Timeout for async operations in ms (default: 5000) */
  timeout?: number;

  /** Include state in result (default: true) */
  serializeState?: boolean;
}

/**
 * Result returned by renderToString
 */
export interface RenderResult {
  /** Rendered HTML string */
  html: string;

  /** Serialized state (null if serializeState is false) */
  state: Record<string, unknown> | null;
}

/**
 * Options for hydrate
 */
export interface HydrateOptions {
  /** Server state to restore */
  state?: unknown;

  /**
   * Callback when hydration mismatch detected.
   * @param expected - What was expected in the DOM
   * @param actual - What was found in the DOM
   */
  onMismatch?: (expected: string, actual: string) => void;
}

// ============================================================================
// SSR Mode
// ============================================================================

/**
 * Check if currently in SSR mode.
 * Use this to conditionally skip browser-only code.
 *
 * @returns True if running in SSR mode
 *
 * @example
 * import { isSSR } from 'pulse-js-framework/runtime/ssr';
 *
 * effect(() => {
 *   if (isSSR()) return; // Skip on server
 *   window.addEventListener('resize', handleResize);
 *   return () => window.removeEventListener('resize', handleResize);
 * });
 */
export declare function isSSR(): boolean;

/**
 * Set SSR mode (internal use).
 * @param enabled - Whether to enable SSR mode
 * @internal
 */
export declare function setSSRMode(enabled: boolean): void;

// ============================================================================
// Server-Side Rendering
// ============================================================================

/**
 * Render a component tree to an HTML string.
 *
 * Creates an isolated reactive context and renders the component using
 * MockDOMAdapter, then serializes the result to HTML.
 *
 * @param componentFactory - Function that returns the root component
 * @param options - Rendering options
 * @returns Rendered HTML and optional state
 *
 * @example
 * // Basic rendering
 * const { html } = await renderToString(() => App());
 *
 * @example
 * // With async data fetching
 * const { html, state } = await renderToString(() => App(), {
 *   waitForAsync: true,
 *   timeout: 10000,
 *   serializeState: true
 * });
 */
export declare function renderToString(
  componentFactory: () => unknown,
  options?: RenderToStringOptions
): Promise<RenderResult>;

/**
 * Render to string synchronously (no async data waiting).
 * Use this when you don't need to wait for async operations.
 *
 * @param componentFactory - Function that returns the root component
 * @returns Rendered HTML string
 *
 * @example
 * const html = renderToStringSync(() => StaticPage());
 */
export declare function renderToStringSync(
  componentFactory: () => unknown
): string;

// ============================================================================
// Client-Side Hydration
// ============================================================================

/**
 * Hydrate server-rendered HTML by attaching event listeners and
 * connecting to the reactive system.
 *
 * @param target - CSS selector or DOM element
 * @param componentFactory - Function that returns the root component
 * @param options - Hydration options
 * @returns Cleanup function to dispose hydration
 *
 * @example
 * // Basic hydration
 * const dispose = hydrate('#app', () => App());
 *
 * // Later, if needed:
 * dispose();
 *
 * @example
 * // With state restoration
 * hydrate('#app', () => App(), {
 *   state: window.__PULSE_STATE__,
 *   onMismatch: (expected, actual) => {
 *     console.warn('Hydration mismatch:', expected, actual);
 *   }
 * });
 */
export declare function hydrate(
  target: string | Element,
  componentFactory: () => unknown,
  options?: HydrateOptions
): () => void;

// ============================================================================
// State Serialization
// ============================================================================

/**
 * Serialize state for safe transfer from server to client.
 * Handles special types like Date and undefined.
 * Escapes HTML entities to prevent XSS when embedded in script tags.
 *
 * @param state - State to serialize
 * @returns JSON string safe for embedding in HTML
 *
 * @example
 * const json = serializeState({ date: new Date(), name: 'Test' });
 * // Can be safely embedded in <script> tag
 */
export declare function serializeState(state: unknown): string;

/**
 * Deserialize state received from server.
 * Restores special types like Date.
 *
 * @param data - Serialized state (string or already parsed object)
 * @returns Deserialized state
 *
 * @example
 * const state = deserializeState(window.__PULSE_STATE__);
 */
export declare function deserializeState(data: string | object): unknown;

/**
 * Restore serialized state into the application.
 * Stores the deserialized state in module scope and globalThis for access
 * by components via getSSRState().
 *
 * @param state - Serialized or deserialized state object
 *
 * @example
 * restoreState(window.__PULSE_STATE__);
 */
export declare function restoreState(state: unknown): void;

/**
 * Get restored SSR state.
 * Use this in components to access server-fetched data.
 *
 * @param key - Optional key to get specific value
 * @returns Full state object or specific value if key is provided
 *
 * @example
 * const userData = getSSRState('user');
 * const allState = getSSRState();
 */
export declare function getSSRState(key?: string): unknown;

/**
 * Clear the SSR state.
 * Use in tests or when cleaning up SSR context.
 */
export declare function clearSSRState(): void;

// ============================================================================
// Re-exports from ssr-hydrator.js
// ============================================================================

/**
 * Check if currently in hydration mode.
 * @returns True if hydrating server-rendered HTML
 */
export declare function isHydratingMode(): boolean;

/**
 * Get the current hydration context.
 * @returns Hydration context or null if not hydrating
 */
export declare function getHydrationContext(): unknown;

// ============================================================================
// Selective Rendering
// ============================================================================

/**
 * Render content only on the client. During SSR, renders the fallback, or an
 * empty comment node when there is none.
 * Use it for browser-only components (charts, maps, animations...).
 * @param clientFactory - Factory for the client-side content
 * @param fallbackFactory - Optional factory for the content rendered during SSR
 * @returns The client content, or during SSR the fallback or a placeholder comment
 * @example
 * const chart = ClientOnly(
 *   () => el('canvas.chart', { onmount: initChart }),
 *   () => el('.placeholder', 'Chart loading...')
 * );
 */
export declare function ClientOnly<T, F = never>(
  clientFactory: () => T,
  fallbackFactory?: () => F
): T | F | Comment;

/**
 * Render content only during SSR. On the client, renders an empty comment node.
 * Use it for server-only content (JSON-LD, meta tags, analytics...).
 * @param serverFactory - Factory for the server-side content
 * @returns The server content during SSR, a placeholder comment on the client
 * @example
 * const seoData = ServerOnly(
 *   () => el('script[type=application/ld+json]', JSON.stringify(schema))
 * );
 */
export declare function ServerOnly<T>(serverFactory: () => T): T | Comment;

// ============================================================================
// Streaming SSR (re-exported from ssr-stream.js)
// ============================================================================

/**
 * Options for renderToStream and renderToReadableStream
 */
export interface RenderToStreamOptions {
  /** HTML before the app content */
  shellStart?: string;
  /** HTML after the app content */
  shellEnd?: string;
  /** Timeout for async boundaries in ms (default: 10000) */
  timeout?: number;
  /** Called when rendering the shell fails */
  onShellError?: (error: Error) => void;
  /** Called when an async boundary fails */
  onBoundaryError?: (boundaryId: number, error: Error) => void;
  /** Script URLs to include in the shell */
  bootstrapScripts?: string[];
  /** Module script URLs to include in the shell */
  bootstrapModules?: string[];
  /** Generate link preload tags (default: false) */
  generatePreloadHints?: boolean;
}

/**
 * Render a component tree to a stream of UTF-8 encoded HTML. The shell is sent
 * immediately, async content is streamed as it resolves.
 * @param componentFactory - Function that returns the root component
 * @param options - Streaming options
 * @returns HTML stream
 * @example
 * // Node.js
 * const stream = renderToStream(() => App(), { shellStart, shellEnd });
 * Readable.fromWeb(stream).pipe(res);
 */
export declare function renderToStream(
  componentFactory: () => unknown,
  options?: RenderToStreamOptions
): ReadableStream<Uint8Array>;

/**
 * Render to a stream of UTF-8 encoded HTML, with abort control.
 * @param componentFactory - Function that returns the root component
 * @param options - Streaming options
 * @returns The stream and a function to abort rendering
 */
export declare function renderToReadableStream(
  componentFactory: () => unknown,
  options?: RenderToStreamOptions
): { stream: ReadableStream<Uint8Array>; abort: () => void };

// ============================================================================
// Hydration Mismatch Detection (re-exported from ssr-mismatch.js)
// ============================================================================

/**
 * Types of hydration mismatches that can be detected
 */
export declare const MismatchType: {
  readonly TAG: 'tag';
  readonly TEXT: 'text';
  readonly ATTRIBUTE: 'attribute';
  readonly CHILDREN: 'children';
  readonly EXTRA_NODE: 'extra';
  readonly MISSING_NODE: 'missing';
};

/** A MismatchType value */
export type MismatchTypeValue = (typeof MismatchType)[keyof typeof MismatchType];

/**
 * A hydration mismatch between server and client rendering
 */
export interface MismatchReport {
  /** MismatchType value */
  type: MismatchTypeValue;
  /** CSS-like path to the mismatched node */
  path: string;
  /** What the server rendered */
  expected: string;
  /** What the client rendered */
  actual: string;
  /** Actionable suggestion to fix the mismatch */
  suggestion: string;
}

/**
 * Compare a server-rendered DOM node with a client-rendered one.
 * @param serverNode - Node from the server-rendered HTML
 * @param clientNode - Node from the client render
 * @param path - Current DOM path, for reporting (default: '')
 * @returns Mismatch reports (empty when the nodes match)
 */
export declare function diffNodes(serverNode: Node, clientNode: Node, path?: string): MismatchReport[];

/**
 * Generate an actionable suggestion for a mismatch.
 * @param type - MismatchType value
 * @param context - Details of the mismatch (tags, texts, child counts...)
 * @returns Suggestion text
 */
export declare function getSuggestion(type: MismatchTypeValue | string, context?: Record<string, unknown>): string;

/**
 * Log mismatch reports to the console with clear formatting.
 * @param reports - Mismatch reports
 */
export declare function logMismatches(reports: MismatchReport[]): void;

// ============================================================================
// Resource Preloading (re-exported from ssr-preload.js)
// ============================================================================

/**
 * Build manifest entry for a route
 */
export interface RouteManifestEntry {
  /** Entry JS file path */
  entry: string;
  /** CSS file paths */
  css?: string[];
  /** Whether the route is lazy-loaded */
  lazy?: boolean;
  /** Direct import dependencies */
  imports?: string[];
}

/**
 * Build manifest describing route assets
 */
export interface BuildManifest {
  /** Route entries, by route path */
  routes: Record<string, RouteManifestEntry>;
  /** Shared chunk mapping */
  chunks?: Record<string, string>;
  /** Base URL for assets */
  base?: string;
}

/**
 * A resource preload hint (rendered as a link tag)
 */
export interface PreloadHint {
  /** Resource URL */
  href: string;
  /** Link relation (preload, modulepreload, prefetch) */
  rel: string;
  /** Resource type (script, style, font, image) */
  as?: string;
  /** MIME type */
  type?: string;
  /** Whether the crossorigin attribute is needed */
  crossorigin?: boolean;
}

/**
 * Options for preload hint generation
 */
export interface PreloadOptions {
  /** Prefetch likely next routes (default: true) */
  prefetchAdjacent?: boolean;
  /** Explicit routes to prefetch */
  adjacentRoutes?: string[];
}

/**
 * Parse a build manifest.
 * @param manifest - Manifest object, or its JSON string
 * @returns The build manifest
 */
export declare function parseBuildManifest(manifest: BuildManifest | string): BuildManifest;

/**
 * Generate preload hints for a route.
 * @param manifest - Build manifest
 * @param currentRoute - Current route path
 * @param options - Generation options
 * @returns Preload hints
 */
export declare function getRoutePreloads(
  manifest: BuildManifest,
  currentRoute: string,
  options?: PreloadOptions
): PreloadHint[];

/**
 * Generate the HTML link tags preloading a route's resources.
 * @param manifest - Build manifest
 * @param currentRoute - Current route path
 * @param options - Generation options
 * @returns HTML link tags
 */
export declare function generatePreloadHints(
  manifest: BuildManifest,
  currentRoute: string,
  options?: PreloadOptions
): string;

/**
 * Convert preload hints to HTML link tags.
 * @param hints - Preload hints
 * @returns HTML link tags
 */
export declare function hintsToHTML(hints: PreloadHint[]): string;

/**
 * Create a function returning the preload link tags for each route.
 * @param manifest - Build manifest, or its JSON string
 * @param options - Generation options
 * @returns Function (route) => HTML link tags
 * @example
 * const getPreloads = createPreloadMiddleware(manifest);
 * const hints = getPreloads('/dashboard'); // inject into <head>
 */
export declare function createPreloadMiddleware(
  manifest: BuildManifest | string,
  options?: PreloadOptions
): (route: string) => string;

// ============================================================================
// Re-exports from ssr-async.js
// ============================================================================

/**
 * Get the current SSR async context.
 * Returns null if not in SSR mode.
 * @returns SSR async context or null
 */
export declare function getSSRAsyncContext(): unknown;

// ============================================================================
// Default Export
// ============================================================================

declare const _default: {
  renderToString: typeof renderToString;
  renderToStringSync: typeof renderToStringSync;
  hydrate: typeof hydrate;
  ClientOnly: typeof ClientOnly;
  ServerOnly: typeof ServerOnly;
  serializeState: typeof serializeState;
  deserializeState: typeof deserializeState;
  restoreState: typeof restoreState;
  getSSRState: typeof getSSRState;
  clearSSRState: typeof clearSSRState;
  isSSR: typeof isSSR;
  isHydratingMode: typeof isHydratingMode;
};

export default _default;
