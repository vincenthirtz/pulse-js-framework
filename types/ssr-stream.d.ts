/**
 * Pulse Framework - Streaming SSR Type Definitions
 * @module pulse-js-framework/runtime/ssr-stream
 */

// ============================================================================
// Stream Context
// ============================================================================

/** Options of the SSRStreamContext constructor */
export interface SSRStreamContextOptions {
  /** Timeout for async boundaries in ms (default: 10000) */
  timeout?: number;
  /** Called when rendering the shell fails */
  onShellError?: ((error: Error) => void) | null;
  /** Called when an async boundary fails */
  onBoundaryError?: ((boundaryId: number, error: Error) => void) | null;
}

/** An async boundary registered on a stream context */
export interface SSRStreamBoundary {
  /** Promise resolving to the boundary content */
  promise: Promise<unknown>;
  /** Fallback HTML shown while loading */
  fallback: string;
}

/**
 * Streaming SSR state: boundary tracking and flush control.
 */
export declare class SSRStreamContext {
  constructor(options?: SSRStreamContextOptions);

  /** Registered async boundaries, by ID */
  boundaries: Map<number, SSRStreamBoundary>;
  /** Whether the shell HTML has been sent */
  shellFlushed: boolean;
  /** Timeout for async boundaries in ms */
  timeout: number;
  /** Shell error callback */
  onShellError: ((error: Error) => void) | null;
  /** Boundary error callback */
  onBoundaryError: ((boundaryId: number, error: Error) => void) | null;

  /** Allocate a new boundary ID (0, 1, 2...) */
  createBoundary(): number;

  /** Register an async boundary with its promise and fallback HTML */
  registerBoundary(id: number, promise: Promise<unknown>, fallback: string): void;

  /** Number of registered boundaries */
  readonly pendingCount: number;
}

// ============================================================================
// Boundary Markers
// ============================================================================

/**
 * Opening boundary marker comment.
 * @returns `<!--$B:{id}-->`
 */
export declare function createBoundaryStart(id: number): string;

/**
 * Closing boundary marker comment.
 * @returns `<!--/$B:{id}-->`
 */
export declare function createBoundaryEnd(id: number): string;

/**
 * Fallback HTML wrapped between two `<template data-ssr-boundary>` markers,
 * which the client-side replacement script swaps with the resolved content.
 * @param id - Boundary ID
 * @param fallbackHtml - Fallback HTML (inserted as is)
 */
export declare function createBoundaryMarker(id: number, fallbackHtml: string): string;

/**
 * Inline script replacing the content of a boundary with its resolved HTML.
 * The HTML is embedded as an escaped JavaScript string.
 * @param id - Boundary ID
 * @param html - Resolved content HTML
 * @returns `<script>$P(id, "...")</script>`
 */
export declare function createReplacementScript(id: number, html: string): string;

// ============================================================================
// Streaming SSR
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
  /** Called when rendering the shell fails (the stream is then closed empty) */
  onShellError?: ((error: Error) => void) | null;
  /** Called when an async boundary fails */
  onBoundaryError?: ((boundaryId: number, error: Error) => void) | null;
  /** Script URLs appended after the shell */
  bootstrapScripts?: string[];
  /** Module script URLs appended after the shell */
  bootstrapModules?: string[];
  /**
   * Add the preload links of `route` from `manifest` to the shell: before
   * `</head>` in shellStart, else first (default: false)
   */
  generatePreloadHints?: boolean;
  /** Build manifest, or its JSON string (used by generatePreloadHints) */
  manifest?: import('./ssr-preload.js').BuildManifest | string;
  /** Route being rendered, e.g. '/dashboard' (used by generatePreloadHints) */
  route?: string;
  /** Options of generatePreloadHints (adjacent routes...) */
  preloadOptions?: Record<string, unknown>;
}

/**
 * Render a component tree to a stream of UTF-8 encoded HTML. The shell is sent
 * immediately, async content is streamed as it resolves.
 * @param componentFactory - Function that returns the root component
 * @param options - Streaming options
 * @returns HTML stream
 * @example
 * // Web Streams
 * return new Response(renderToStream(() => App(), { shellStart, shellEnd }), {
 *   headers: { 'Content-Type': 'text/html' }
 * });
 * // Node.js
 * Readable.fromWeb(renderToStream(() => App())).pipe(res);
 */
export declare function renderToStream(
  componentFactory: () => unknown,
  options?: RenderToStreamOptions
): ReadableStream<Uint8Array>;

/** Result of renderToReadableStream */
export interface ReadableStreamRenderResult {
  /** UTF-8 encoded HTML stream */
  stream: ReadableStream<Uint8Array>;
  /** Cancel the stream */
  abort: () => void;
}

/**
 * Render to a stream of UTF-8 encoded HTML, with abort control.
 * @param componentFactory - Function that returns the root component
 * @param options - Streaming options
 * @returns The stream and a function to abort rendering
 * @example
 * const { stream, abort } = renderToReadableStream(() => App(), options);
 * request.signal.addEventListener('abort', abort);
 */
export declare function renderToReadableStream(
  componentFactory: () => unknown,
  options?: RenderToStreamOptions
): ReadableStreamRenderResult;

// ============================================================================
// Default Export
// ============================================================================

declare const _default: {
  SSRStreamContext: typeof SSRStreamContext;
  createBoundaryStart: typeof createBoundaryStart;
  createBoundaryEnd: typeof createBoundaryEnd;
  createBoundaryMarker: typeof createBoundaryMarker;
  createReplacementScript: typeof createReplacementScript;
  renderToStream: typeof renderToStream;
  renderToReadableStream: typeof renderToReadableStream;
  /** Client-side `$P(id, html)` replacement runtime, as a `<script>` tag */
  STREAMING_RUNTIME_SCRIPT: string;
};

export default _default;
