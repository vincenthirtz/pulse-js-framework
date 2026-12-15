/**
 * Pulse Framework - Server utility type definitions
 * @module pulse-js-framework/server/utils
 */

// ============================================================================
// Structural request shapes (no dependency on Express/Hono/Fastify types)
// ============================================================================

/** Incoming request headers, as Node.js-based frameworks expose them */
export type IncomingHeaders = Record<string, string | string[] | undefined>;

/** Parsed query parameters (values depend on the framework's query parser) */
export type PulseQuery = Record<string, unknown>;

/** The parts of an Express request the adapter reads */
export interface ExpressLikeRequest {
  method: string;
  url: string;
  /** Preferred over `url` when present (mounted routers) */
  originalUrl?: string;
  /** Pathname without the query string */
  path?: string;
  query?: PulseQuery;
  headers?: IncomingHeaders;
}

/** A Fetch API request (Hono's `c.req.raw`, or any `Request`) */
export interface FetchLikeRequest {
  method: string;
  url: string;
  headers?: Iterable<readonly [string, string]>;
}

/** The parts of a Fastify request the adapter reads */
export interface FastifyLikeRequest {
  method: string;
  url: string;
  routeOptions?: { url?: string };
  query?: PulseQuery;
  headers?: IncomingHeaders;
}

/** Any request-like object, read by the 'generic' strategy */
export interface GenericRequest {
  url?: unknown;
  method?: string;
  headers?: IncomingHeaders;
}

/** Framework-independent request description passed to the SSR handler */
export interface PulseRequestContext {
  /** Request URL (path and query string) */
  url: string;
  /** URL pathname */
  pathname: string;
  /** Query parameters (always empty for the 'generic' strategy) */
  query: PulseQuery;
  /** HTTP method */
  method: string;
  /** Request headers */
  headers: Record<string, string | string[] | undefined>;
}

// ============================================================================
// MIME types
// ============================================================================

/** MIME type for a file path or extension ('application/octet-stream' if unknown) */
export declare function getMimeType(filePath: string): string;

// ============================================================================
// HTML template injection
// ============================================================================

export interface InjectTemplateOptions {
  /** Rendered app HTML, replaces `<!--app-html-->` */
  html?: string;
  /** Serialized state `<script>`, replaces `<!--app-state-->` */
  state?: string;
  /** Extra head content (preload hints, meta), inserted before `</head>` */
  head?: string;
  /** Extra attributes added to the `<body>` tag */
  bodyAttrs?: string;
}

/** Inject rendered HTML, state and head content into an HTML template */
export declare function injectIntoTemplate(template: string, options?: InjectTemplateOptions): string;

/**
 * Read an HTML template from disk (cached by path).
 * @throws Error when the file does not exist
 */
export declare function readTemplate(templatePath: string): string;

/** Clear the template cache (useful in development) */
export declare function clearTemplateCache(): void;

// ============================================================================
// Static assets
// ============================================================================

export interface StaticAssetOptions {
  /** Cache max-age in seconds for hashed assets (default 31536000) */
  maxAge?: number;
  /** Mark hashed assets as immutable (default true) */
  immutable?: boolean;
}

/** Headers set for a resolved static asset */
export interface StaticAssetHeaders {
  'Content-Type': string;
  'Content-Length': string;
  'Cache-Control': string;
  [header: string]: string;
}

export interface StaticAssetResult {
  /** File content (a Node.js Buffer) */
  content: Uint8Array;
  mimeType: string;
  status: number;
  headers: StaticAssetHeaders;
}

/**
 * Resolve a file from the distribution directory.
 * Returns null when the file does not exist, is a directory, or the path
 * escapes `distDir` (directory traversal, malformed percent-encoding).
 */
export declare function resolveStaticAsset(
  pathname: string,
  distDir: string,
  options?: StaticAssetOptions
): StaticAssetResult | null;

// ============================================================================
// Request context
// ============================================================================

/** How createRequestContext reads the request object */
export type RequestContextType = 'generic' | 'express' | 'hono' | 'fastify';

/** Build a request context from an Express request */
export declare function createRequestContext(req: ExpressLikeRequest, type: 'express'): PulseRequestContext;
/** Build a request context from a Fetch API request (Hono's `c.req.raw`) */
export declare function createRequestContext(req: FetchLikeRequest, type: 'hono'): PulseRequestContext;
/** Build a request context from a Fastify request */
export declare function createRequestContext(req: FastifyLikeRequest, type: 'fastify'): PulseRequestContext;
/** Build a request context from any request-like object (method defaults to 'GET') */
export declare function createRequestContext(req: GenericRequest, type?: 'generic'): PulseRequestContext;

declare const _default: {
  getMimeType: typeof getMimeType;
  injectIntoTemplate: typeof injectIntoTemplate;
  readTemplate: typeof readTemplate;
  clearTemplateCache: typeof clearTemplateCache;
  resolveStaticAsset: typeof resolveStaticAsset;
  createRequestContext: typeof createRequestContext;
};
export default _default;
