/**
 * Pulse Framework - Server Components: prop security (secrets, XSS, size)
 * @module pulse-js-framework/runtime/server-components
 */

import type { EnvVarDetection } from './security-validation.js';

/** Size limits of the props sent to Client Components */
export declare const PROP_SIZE_LIMITS: {
  /** Maximum object nesting depth */
  readonly MAX_DEPTH: 20;
  /** Maximum length of a string */
  readonly MAX_STRING_LENGTH: 100000;
  /** Maximum array length */
  readonly MAX_ARRAY_LENGTH: 10000;
  /** Maximum keys of an object */
  readonly MAX_OBJECT_KEYS: 1000;
  /** Maximum JSON size of the props */
  readonly MAX_TOTAL_SIZE: 1000000;
};

/** A potential secret found in props */
export interface DetectedSecret {
  /** Property path, e.g. 'props.user.apiKey' */
  path: string;
  /** Value preview (first 20 characters) */
  value: string;
  /** Matching pattern */
  pattern: string;
  /** Whether the key name or the value matched */
  type: 'key' | 'value';
}

/** An environment variable reference reported by validatePropSecurity */
export interface EnvVarSecurityWarning extends EnvVarDetection {
  type: 'env-var';
  severity: 'warning';
}

/**
 * Find potential secrets (API keys, tokens, passwords, private keys...)
 * in the keys and values of an object.
 * @param obj - Value to scan
 * @param path - Root path in reports (default: 'props')
 */
export declare function detectSecrets(obj: unknown, path?: string): DetectedSecret[];

/**
 * Neutralize XSS patterns (script tags, event handlers, javascript:,
 * vbscript: and unsafe data: URLs) in string values.
 * Objects and arrays are mutated in place.
 * @param props - Props to sanitize
 * @param componentId - Component ID, for warnings
 * @returns The sanitized props (the same object for objects and arrays)
 */
export declare function sanitizePropsForXSS<T>(props: T, componentId: string): T;

/**
 * Enforce PROP_SIZE_LIMITS.
 * @throws {RuntimeError} code 'PSC_PROP_DEPTH_EXCEEDED', 'PSC_STRING_TOO_LARGE',
 *   'PSC_ARRAY_TOO_LARGE', 'PSC_OBJECT_TOO_LARGE' or 'PSC_PROPS_TOO_LARGE'
 */
export declare function validatePropSizeLimits(props: unknown, componentId: string): void;

/** Options of validatePropSecurity */
export interface PropSecurityOptions {
  /** Detect secrets (default: true) */
  detectSecrets?: boolean;
  /** Sanitize XSS patterns (default: true) */
  sanitizeXSS?: boolean;
  /** Enforce size limits (default: true) */
  validateSizes?: boolean;
  /** Detect environment variables (default: true) */
  detectEnvVars?: boolean;
  /** Report detected secrets as an error instead of a warning (default: false) */
  throwOnSecrets?: boolean;
}

/** Result of validatePropSecurity */
export interface SecurityValidationResult<T = unknown> {
  /** Whether no blocking error was found */
  valid: boolean;
  /** Detected secrets and environment variables (non-blocking) */
  warnings: Array<DetectedSecret | EnvVarSecurityWarning>;
  /** Blocking errors (size limits, secrets with throwOnSecrets) */
  errors: Error[];
  /** Props with XSS patterns neutralized */
  sanitized: T;
}

/**
 * Run every prop security check: secrets, XSS, sizes, environment variables.
 * Errors are collected, not thrown.
 * @example
 * const result = validatePropSecurity(props, 'UserCard');
 * if (!result.valid) throw result.errors[0];
 * send(result.sanitized);
 */
export declare function validatePropSecurity<T>(
  props: T,
  componentId: string,
  options?: PropSecurityOptions
): SecurityValidationResult<T>;
