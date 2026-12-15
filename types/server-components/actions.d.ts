/**
 * Pulse Framework - Server Actions: client runtime
 * @module pulse-js-framework/runtime/server-components
 */

import type { Pulse } from '../pulse.js';

/** Endpoint of a registered Server Action */
export interface ActionConfig {
  /** RPC endpoint (default: '/_actions') */
  endpoint: string;
  /** HTTP method (default: 'POST') */
  method: string;
}

/**
 * Register a Server Action on the client (usually injected at build time).
 * @param actionId - Action ID, e.g. 'UserForm$createUser'
 * @param config - Endpoint and method
 */
export declare function registerAction(actionId: string, config?: Partial<ActionConfig>): void;

/** Get the configuration of a registered action, or null */
export declare function getActionConfig(actionId: string): ActionConfig | null;

/** Remove every registered action (for tests) */
export declare function clearActionRegistry(): void;

/** Options of createActionInvoker */
export interface ActionInvokerOptions {
  /** Maximum retries when rate limited (HTTP 429) (default: 3) */
  maxRetries?: number;
  /** Retry automatically after Retry-After when rate limited (default: true) */
  autoRetry?: boolean;
}

/**
 * Create a function invoking a registered Server Action: POSTs
 * `{ args }` as JSON with the action ID and CSRF token headers, and resolves
 * with the JSON response.
 * @param actionId - Action ID
 * @param options - Retry options
 * @throws {PSCRateLimitError} When still rate limited after the retries
 * @example
 * const createUser = createActionInvoker<[{ name: string }], { id: number }>('UserForm$createUser');
 * const user = await createUser({ name: 'John' });
 */
export declare function createActionInvoker<TArgs extends unknown[] = unknown[], TResult = unknown>(
  actionId: string,
  options?: ActionInvokerOptions
): (...args: TArgs) => Promise<TResult>;

/** Reactive state and controls returned by useServerAction */
export interface UseServerActionReturn<TArgs extends unknown[] = unknown[], TResult = unknown> {
  /** Invoke the action; rejects (and sets error) on failure */
  invoke(...args: TArgs): Promise<TResult>;
  /** Result of the last successful call */
  data: Pulse<TResult | null>;
  /** Whether a call is in progress */
  loading: Pulse<boolean>;
  /** Error of the last failed call */
  error: Pulse<Error | null>;
  /** Reset data, loading and error */
  reset(): void;
}

/**
 * Reactive wrapper of a Server Action, by function or registered ID.
 * @example
 * const { invoke, data, loading, error } = useServerAction(createUser);
 * await invoke({ name: 'John' });
 */
export declare function useServerAction<F extends (...args: never[]) => unknown>(
  action: F
): UseServerActionReturn<Parameters<F>, Awaited<ReturnType<F>>>;
export declare function useServerAction<TArgs extends unknown[] = unknown[], TResult = unknown>(
  actionId: string
): UseServerActionReturn<TArgs, TResult>;

/** Options of bindFormAction */
export interface BindFormActionOptions<TResult = unknown> {
  /** Reset the form after a successful submission (default: true) */
  resetOnSuccess?: boolean;
  /** Called with the action result */
  onSuccess?: ((result: TResult) => void) | null;
  /** Called on failure (default: console.error and alert()) */
  onError?: ((error: Error) => void) | null;
}

/**
 * Submit a form through a Server Action (progressive enhancement). The action
 * receives the form fields as an object; the submit button is disabled while
 * submitting.
 * @param form - Form element
 * @param action - Server Action function or registered ID
 * @param options - Callbacks and reset behavior
 * @returns Cleanup function removing the submit listener
 * @example
 * const cleanup = bindFormAction(form, 'createUser', {
 *   onSuccess: (user) => console.log('Created', user)
 * });
 */
export declare function bindFormAction<TResult = unknown>(
  form: HTMLFormElement,
  action: string | ((data: Record<string, FormDataEntryValue>) => TResult | Promise<TResult>),
  options?: BindFormActionOptions<TResult>
): () => void;
