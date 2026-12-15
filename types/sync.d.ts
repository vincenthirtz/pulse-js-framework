/**
 * Pulse Framework - Local-first (Sync) Type Definitions
 * @module pulse-js-framework/runtime/sync
 */

import type { Pulse } from './pulse.js';

/** Store created by createStore() (structural) */
export interface SyncableStore {
  $getState(): Record<string, unknown>;
  $setState(updates: Record<string, unknown>): void;
  $pulses?: Record<string, Pulse<unknown>>;
}

/** Minimal BroadcastChannel constructor */
export type BroadcastChannelLike = new (name: string) => {
  postMessage(message: unknown): void;
  close(): void;
  onmessage: ((event: { data: unknown }) => void) | null;
};

export interface SyncTabsOptions {
  /** Channel name shared by the tabs to sync */
  channel: string;
  /** Store keys to sync (default: all) */
  include?: string[];
  /** Store keys not to sync */
  exclude?: string[];
  /** BroadcastChannel implementation (default: global); null disables sync */
  BroadcastChannel?: BroadcastChannelLike | null;
}

export interface SyncTabsHandle {
  readonly tabId: string;
  /** False when BroadcastChannel is unavailable (nothing is synced) */
  readonly supported: boolean;
  dispose(): void;
}

export declare function syncTabs(target: Pulse<any> | SyncableStore, options: SyncTabsOptions): SyncTabsHandle;

/** Persistence adapter subset used by the queue */
export interface QueueStorageAdapter {
  getItem(key: string): Promise<unknown> | unknown;
  setItem(key: string, value: unknown): Promise<void> | void;
}

export interface QueuedMutation<P = unknown> {
  id: string;
  name: string;
  payload: P;
  /** Coalescing key: a newer item with the same key replaces this one */
  key: string | null;
  attempts: number;
  createdAt: number;
}

export interface FailedMutation<P = unknown> extends QueuedMutation<P> {
  error: string;
}

export interface OfflineQueueOptions {
  /** Mutation name -> async handler */
  handlers?: Record<string, (payload: any, item: QueuedMutation) => unknown | Promise<unknown>>;
  /** Persistence adapter (e.g. createIndexedDBAdapter()); memory only if omitted */
  adapter?: QueueStorageAdapter | null;
  /** Storage key (default 'pulse-offline-queue') */
  key?: string;
  /** Online state (default: navigator.onLine + online/offline events) */
  online?: Pulse<boolean> | (() => boolean);
  /** Attempts before an item moves to failed (default 5) */
  maxAttempts?: number;
  /** Delay before retry n, in ms (default: 1s doubling, max 30s) */
  retryDelay?: (attempt: number) => number;
  /** Timer used for retries; returns a cancel function */
  schedule?: (fn: () => void, delay: number) => () => void;
  /** Called on each failed attempt */
  onError?: (error: unknown, item: QueuedMutation) => void;
}

export interface OfflineQueue {
  readonly pending: Pulse<QueuedMutation[]>;
  readonly failed: Pulse<FailedMutation[]>;
  readonly flushing: Pulse<boolean>;
  readonly size: Pulse<number>;
  /** Resolves once the stored queue is loaded */
  readonly ready: Promise<void>;
  /** Add a mutation; resolves once stored (not once sent) */
  enqueue(name: string, payload?: unknown, options?: { key?: string }): Promise<void>;
  /** Send queued mutations now (no-op while offline) */
  flush(): Promise<void>;
  /** Move failed items back to the queue and flush */
  retryFailed(): Promise<void>;
  /** Remove pending and failed items */
  clear(): Promise<void>;
  dispose(): void;
}

export declare function createOfflineQueue(options?: OfflineQueueOptions): OfflineQueue;

export interface OptimisticOptions {
  /** Called after a rollback; conflicts lists keys changed meanwhile (kept) */
  onRollback?: (info: { error: unknown; conflicts: string[] }) => void;
}

/** Optimistic update of a pulse */
export declare function optimistic<T, R>(
  target: Pulse<T>,
  update: T | ((current: T) => T),
  commit: (value: T) => R | Promise<R>,
  options?: OptimisticOptions
): Promise<R>;
/** Optimistic update of a store (partial state) */
export declare function optimistic<R>(
  target: SyncableStore,
  update: Record<string, unknown> | ((state: Record<string, any>) => Record<string, unknown>),
  commit: (state: Record<string, any>) => R | Promise<R>,
  options?: OptimisticOptions
): Promise<R>;

declare const _default: {
  syncTabs: typeof syncTabs;
  createOfflineQueue: typeof createOfflineQueue;
  optimistic: typeof optimistic;
};

export default _default;
