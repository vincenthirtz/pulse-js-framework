/**
 * Pulse Framework - Testing utility type definitions
 * Designed for the Node.js built-in test runner (node:test).
 * @module pulse-js-framework/testing
 */

import type { Pulse, EffectOptions, ReactiveContextClass, pulse, effect, computed } from './pulse.js';
import type { MockDOMAdapter, EnhancedMockAdapter, MockElement, MockNode } from './dom-adapter.js';

/** The part of a node:test `TestContext` used for automatic cleanup */
export interface TestContextLike {
  after(fn: () => void | Promise<void>): void;
}

// ============================================================================
// setupTestDOM
// ============================================================================

export interface SetupTestDOMOptions {
  /** Use EnhancedMockAdapter instead of MockDOMAdapter (default false) */
  enhanced?: boolean;
  /** Reset the global reactive context on setup and cleanup (default true) */
  resetCtx?: boolean;
}

export interface TestDOM<A extends MockDOMAdapter = MockDOMAdapter> {
  /** The adapter installed with setAdapter() */
  adapter: A;
  /** Restore the default adapter (registered with `t.after()` when `t` is given) */
  cleanup(): void;
}

/**
 * Install a mock DOM adapter and reset the reactive context.
 * Cleanup is registered automatically when a node:test context is passed.
 */
export declare function setupTestDOM(
  t: TestContextLike | null | undefined,
  options: SetupTestDOMOptions & { enhanced: true }
): TestDOM<EnhancedMockAdapter>;
export declare function setupTestDOM(options: SetupTestDOMOptions & { enhanced: true }): TestDOM<EnhancedMockAdapter>;
export declare function setupTestDOM(t?: TestContextLike | null, options?: SetupTestDOMOptions): TestDOM;
export declare function setupTestDOM(options?: SetupTestDOMOptions): TestDOM;

// ============================================================================
// renderPulse
// ============================================================================

/** Component under test: returns the node to mount (e.g. from `el()`) */
export type TestComponentFn = () => MockNode | Node | null | undefined;

export interface RenderPulseOptions {
  /** Existing adapter; a new MockDOMAdapter is installed when omitted */
  adapter?: MockDOMAdapter;
}

export interface RenderResult {
  /** `div.pulse-test-container` appended to the mock body */
  container: MockElement;
  /** Adapter in use */
  adapter: MockDOMAdapter;
  /** Deepest element whose text matches; throws when none does */
  getByText(text: string | RegExp): MockElement;
  /** Deepest element whose text matches, or null */
  queryByText(text: string | RegExp): MockElement | null;
  /** container.querySelector(), or a tag-name match on direct children */
  getBySelector(selector: string): MockElement | null;
  /** container.querySelectorAll(), or [] when the adapter lacks it */
  getAll(selector: string): MockElement[];
  /** Empty the container and restore the adapter it installed */
  unmount(): void;
  /** Replace the container content with a new render */
  rerender(componentFn: TestComponentFn): void;
}

/** Render a component into a test container with query helpers */
export declare function renderPulse(componentFn: TestComponentFn, t?: TestContextLike | null, options?: RenderPulseOptions): RenderResult;
export declare function renderPulse(componentFn: TestComponentFn, options?: RenderPulseOptions): RenderResult;

// ============================================================================
// trackEffect
// ============================================================================

export interface EffectTracker<T> {
  /** Number of runs (the initial run included) */
  count: number;
  /** Return value of each run */
  values: T[];
  /** Stop the effect */
  dispose(): void;
  /** Clear count and values without stopping the effect */
  reset(): void;
  /** Resolve once the effect has run `n` times; rejects after timeoutMs (default 2000) */
  waitForRun(n: number, timeoutMs?: number): Promise<void>;
}

/**
 * Run an effect and record each execution.
 * A function returned by `fn` is also registered as the effect's cleanup.
 */
export declare function trackEffect<T>(fn: () => T, options?: EffectOptions): EffectTracker<T>;

// ============================================================================
// Assertions
// ============================================================================

/** Assert a signal's value (read with peek()) strictly equals `expected` */
export declare function assertSignal<T>(signal: Pick<Pulse<T>, 'peek'>, expected: T, message?: string): void;

/** Assert a signal's value (read with peek()) deeply equals `expected` */
export declare function assertSignalDeep<T>(signal: Pick<Pulse<T>, 'peek'>, expected: T, message?: string): void;

// ============================================================================
// spy
// ============================================================================

export interface SpyCall<A extends unknown[], R> {
  args: A;
  thisArg: unknown;
  returnValue: R;
  /** Date.now() at call time */
  timestamp: number;
}

/** Callable that records each call */
export interface Spy<A extends unknown[] = unknown[], R = unknown> {
  (...args: A): R;
  calls: SpyCall<A, R>[];
  readonly callCount: number;
  lastCall(): SpyCall<A, R> | undefined;
  /** Call record by 0-based index */
  nthCall(n: number): SpyCall<A, R> | undefined;
  /** Whether a call had exactly these arguments (compared with Object.is) */
  calledWith(...args: A): boolean;
  /** Clear calls and queued/fixed return values */
  reset(): void;
  /** Return this value from every call instead of running the implementation */
  mockReturnValue(value: R): this;
  /** Return this value from the next call (queued, takes precedence) */
  mockReturnValueOnce(value: R): this;
}

/** Create a spy wrapping an implementation */
export declare function spy<A extends unknown[], R>(impl: (...args: A) => R): Spy<A, R>;
/** Create a spy that returns undefined unless a return value is mocked */
export declare function spy<A extends unknown[] = unknown[], R = unknown>(): Spy<A, R>;

// ============================================================================
// Async helpers
// ============================================================================

/** Resolve after `ms` milliseconds */
export declare function sleep(ms: number): Promise<void>;

export interface WaitForOptions {
  /** Maximum wait in ms (default 2000) */
  timeout?: number;
  /** Poll interval in ms (default 10) */
  interval?: number;
  /** Error message on timeout */
  message?: string;
}

/**
 * Poll until `condition` returns a truthy value (sync or async; throws are
 * treated as falsy). Rejects on timeout.
 */
export declare function waitFor(condition: () => unknown, options?: WaitForOptions): Promise<void>;

// ============================================================================
// mockStorage
// ============================================================================

/** Web Storage-compatible mock */
export interface MockStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  clear(): void;
  key(index: number): string | null;
  readonly length: number;
}

export interface MockStorageOptions {
  /** Initial entries (values are converted to strings) */
  initial?: Record<string, string | number | boolean>;
}

export interface MockStorageResult {
  storage: MockStorage;
  /** Underlying entries */
  data: Record<string, string>;
  /** Install the mock as `globalThis[target]` (default 'localStorage') */
  install(target?: 'localStorage' | 'sessionStorage' | (string & {})): void;
  /** Restore every global replaced by install() */
  uninstall(): void;
  /** Clear entries and reset the spies */
  clear(): void;
  getItemSpy: Spy<[key: string], string | null>;
  setItemSpy: Spy<[key: string, value: string], void>;
  removeItemSpy: Spy<[key: string], void>;
}

/** Create a mock localStorage/sessionStorage with spied methods */
export declare function mockStorage(options?: MockStorageOptions): MockStorageResult;

// ============================================================================
// createTestContext / flushEffects
// ============================================================================

/** Isolated reactive context for one test */
export interface IsolatedTestContext {
  /** Underlying reactive context */
  ctx: ReactiveContextClass;
  /** Run code in this context */
  run<T>(fn: () => T): T;
  /** Clear effects and pending work */
  reset(): void;
  /** Alias for reset() */
  dispose(): void;
  /** pulse() created in this context */
  pulse: typeof pulse;
  /** effect() created in this context */
  effect: typeof effect;
  /** computed() created in this context */
  computed: typeof computed;
}

/** Create a private reactive context that does not affect other tests */
export declare function createTestContext(name?: string): IsolatedTestContext;

/** Synchronously flush pending batched effects */
export declare function flushEffects(): void;

// ============================================================================
// fireEvent
// ============================================================================

/** Extra properties copied onto the dispatched event object */
export interface FireEventInit {
  /** Default true (false for focus/blur) */
  bubbles?: boolean;
  /** Default true */
  cancelable?: boolean;
  [property: string]: unknown;
}

/**
 * Element to dispatch on. The event is a plain object, so this targets mock
 * nodes (a real DOM `dispatchEvent` rejects non-Event objects); `Node` is
 * accepted because `el()` is typed as returning HTMLElement.
 */
export type FireEventTarget = MockNode | Node;

/**
 * Dispatch an event on a mock element.
 * @returns false if a listener called preventDefault()
 */
export declare function fireEvent(element: FireEventTarget, eventType: string, init?: FireEventInit): boolean;
export declare namespace fireEvent {
  function click(element: FireEventTarget, init?: FireEventInit): boolean;
  function input(element: FireEventTarget, init?: FireEventInit): boolean;
  function change(element: FireEventTarget, init?: FireEventInit): boolean;
  function submit(element: FireEventTarget, init?: FireEventInit): boolean;
  /** Does not bubble by default */
  function focus(element: FireEventTarget, init?: FireEventInit): boolean;
  /** Does not bubble by default */
  function blur(element: FireEventTarget, init?: FireEventInit): boolean;
  function keydown(element: FireEventTarget, init?: FireEventInit): boolean;
  function keyup(element: FireEventTarget, init?: FireEventInit): boolean;
}
