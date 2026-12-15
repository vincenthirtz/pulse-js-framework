/**
 * Pulse Framework - Server adapter type definitions
 * @module pulse-js-framework/server
 */

import type { PulseQuery, PulseRequestContext } from './utils.js';
import {
  getMimeType,
  injectIntoTemplate,
  readTemplate,
  clearTemplateCache,
  resolveStaticAsset,
  createRequestContext
} from './utils.js';

export {
  getMimeType,
  injectIntoTemplate,
  readTemplate,
  clearTemplateCache,
  resolveStaticAsset,
  createRequestContext
};
export type {
  IncomingHeaders,
  PulseQuery,
  ExpressLikeRequest,
  FetchLikeRequest,
  FastifyLikeRequest,
  GenericRequest,
  PulseRequestContext,
  InjectTemplateOptions,
  StaticAssetOptions,
  StaticAssetHeaders,
  StaticAssetResult,
  RequestContextType
} from './utils.js';

/** Argument passed to the `app` component factory on each request */
export interface PulseAppContext {
  /** Request pathname */
  route: string;
  /** Request query parameters */
  query: PulseQuery;
}

/** Options shared by createPulseHandler and every framework adapter */
export interface PulseMiddlewareOptions {
  /** Component factory rendered on each request: `({ route }) => App({ route })` */
  app: (ctx: PulseAppContext) => unknown;
  /** HTML template string (takes precedence over templatePath) */
  template?: string;
  /** Path to an HTML template file (read once, then cached) */
  templatePath?: string;
  /** Distribution directory for static assets, relative to the working directory (default 'dist') */
  distDir?: string;
  /** Stream the response instead of rendering a full string (default false) */
  streaming?: boolean;
  /** SSR timeout in milliseconds (default 5000) */
  timeout?: number;
  /** Called when rendering fails, before the 500 response is sent */
  onError?: (error: unknown, ctx: PulseRequestContext) => void;
  /** Returns extra `<head>` content (preload hints) for a pathname */
  getPreloadHints?: (pathname: string) => string;
  /** Serve `/assets/*` from distDir (adapters only, default true) */
  serveStatic?: boolean;
}

/** Fully rendered HTML response */
export interface PulseStringResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
  stream?: undefined;
}

/** Streaming HTML response (`streaming: true`) */
export interface PulseStreamResponse {
  status: number;
  headers: Record<string, string>;
  /** UTF-8 encoded HTML chunks */
  stream: ReadableStream<Uint8Array>;
  body?: undefined;
}

/** Result of a Pulse SSR handler */
export type PulseHandlerResult = PulseStringResponse | PulseStreamResponse;

/** Framework-independent SSR handler; never rejects (errors become a 500 page) */
export type PulseHandler = (ctx: PulseRequestContext) => Promise<PulseHandlerResult>;

/**
 * Create the framework-independent SSR handler used by every adapter.
 * @throws Error when the `app` option is missing
 */
export declare function createPulseHandler(options: PulseMiddlewareOptions): PulseHandler;

declare const _default: {
  createPulseHandler: typeof createPulseHandler;
  injectIntoTemplate: typeof injectIntoTemplate;
  readTemplate: typeof readTemplate;
  clearTemplateCache: typeof clearTemplateCache;
  resolveStaticAsset: typeof resolveStaticAsset;
  createRequestContext: typeof createRequestContext;
  getMimeType: typeof getMimeType;
};
export default _default;
