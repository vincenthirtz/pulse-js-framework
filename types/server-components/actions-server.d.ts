/**
 * Pulse Framework - Server Actions: server runtime and framework adapters
 * @module pulse-js-framework/runtime/server-components
 */

import type { CSRFCookieOptions, CSRFStoreLike } from './security-csrf.js';
import type { RateLimitConfig, RateLimitContext, RateLimitStore } from './security-ratelimit.js';

// ============================================================================
// Registry and execution
// ============================================================================

/**
 * Context passed as the last argument of a Server Action handler. The
 * adapters provide `req`/`res` (Express), `request`/`reply` (Fastify) or `c`
 * (Hono), plus `session` and `user`.
 */
export interface ServerActionContext {
  /** Execution timeout in ms (default: 30000) */
  timeout?: number;
  [key: string]: unknown;
}

/**
 * A Server Action handler, called with the client arguments followed by the
 * ServerActionContext. Its result must be JSON-serializable.
 */
export type ServerActionHandler = {
  bivarianceHack(...args: unknown[]): unknown;
}['bivarianceHack'];

/**
 * Register a Server Action handler.
 * @throws {Error} When the handler is not a function
 * @example
 * registerServerAction('UserForm$createUser', async (data: { name: string }, context: ServerActionContext) => {
 *   const user = await db.users.create(data);
 *   return { id: user.id };
 * });
 */
export declare function registerServerAction(actionId: string, handler: ServerActionHandler): void;

/**
 * Execute a registered Server Action with a timeout. Arguments and result
 * must be JSON-serializable.
 * @param actionId - Action ID
 * @param args - Action arguments
 * @param context - Execution context, passed to the handler
 * @throws {Error} When the action is unknown, times out, or arguments/result are not serializable
 */
export declare function executeServerAction<T = unknown>(
  actionId: string,
  args: unknown[],
  context?: ServerActionContext
): Promise<T>;

/** Get a copy of the Server Action registry */
export declare function getServerActions(): Map<string, ServerActionHandler>;

/** Remove every Server Action (for tests) */
export declare function clearServerActions(): void;

// ============================================================================
// Framework adapters
// ============================================================================

/** Options shared by the Server Action adapters */
export interface ServerActionAdapterOptions {
  /** Validate the X-CSRF-Token header (default: true) */
  csrfValidation?: boolean;
  /** HMAC secret of the global CSRF store (default: process.env.CSRF_SECRET) */
  csrfSecret?: string | null;
  /** CSRF token store (default: the global store) */
  csrfStore?: CSRFStoreLike | null;
  /** CSRF token lifetime in ms (default: 3600000) */
  tokenExpiry?: number;
  /** Issue a new CSRF token (X-New-CSRF-Token) after each validation (default: false) */
  rotateOnUse?: boolean;
  /** Actions endpoint (default: '/_actions') */
  endpoint?: string;
  /** Limits by action ID; 'default' applies to the other actions */
  rateLimitPerAction?: Record<string, RateLimitConfig> | null;
  /** Limit by user */
  rateLimitPerUser?: RateLimitConfig | null;
  /** Limit across all requests */
  rateLimitGlobal?: RateLimitConfig | null;
  /** Rate limit storage (default: in memory) */
  rateLimitStore?: RateLimitStore | null;
  /** User identifier for rate limits (default: the IP) */
  rateLimitIdentify?: ((context: RateLimitContext) => string) | null;
  /** IPs bypassing rate limits */
  rateLimitTrustedIPs?: string[] | null;
}

/** Sanitized error given to the onError option */
export interface ServerActionErrorInfo {
  message: string;
  code: unknown;
}

/** Express-like request */
export interface ActionHttpRequest {
  method: string;
  path: string;
  headers: Record<string, string | string[] | undefined>;
  /** Parsed JSON body: `{ args: unknown[] }` */
  body?: unknown;
  ip?: string;
  socket?: { remoteAddress?: string };
  session?: unknown;
  /** Authenticated user; its `id` identifies the user for rate limits */
  user?: unknown;
}

/** Express-like response */
export interface ActionHttpResponse {
  status(code: number): { json(body: unknown): unknown };
  json(body: unknown): unknown;
  setHeader(name: string, value: string | number): unknown;
  cookie(name: string, value: string, options: CSRFCookieOptions): unknown;
}

/** Options of createServerActionMiddleware */
export interface ServerActionMiddlewareOptions extends ServerActionAdapterOptions {
  /** Custom error handler, called with a sanitized error (default: 500 JSON response) */
  onError?: ((error: ServerActionErrorInfo, req: ActionHttpRequest, res: ActionHttpResponse) => void) | null;
}

/**
 * Create an Express middleware handling Server Action requests: CSRF
 * validation, rate limiting, execution, sanitized errors.
 * @example
 * app.use(express.json());
 * app.use(createServerActionMiddleware({
 *   csrfSecret: process.env.CSRF_SECRET,
 *   rateLimitPerUser: { maxRequests: 100, windowMs: 60000 }
 * }));
 */
export declare function createServerActionMiddleware(
  options?: ServerActionMiddlewareOptions
): (req: ActionHttpRequest, res: ActionHttpResponse, next: (error?: unknown) => void) => Promise<unknown>;

/** Fastify-like request */
export interface FastifyActionRequest {
  headers: Record<string, string | string[] | undefined>;
  /** Parsed JSON body: `{ args: unknown[] }` */
  body?: unknown;
  ip?: string;
  session?: unknown;
  user?: unknown;
}

/** Fastify-like reply */
export interface FastifyActionReply {
  code(statusCode: number): { send(payload: unknown): unknown };
  header(name: string, value: string | number): unknown;
}

/** Fastify-like instance */
export interface FastifyActionInstance {
  post(
    path: string,
    handler: (request: FastifyActionRequest, reply: FastifyActionReply) => Promise<unknown>
  ): unknown;
}

/**
 * Fastify plugin registering the Server Actions POST route.
 * @example
 * fastify.register(createFastifyActionPlugin, { csrfSecret: process.env.CSRF_SECRET });
 */
export declare function createFastifyActionPlugin(
  fastify: FastifyActionInstance,
  options?: ServerActionAdapterOptions
): Promise<void>;

/** Hono-like context */
export interface HonoActionContext {
  req: {
    method: string;
    path: string;
    header(name: string): string | undefined;
    json(): Promise<unknown>;
    raw: { headers: Headers };
  };
  header(name: string, value: string): void;
  json(body: unknown, status?: number): unknown;
  get(key: string): unknown;
}

/**
 * Create a Hono middleware handling Server Action requests.
 * @example
 * app.use('/_actions', createHonoActionMiddleware({ csrfSecret: env.CSRF_SECRET }));
 */
export declare function createHonoActionMiddleware(
  options?: ServerActionAdapterOptions
): (c: HonoActionContext, next: () => Promise<void>) => Promise<unknown>;

// ============================================================================
// CSRF helpers
// ============================================================================

/**
 * Response on which generateCSRFTokenForResponse sets the token cookie:
 * an Express response (cookie), a reply with setCookie (@fastify/cookie),
 * a Hono context (header), a Node ServerResponse or Fastify reply
 * (setHeader/header), or a Fetch Headers object (append).
 */
export interface CSRFTokenResponse {
  /** Express */
  cookie?(name: string, value: string, options: CSRFCookieOptions): unknown;
  /** @fastify/cookie */
  setCookie?(name: string, value: string, options: CSRFCookieOptions): unknown;
  /** Hono context or Fastify reply */
  header?(name: string, value: string, options?: { append?: boolean }): unknown;
  /** Node ServerResponse */
  setHeader?(name: string, value: any): unknown;
  /** Node ServerResponse */
  getHeader?(name: string): unknown;
  /** Fetch Headers */
  append?(name: string, value: string): unknown;
}

/** Options of generateCSRFTokenForResponse */
export interface CSRFTokenForResponseOptions {
  /** Token lifetime in ms (default: 3600000) */
  expiresIn?: number;
  /** Cookie name (default: 'csrf-token') */
  cookieName?: string;
  /** Secure attribute of the cookie (default: true when NODE_ENV is 'production') */
  secureCookie?: boolean;
}

/**
 * Generate a CSRF token with the global store, set it as a cookie and return
 * it, for a `<meta name="csrf-token">` tag.
 * @example
 * const csrfToken = await generateCSRFTokenForResponse(res);
 * res.send(`<meta name="csrf-token" content="${csrfToken}">...`);
 */
export declare function generateCSRFTokenForResponse(
  res: CSRFTokenResponse,
  options?: CSRFTokenForResponseOptions
): Promise<string>;

/** Get the global CSRF store, created on first use */
export declare function getGlobalCSRFStore(): CSRFStoreLike;

/**
 * Replace the global CSRF store (the previous one is disposed).
 * @param store - Custom store, or null to create a default one on next use
 */
export declare function setCSRFStore(store: CSRFStoreLike | null): void;
