/**
 * Pulse Framework - Server Components: rate limiting (token bucket)
 * @module pulse-js-framework/runtime/server-components
 */

/** A rate limit */
export interface RateLimitConfig {
  /** Bucket capacity: requests allowed in a burst */
  maxRequests: number;
  /** Window over which the bucket refills, in ms */
  windowMs: number;
  /** Tokens refilled per second (default: maxRequests / windowMs in seconds) */
  refillRate?: number;
}

/** Request described to the rate limiter */
export interface RateLimitContext {
  /** Server Action ID */
  actionId?: string;
  /** Client IP address */
  ip?: string;
  /** User ID */
  userId?: string | number;
  /** Request headers */
  headers?: unknown;
}

/** Result of a rate limit check */
export interface RateLimitResult {
  allowed: boolean;
  /** Which limit was exceeded */
  reason?: string;
  /** Milliseconds before a retry is allowed */
  retryAfter?: number;
  /** Remaining requests */
  remaining?: number;
  /** Timestamp (ms) when the bucket is full again */
  resetAt?: number;
  /** Maximum requests of the applied limit */
  limit?: number;
}

/**
 * Storage backend of the rate limiter. Subclasses implement every method
 * (the base methods throw).
 */
export declare class RateLimitStore {
  /** Get a value, or null */
  get(key: string): Promise<unknown>;
  /** Set a value, with an optional time to live in ms */
  set(key: string, value: unknown, ttl?: number): Promise<void>;
  /** Delete a value */
  delete(key: string): Promise<void>;
  /** Delete every value */
  clear(): Promise<void>;
}

/** Options of MemoryRateLimitStore */
export interface MemoryRateLimitStoreOptions {
  /** Interval of the expired entries cleanup in ms (default: 60000) */
  cleanupInterval?: number;
}

/** In-memory store, for single-server deployments */
export declare class MemoryRateLimitStore extends RateLimitStore {
  constructor(options?: MemoryRateLimitStoreOptions);
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown, ttl?: number): Promise<void>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
  /** Stop the cleanup timer and clear the data */
  dispose(): void;
  /** Number of entries */
  readonly size: number;
}

/** Redis client methods used by RedisRateLimitStore (node-redis v4 API) */
export interface RedisClientLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<unknown>;
  setEx(key: string, seconds: number, value: string): Promise<unknown>;
  del(...keys: string[]): Promise<unknown>;
  keys(pattern: string): Promise<string[]>;
}

/** Options of RedisRateLimitStore */
export interface RedisRateLimitStoreOptions {
  /** Key prefix (default: 'pulse:ratelimit:') */
  prefix?: string;
}

/** Redis store, for limits shared between servers. Keys are sanitized. */
export declare class RedisRateLimitStore extends RateLimitStore {
  constructor(redisClient: RedisClientLike, options?: RedisRateLimitStoreOptions);
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown, ttl?: number): Promise<void>;
  delete(key: string): Promise<void>;
  /** Delete every key with the prefix */
  clear(): Promise<void>;
}

/** Options of RateLimiter */
export interface RateLimiterOptions {
  /** Limits by action ID; 'default' applies to the other actions */
  perAction?: Record<string, RateLimitConfig> | null;
  /** Limit by user */
  perUser?: RateLimitConfig | null;
  /** Limit across all requests */
  global?: RateLimitConfig | null;
  /** Storage backend (default: a MemoryRateLimitStore) */
  store?: RateLimitStore | null;
  /** User identifier (default: context.ip, or 'anonymous') */
  identify?: ((context: RateLimitContext) => string) | null;
  /** IPs bypassing every limit */
  trustedIPs?: string[] | null;
}

/** Statistics of a RateLimiter */
export interface RateLimiterStats {
  /** Buckets cached in memory */
  activeBuckets: number;
  /** Entries of the store (0 when it has no size) */
  storeSize: number;
}

/**
 * Multi-strategy rate limiter: global, per-user and per-action token buckets.
 * @example
 * const limiter = new RateLimiter({
 *   perAction: { createUser: { maxRequests: 5, windowMs: 60000 } },
 *   perUser: { maxRequests: 100, windowMs: 60000 },
 *   trustedIPs: ['127.0.0.1']
 * });
 * const { allowed, retryAfter } = await limiter.check({ actionId: 'createUser', ip });
 */
export declare class RateLimiter {
  constructor(options?: RateLimiterOptions);
  /** Consume a token from each applicable bucket */
  check(context: RateLimitContext): Promise<RateLimitResult>;
  /** Reset a bucket, e.g. 'user:192.168.1.1' or 'action:createUser:user123' */
  reset(key: string): Promise<void>;
  /** Reset every bucket */
  clear(): Promise<void>;
  /** Bucket and store statistics */
  getStats(): RateLimiterStats;
  /** Clear the buckets and dispose the store */
  dispose(): void;
}

/**
 * Create a function checking the rate limits of a request.
 * @example
 * const checkLimit = createRateLimitMiddleware({ perUser: { maxRequests: 100, windowMs: 60000 } });
 * const result = await checkLimit({ actionId: 'createUser', ip: '192.168.1.1' });
 */
export declare function createRateLimitMiddleware(
  options?: RateLimiterOptions
): (context: RateLimitContext) => Promise<RateLimitResult>;
