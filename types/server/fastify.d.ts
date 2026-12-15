/**
 * Pulse Framework - Fastify adapter type definitions
 * @module pulse-js-framework/server/fastify
 */

import type { PulseMiddlewareOptions } from './index.js';
import type { FastifyLikeRequest } from './utils.js';

export type { PulseMiddlewareOptions } from './index.js';
export type { FastifyLikeRequest } from './utils.js';

/** The parts of a Fastify reply the plugin uses */
export interface FastifyLikeReply {
  header(key: string, value: string): unknown;
  status(code: number): this;
  /** Payload: HTML string, file content, or a Node.js readable stream */
  send(payload?: unknown): unknown;
  callNotFound(): void;
}

/** Fastify route handler registered by the plugin */
export type FastifyLikeRouteHandler = (request: FastifyLikeRequest, reply: FastifyLikeReply) => Promise<unknown>;

/** The parts of a Fastify instance the plugin uses */
export interface FastifyLikeInstance {
  get(path: string, handler: FastifyLikeRouteHandler): unknown;
  log: {
    error(obj: unknown, msg?: string): void;
  };
}

/** Async Fastify plugin returned by createFastifyPlugin */
export type PulseFastifyPlugin = (fastify: FastifyLikeInstance, opts?: Record<string, unknown>) => Promise<void>;

/**
 * Create a Fastify plugin for Pulse SSR. Registers `GET /assets/*` (when
 * serveStatic) and a catch-all `GET *` route that renders the app; `/api/*`
 * falls through to Fastify's not-found handler.
 *
 * @example
 * app.register(createFastifyPlugin({ app: ({ route }) => App({ route }) }));
 */
export declare function createFastifyPlugin(options: PulseMiddlewareOptions): PulseFastifyPlugin;

declare const _default: {
  createFastifyPlugin: typeof createFastifyPlugin;
};
export default _default;
