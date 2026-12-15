/**
 * Pulse Framework - Server Components: error sanitization
 * @module pulse-js-framework/runtime/server-components
 */

/** Whether process.env.NODE_ENV is 'production' (server only) */
export declare function isProductionMode(): boolean;

/** Whether process.env.NODE_ENV is 'development' (server only) */
export declare function isDevelopmentMode(): boolean;

/**
 * Remove node_modules, Node.js internal, framework and home directory frames
 * from a stack trace, and shorten absolute paths to file names.
 * @returns The sanitized stack ('' for a non-string)
 */
export declare function sanitizeStackTrace(stack: string | null | undefined): string;

/**
 * Keep the first lines of a stack trace.
 * @param stack - Stack trace
 * @param maxLines - Lines to keep (default: 5)
 */
export declare function truncateStackTrace(stack: string | null | undefined, maxLines?: number): string;

/**
 * Replace connection strings, long tokens, KEY=value pairs, file paths,
 * emails and IP addresses with '[REDACTED]'.
 * @returns The sanitized message ('' for a non-string)
 */
export declare function sanitizeErrorMessage(message: string | null | undefined): string;

/** Options of sanitizeError */
export interface SanitizationOptions {
  /** Mode (default: from NODE_ENV) */
  mode?: 'production' | 'development' | 'test';
  /** Include the sanitized stack (default: true in development) */
  includeStack?: boolean;
  /** Maximum stack lines, 0 for no limit (default: 5) */
  maxStackLines?: number;
  /** Redact sensitive patterns in the message and context (default: true) */
  redactMessages?: boolean;
  /** Extra error properties to keep (sensitive ones such as headers are never kept) */
  allowedProperties?: string[];
}

/** An error to sanitize: an Error or any error-like object */
export interface SanitizableError {
  name?: string;
  message?: string;
  code?: unknown;
  stack?: string;
  suggestion?: unknown;
  context?: unknown;
}

/** Plain object safe to send to the client */
export interface SanitizedError {
  name: string;
  message: string;
  code?: unknown;
  stack?: string;
  suggestion?: string;
  context?: string;
  /** Allowed properties */
  [key: string]: unknown;
}

/**
 * Turn an error into a plain object safe to send to the client.
 * @example
 * catch (error) {
 *   res.status(500).json({ error: sanitizeError(error as Error) });
 * }
 */
export declare function sanitizeError(error: SanitizableError, options?: SanitizationOptions): SanitizedError;

/** Sanitize several errors ([] when not an array) */
export declare function sanitizeErrors(
  errors: SanitizableError[] | null | undefined,
  options?: SanitizationOptions
): SanitizedError[];

/**
 * Sanitize validation errors (field -> message): HTML is escaped and
 * sensitive patterns redacted.
 */
export declare function sanitizeValidationErrors(
  validationErrors: Record<string, unknown> | null | undefined
): Record<string, string>;

/**
 * Log an error on the server and return a generic error without any detail.
 * @param error - Original error (logged only)
 * @param genericMessage - Message sent to the client (default: 'An error occurred')
 */
export declare function createProductionSafeError(
  error: unknown,
  genericMessage?: string
): { name: 'Error'; message: string };
