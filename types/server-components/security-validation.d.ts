/**
 * Pulse Framework - Server Components: prop serialization validation
 * @module pulse-js-framework/runtime/server-components
 */

/** Kind of non-serializable value */
export type SerializationErrorType =
  | 'undefined'
  | 'function'
  | 'symbol'
  | 'circular'
  | 'class-instance'
  | 'dangerous-key';

/** A non-serializable value found in props */
export interface SerializationError {
  /** Property path, e.g. 'props.user.handler' */
  path: string;
  type: SerializationErrorType;
  /** Class name, for class instances */
  className?: string;
  /** Human-readable message */
  message: string;
}

/** An environment variable reference found in a prop value */
export interface EnvVarDetection {
  /** Property path */
  path: string;
  /** Variable name, e.g. 'API_KEY' */
  variable: string;
  /** Matched pattern, e.g. 'process.env.API_KEY' */
  pattern: string;
  /** Platform of the pattern */
  platform: 'Node.js' | 'Vite' | 'Deno';
  /** Truncated value preview */
  valuePreview: string;
}

/**
 * Find non-serializable values: functions, symbols, undefined, circular
 * references, class instances (Date, RegExp, Promise, Error, Map...) and
 * prototype-polluting keys.
 * @param value - Value to check
 * @param path - Root path in messages (default: 'props')
 */
export declare function detectNonSerializable(
  value: unknown,
  path?: string
): { valid: boolean; errors: SerializationError[] };

/**
 * Find references to environment variables (process.env.X,
 * import.meta.env.X, Deno.env.get('X')) in string values.
 * @param value - Value to scan
 * @param path - Root path in reports (default: 'props')
 */
export declare function detectEnvironmentVariables(
  value: unknown,
  path?: string
): { detected: boolean; warnings: EnvVarDetection[] };

/** Options of validatePropSerialization */
export interface PropSerializationOptions {
  /** Throw a RuntimeError on the first non-serializable value (default: false) */
  throwOnError?: boolean;
  /** Detect environment variables (default: true) */
  detectEnvVars?: boolean;
}

/** Result of validatePropSerialization */
export interface PropSerializationResult<T = unknown> {
  /** Whether no non-serializable value was found */
  valid: boolean;
  /** Non-serializable values (blocking) */
  errors: SerializationError[];
  /** Environment variable references (non-blocking) */
  warnings: EnvVarDetection[];
  /** The props, unchanged */
  sanitized: T;
}

/**
 * Validate that props can be serialized to a Client Component.
 * @param props - Props to validate
 * @param componentName - Component name, for messages
 * @param options - Validation options
 * @throws {RuntimeError} code 'PSC_NON_SERIALIZABLE' with throwOnError
 */
export declare function validatePropSerialization<T>(
  props: T,
  componentName: string,
  options?: PropSerializationOptions
): PropSerializationResult<T>;
