/**
 * Pulse Framework - Suspense Type Definitions
 * @module pulse-js-framework/runtime/suspense
 */

import type { Pulse } from './pulse.js';

export type ResourceState = 'unresolved' | 'pending' | 'ready' | 'refreshing' | 'errored';

export interface ResourceFetcherInfo<T> {
  /** Current value (from a previous load, initialValue or mutate) */
  value: T | undefined;
  /** True when called by refetch() */
  refetching: boolean;
  /** Aborted when a newer load starts or the resource is disposed */
  signal: AbortSignal | undefined;
}

export interface ResourceOptions<T> {
  /** Value before the first load resolves (state 'ready') */
  initialValue?: T;
  /** Set false to keep initialValue without fetching (e.g. hydrated SSR data) */
  fetchInitial?: boolean;
  /** Stable key for SSR state (defaults to the fetcher) */
  key?: string;
  /** Name for debugging */
  name?: string;
}

export interface Resource<T> {
  readonly value: Pulse<T | undefined>;
  readonly error: Pulse<unknown>;
  readonly state: Pulse<ResourceState>;
  readonly loading: Pulse<boolean>;
  /** Promise of the load in progress (or the last one) */
  readonly promise: Promise<T | undefined>;
  /** Read the value (tracked), same as value.get() */
  read(): T | undefined;
  /** Load again with the last source value */
  refetch(): Promise<T | undefined>;
  /** Set the value locally, cancelling the pending load */
  mutate(next: T | ((current: T | undefined) => T)): void;
  dispose(): void;
}

/** Source of a resource: null, undefined or false means "not ready" */
export type ResourceSource<S> = Pulse<S | null | undefined | false> | (() => S | null | undefined | false) | S;

export declare function createResource<T>(
  fetcher: (source: true, info: ResourceFetcherInfo<T>) => T | Promise<T>,
  options?: ResourceOptions<T>
): Resource<T>;
export declare function createResource<T, S>(
  source: ResourceSource<S>,
  fetcher: (source: S, info: ResourceFetcherInfo<T>) => T | Promise<T>,
  options?: ResourceOptions<T>
): Resource<T>;

/** What a view factory may return */
export type SuspenseView = Node | Node[] | string | null | undefined | false;

export interface SuspenseOptions {
  /** Loading view */
  fallback?: () => SuspenseView;
  /** Error view, with a callback that reloads the failed resources */
  error?: (error: unknown, retry: () => void) => SuspenseView;
}

export declare function Suspense(options: SuspenseOptions, content: () => SuspenseView | Array<Node | string>): DocumentFragment;

export interface Transition {
  readonly isPending: Pulse<boolean>;
  /** Run fn as a transition; resolves when the loads it triggered settle */
  start(fn: () => void): Promise<void>;
}

export declare function createTransition(): Transition;
export declare function startTransition(fn: () => void): Promise<void>;
export declare function isTransitionPending(): boolean;

declare const _default: {
  createResource: typeof createResource;
  Suspense: typeof Suspense;
  startTransition: typeof startTransition;
  createTransition: typeof createTransition;
  isTransitionPending: typeof isTransitionPending;
};

export default _default;
