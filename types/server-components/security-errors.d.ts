/**
 * Pulse Framework - Server Components: security error classes
 * @module pulse-js-framework/runtime/server-components
 */

import { RuntimeError } from '../errors.js';
import type { PulseErrorOptions } from '../errors.js';
import type { CSRFFailureReason } from './security-csrf.js';
import type { EnvVarDetection, SerializationError } from './security-validation.js';

/** Options of the PSCSecurityError constructor */
export interface PSCSecurityErrorOptions extends PulseErrorOptions {
  /** Context of the error */
  context?: string;
  /** Additional details */
  details?: unknown;
}

/**
 * Base class of the Server Components security errors.
 * Default code: 'PSC_SECURITY_ERROR'
 */
export declare class PSCSecurityError extends RuntimeError {
  readonly name:
    | 'PSCSecurityError'
    | 'PSCSerializationError'
    | 'PSCEnvVarError'
    | 'PSCCSRFError'
    | 'PSCRateLimitError';

  constructor(message: string, options?: PSCSecurityErrorOptions);
}

/** Details of a PSCSerializationError */
export interface PSCSerializationErrorDetails {
  /** Property path, e.g. 'props.onClick' */
  path?: string;
  /** Type of the non-serializable value, e.g. 'function' or 'class-instance' */
  type?: string;
  /** Every serialization error found */
  errors?: SerializationError[];
  /** The offending props */
  props?: unknown;
}

/**
 * Props contain non-serializable values (functions, symbols, class
 * instances, circular references). Code: 'PSC_NON_SERIALIZABLE'
 */
export declare class PSCSerializationError extends PSCSecurityError {
  readonly name: 'PSCSerializationError';
  /** Property path */
  path: string | undefined;
  /** Type of the non-serializable value */
  propType: string | undefined;

  constructor(message: string, details?: PSCSerializationErrorDetails);
}

/** Details of a PSCEnvVarError */
export interface PSCEnvVarErrorDetails {
  /** Property path */
  path?: string;
  /** Variable name, e.g. 'API_KEY' */
  variable?: string;
  /** Matched pattern, e.g. 'process.env.API_KEY' */
  pattern?: string;
  /** Every detection */
  warnings?: EnvVarDetection[];
}

/**
 * Props reference environment variables. Code: 'PSC_ENV_VAR_IN_PROPS'
 */
export declare class PSCEnvVarError extends PSCSecurityError {
  readonly name: 'PSCEnvVarError';
  /** Property path */
  path: string | undefined;
  /** Variable name */
  variable: string | undefined;
  /** Matched pattern */
  pattern: string | undefined;

  constructor(message: string, details?: PSCEnvVarErrorDetails);
}

/** Details of a PSCCSRFError */
export interface PSCCSRFErrorDetails {
  /** Partial token (first characters) */
  token?: string;
  /** Whether the token expired */
  expired?: boolean;
}

/**
 * CSRF token validation failed; the message is derived from the reason.
 * Code: 'PSC_CSRF_INVALID'
 */
export declare class PSCCSRFError extends PSCSecurityError {
  readonly name: 'PSCCSRFError';
  /** Failure reason */
  reason: CSRFFailureReason | (string & {});
  /** Whether the token expired */
  expired: boolean | undefined;

  constructor(reason: CSRFFailureReason | (string & {}), details?: PSCCSRFErrorDetails);
}

/** Details of a PSCRateLimitError */
export interface PSCRateLimitErrorDetails {
  /** Which limit was exceeded */
  reason?: string;
  /** Milliseconds before a retry is allowed */
  retryAfter?: number;
  /** When the limit resets: timestamp, or the X-RateLimit-Reset header on the client */
  resetAt?: number | string | null;
  /** Maximum requests allowed */
  limit?: number;
  /** Rate-limited action */
  actionId?: string;
}

/**
 * A rate limit was exceeded. Code: 'PSC_RATE_LIMIT_EXCEEDED'
 */
export declare class PSCRateLimitError extends PSCSecurityError {
  readonly name: 'PSCRateLimitError';
  /** Which limit was exceeded */
  reason: string | undefined;
  /** Milliseconds before a retry is allowed */
  retryAfter: number | undefined;
  /** When the limit resets */
  resetAt: number | string | null | undefined;
  /** Maximum requests allowed */
  limit: number | undefined;
  /** Rate-limited action */
  actionId: string | undefined;

  constructor(message: string, details?: PSCRateLimitErrorDetails);

  /** Whether an error is a PSCRateLimitError (by class or name) */
  static isRateLimitError(error: unknown): error is PSCRateLimitError;
}
