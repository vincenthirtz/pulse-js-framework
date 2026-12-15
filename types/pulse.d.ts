/**
 * Pulse Framework - Core Reactivity Type Definitions
 * @module pulse-js-framework/runtime
 */

/** Equality function for comparing values */
export type EqualsFn<T> = (a: T, b: T) => boolean;

/** Pulse options */
export interface PulseOptions<T> {
  equals?: EqualsFn<T>;
}

/** Computed options */
export interface ComputedOptions {
  lazy?: boolean;
}

/** Memo options */
export interface MemoOptions<T> {
  equals?: EqualsFn<T>;
}

/** MemoComputed options */
export interface MemoComputedOptions<T> {
  deps?: unknown[];
  equals?: EqualsFn<T>;
}

/**
 * Reactive value container (signal)
 */
export declare class Pulse<T = unknown> {
  constructor(value: T, options?: PulseOptions<T>);

  /** Read value and track dependency */
  get(): T;

  /** Read value without tracking dependency */
  peek(): T;

  /** Set new value and notify subscribers */
  set(newValue: T): void;

  /** Update value using function */
  update(fn: (value: T) => T): void;

  /** Subscribe to changes, returns unsubscribe function */
  subscribe(fn: (value: T) => void): () => void;

  /** Create derived pulse */
  derive<U>(fn: (value: T) => U): Pulse<U>;

  /** Cleanup (for computed pulses) */
  dispose(): void;

  /**
   * Observable interop (RxJS `from()`, TC39 Observable draft): emits the
   * current value, then each change.
   */
  '@@observable'(): PulseObservable<T>;

  /**
   * Async iteration: the current value, then each change, conflated to the
   * latest value. Breaking out of the loop stops tracking.
   */
  [Symbol.asyncIterator](): AsyncIterableIterator<T>;
}

/** Observer accepted by PulseObservable#subscribe */
export interface PulseObserver<T> {
  next?(value: T): void;
  error?(error: unknown): void;
  complete?(): void;
}

/** Subscription returned by PulseObservable#subscribe */
export interface PulseSubscription {
  unsubscribe(): void;
  readonly closed: boolean;
}

/** Observable view of a pulse (pulses never error nor complete) */
export interface PulseObservable<T> {
  subscribe(observer: PulseObserver<T>): PulseSubscription;
  subscribe(next: (value: T) => void, error?: (error: unknown) => void, complete?: () => void): PulseSubscription;
  '@@observable'(): PulseObservable<T>;
}

/**
 * Create a reactive value
 */
export declare function pulse<T>(value: T, options?: PulseOptions<T>): Pulse<T>;

/**
 * Create a computed (derived) reactive value
 */
export declare function computed<T>(fn: () => T, options?: ComputedOptions): Pulse<T>;

/** Options for effect() */
export interface EffectOptions {
  /** Custom effect identifier for debugging */
  id?: string;
  /** Error handler for this effect */
  onError?: (error: EffectError) => void;
}

/**
 * Create a side effect that runs when dependencies change.
 * A function returned by `fn` is a cleanup, run before the next run and on dispose.
 * @returns Dispose function
 */
export declare function effect(fn: () => void | (() => void), options?: EffectOptions): () => void;

/**
 * Batch multiple updates into a single effect run
 * @returns The return value of fn
 */
export declare function batch<T>(fn: () => T): T;

/**
 * Watch specific pulses and run callback on change.
 * Values are passed as arrays, even for a single source:
 * `watch(count, ([next], [prev]) => ...)`.
 * The callback runs once immediately; pulses it reads are not tracked.
 * @returns Cleanup function
 */
export declare function watch<T>(
  source: Pulse<T>,
  callback: (newValues: [T], oldValues: [T]) => void
): () => void;
export declare function watch<T extends readonly Pulse<unknown>[]>(
  sources: T,
  callback: (
    newValues: { [K in keyof T]: T[K] extends Pulse<infer U> ? U : never },
    oldValues: { [K in keyof T]: T[K] extends Pulse<infer U> ? U : never }
  ) => void
): () => void;

/** State object with reactive properties */
export interface ReactiveState<T extends Record<string, unknown>> {
  /** Access raw pulses */
  $pulses: { [K in keyof T]: Pulse<T[K]> };
  /** Get pulse by key */
  $pulse<K extends keyof T>(key: K): Pulse<T[K]>;
}

/**
 * Create reactive state object from plain object
 */
export declare function createState<T extends Record<string, unknown>>(
  obj: T
): T & ReactiveState<T>;

/**
 * Memoize a function based on arguments
 */
export declare function memo<T extends (...args: unknown[]) => unknown>(
  fn: T,
  options?: MemoOptions<ReturnType<T>>
): T;

/**
 * Create memoized computed value
 */
export declare function memoComputed<T>(
  fn: () => T,
  options?: MemoComputedOptions<T>
): Pulse<T>;

/** Promise result state */
export interface PromiseState<T> {
  value: Pulse<T | undefined>;
  loading: Pulse<boolean>;
  error: Pulse<Error | null>;
}

/**
 * Create reactive values from a promise
 */
export declare function fromPromise<T>(
  promise: Promise<T>,
  initialValue?: T
): PromiseState<T>;

/**
 * Read pulses without creating dependencies
 */
export declare function untrack<T>(fn: () => T): T;

/**
 * Register cleanup function for current effect
 */
export declare function onCleanup(fn: () => void): void;

/** Effect function with dependency tracking */
export interface EffectFn {
  run: () => void;
  dependencies: Set<Pulse>;
  cleanups: (() => void)[];
}

/**
 * Reactive context - holds global tracking state.
 * Exposed for testing and advanced use cases.
 */
export interface ReactiveContext {
  /** Currently executing effect for dependency tracking */
  currentEffect: EffectFn | null;
  /** Nesting depth of batch() calls */
  batchDepth: number;
  /** Effects queued during batch */
  pendingEffects: Set<EffectFn>;
  /** Flag to prevent recursive effect flushing */
  isRunningEffects: boolean;
}

/**
 * Global reactive context
 * @deprecated Use globalContext instead
 */
export declare const context: ReactiveContextClass;

/**
 * Global reactive context instance
 */
export declare const globalContext: ReactiveContextClass;

/**
 * Reactive context class for isolated state management (testing, SSR)
 */
export declare class ReactiveContextClass {
  readonly name: string;
  currentEffect: EffectFn | null;
  batchDepth: number;
  pendingEffects: Set<EffectFn>;
  isRunningEffects: boolean;

  constructor(options?: { name?: string });

  /** Run a function within this context */
  run<T>(fn: () => T): T;

  /** Reset context to initial state */
  reset(): void;
}

/**
 * Reset the reactive context to initial state.
 * Use this in tests to ensure isolation between test cases.
 */
export declare function resetContext(): void;

/**
 * Create an isolated reactive context for testing or SSR
 */
export declare function createContext(options?: { name?: string }): ReactiveContextClass;

/**
 * Get the currently active reactive context
 */
export declare function getActiveContext(): ReactiveContextClass;

/**
 * Run a function within a specific reactive context
 */
export declare function withContext<T>(ctx: ReactiveContextClass, fn: () => T): T;

/**
 * Effect error with context information
 */
export declare class EffectError extends Error {
  readonly effectId: string | null;
  readonly phase: 'cleanup' | 'execution' | 'unknown';
  readonly dependencyCount: number;
  readonly cause: Error | null;
}

/**
 * Register a global error handler for effect errors (null to clear)
 * @returns The previous handler, to restore it later
 */
export declare function onEffectError(
  handler: ((error: EffectError) => void) | null
): ((error: EffectError) => void) | null;

/**
 * Create a reactive prop from component props object
 */
export declare function useProp<T>(props: Record<string, unknown>, name: string, defaultValue?: T): Pulse<T>;

/** HMR support - set the current module for effect tracking */
export declare function setCurrentModule(moduleId: string): void;

/** HMR support - clear the current module */
export declare function clearCurrentModule(): void;

/** HMR support - dispose all effects registered to a module */
export declare function disposeModule(moduleId: string): void;
