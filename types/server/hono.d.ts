/**
 * Pulse Framework - Hono adapter type definitions
 * @module pulse-js-framework/server/hono
 */

import type { PulseMiddlewareOptions } from './index.js';
import type { FetchLikeRequest } from './utils.js';

export type { PulseMiddlewareOptions } from './index.js';
export type { FetchLikeRequest } from './utils.js';

/** The parts of a Hono context the middleware uses */
export interface HonoLikeContext {
  req: {
    method: string;
    /** Absolute request URL */
    url: string;
    /** Underlying Fetch API request */
    raw: FetchLikeRequest;
  };
  html(html: string, status?: number): Response | Promise<Response>;
}

/** Hono `next` callback */
export type HonoNext = () => Promise<void>;

/** Hono middleware returned by createHonoMiddleware */
export type PulseHonoMiddleware = (c: HonoLikeContext, next: HonoNext) => Promise<Response | void>;

/**
 * Create Hono middleware for Pulse SSR. Serves `/assets/*` from distDir,
 * passes non-GET and `/api/*` requests to `next`, and renders everything else
 * (streamed natively when `streaming` is true).
 *
 * @example
 * app.use('*', createHonoMiddleware({ app: ({ route }) => App({ route }), streaming: true }));
 */
export declare function createHonoMiddleware(options: PulseMiddlewareOptions): PulseHonoMiddleware;

declare const _default: {
  createHonoMiddleware: typeof createHonoMiddleware;
};
export default _default;
