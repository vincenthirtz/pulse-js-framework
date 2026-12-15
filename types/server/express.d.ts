/**
 * Pulse Framework - Express adapter type definitions
 * @module pulse-js-framework/server/express
 */

import type { PulseMiddlewareOptions } from './index.js';
import type { ExpressLikeRequest } from './utils.js';

export type { PulseMiddlewareOptions } from './index.js';
export type { ExpressLikeRequest } from './utils.js';

/**
 * The parts of an Express response the middleware uses. Streaming responses
 * are piped into it, so it must also be a Node.js writable stream.
 */
export interface ExpressLikeResponse {
  setHeader(name: string, value: string): unknown;
  status(code: number): this;
  end(chunk?: string | Uint8Array): unknown;
}

/** Express `next` callback */
export type ExpressNextFunction = (error?: unknown) => void;

/** Express middleware returned by createExpressMiddleware */
export type PulseExpressMiddleware = (
  req: ExpressLikeRequest,
  res: ExpressLikeResponse,
  next: ExpressNextFunction
) => Promise<void>;

/**
 * Create Express middleware for Pulse SSR. Serves `/assets/*` from distDir,
 * passes non-GET and `/api/*` requests to `next`, and renders everything else.
 *
 * @example
 * app.use(createExpressMiddleware({
 *   app: ({ route }) => App({ route }),
 *   templatePath: './dist/index.html'
 * }));
 */
export declare function createExpressMiddleware(options: PulseMiddlewareOptions): PulseExpressMiddleware;

declare const _default: {
  createExpressMiddleware: typeof createExpressMiddleware;
};
export default _default;
