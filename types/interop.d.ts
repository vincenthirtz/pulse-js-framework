/**
 * Pulse Framework - Interop Type Definitions
 * @module pulse-js-framework/runtime/interop
 */

import type { Pulse, PulseObservable } from './pulse.js';

/** A pulse, or a function reading pulses (turned into a computed) */
export type PulseSource<T> = Pulse<T> | (() => T);

/**
 * Pulse fed by an external source, created by the `from*` functions.
 * Disposed automatically with the effect or component that created it.
 */
export type ExternalPulse<T> = Pulse<T> & {
  /** Last error from the source (terminal for observables and iterables) */
  readonly error: Pulse<unknown>;
  /** True once the source completed, failed terminally, or was disposed */
  readonly done: Pulse<boolean>;
  /** Stop listening to the source */
  dispose(): void;
};

/** Anything Observable-like: RxJS, zen-observable, TC39 draft */
export interface ObservableLike<T> {
  subscribe(observer: {
    next(value: T): void;
    error(error: unknown): void;
    complete(): void;
  }): { unsubscribe(): void } | (() => void);
}

/** Svelte store contract (readable) */
export interface ReadableStore<T> {
  subscribe(run: (value: T) => void): () => void;
}

/** Svelte store contract (writable) */
export interface WritableStore<T> extends ReadableStore<T> {
  set(value: T): void;
  update(fn: (value: T) => T): void;
}

/** Store accepted by fromStore (Svelte, nanostores...) */
export interface StoreLike<T> {
  subscribe(run: (value: T) => void): (() => void) | { unsubscribe(): void };
}

/** Node-style event emitter */
export interface EmitterLike {
  on(type: string, listener: (...args: any[]) => void): unknown;
  off?(type: string, listener: (...args: any[]) => void): unknown;
  removeListener?(type: string, listener: (...args: any[]) => void): unknown;
}

export interface FromEventOptions<T> extends AddEventListenerOptions {
  /** Turn the event (or the emitter arguments) into the stored value */
  map?: (...args: any[]) => T;
  /** Value before the first event */
  initial?: T;
}

/** Minimal shape of a TC39 Signal namespace (e.g. from 'signal-polyfill') */
export interface SignalNamespace {
  State: new (value: any, options?: any) => { get(): any; set(value: any): void };
  Computed: new <T>(fn: () => T, options?: any) => { get(): T };
  subtle: {
    untrack<T>(fn: () => T): T;
    Watcher: new (notify: () => void) => {
      watch(...signals: any[]): void;
      unwatch(...signals: any[]): void;
    };
  };
}

/** Any TC39 signal */
export interface SignalLike<T> {
  get(): T;
}

export declare function toObservable<T>(source: PulseSource<T>): PulseObservable<T>;

export declare function fromObservable<T>(observable: ObservableLike<T>): ExternalPulse<T | undefined>;
export declare function fromObservable<T>(observable: ObservableLike<T>, initialValue: T): ExternalPulse<T>;

/** Writable pulses give a writable store, computed pulses a readable one */
export declare function toStore<T>(source: Pulse<T>): ReadableStore<T> & Partial<WritableStore<T>>;

export declare function fromStore<T>(store: StoreLike<T>, initialValue?: T): ExternalPulse<T>;

export declare function toAsyncIterable<T>(
  source: PulseSource<T>,
  options?: { signal?: AbortSignal }
): AsyncIterable<T>;

export declare function fromAsyncIterable<T>(iterable: AsyncIterable<T>): ExternalPulse<T | undefined>;
export declare function fromAsyncIterable<T>(iterable: AsyncIterable<T>, initialValue: T): ExternalPulse<T>;

export declare function fromEvent<T = Event>(
  target: EventTarget | EmitterLike,
  type: string,
  options?: FromEventOptions<T>
): ExternalPulse<T>;

export declare function toSignal<T>(
  source: PulseSource<T>,
  options?: { Signal?: SignalNamespace; signal?: AbortSignal }
): SignalLike<T>;

export declare function fromSignal<T>(
  signal: SignalLike<T>,
  options?: { Signal?: SignalNamespace }
): ExternalPulse<T>;

declare const _default: {
  toObservable: typeof toObservable;
  fromObservable: typeof fromObservable;
  toStore: typeof toStore;
  fromStore: typeof fromStore;
  toAsyncIterable: typeof toAsyncIterable;
  fromAsyncIterable: typeof fromAsyncIterable;
  fromEvent: typeof fromEvent;
  toSignal: typeof toSignal;
  fromSignal: typeof fromSignal;
};

export default _default;
