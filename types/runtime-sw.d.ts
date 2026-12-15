/**
 * Pulse Framework - Service Worker registration (main thread) Type Definitions
 * @module pulse-js-framework/runtime/sw
 *
 * For the code running inside the service worker, see pulse-js-framework/sw.
 */

import { Pulse } from './pulse.js';

/** Options for registerServiceWorker() and useServiceWorker() */
export interface ServiceWorkerOptions {
  /** Registration scope (default '/') */
  scope?: string;
  /** Check for updates every N ms (default 0: never) */
  updateInterval?: number;
  /** Register right away (default true) */
  immediate?: boolean;
  /** A new worker is installed and waiting */
  onUpdate?: ((registration: ServiceWorkerRegistration) => void) | null;
  /** A new worker activated */
  onActivate?: ((registration: ServiceWorkerRegistration) => void) | null;
  /** Registration failed */
  onError?: ((error: Error) => void) | null;
}

/** Returned by registerServiceWorker() */
export interface ServiceWorkerHandle {
  /** Check for an update (null before registration or without support) */
  update(): Promise<ServiceWorkerRegistration | void | null>;
  /** Stop update checks and unregister; false when nothing was registered */
  unregister(): Promise<boolean>;
  /** The registration, once registered */
  readonly registration: ServiceWorkerRegistration | null;
}

/** Register a service worker and follow its lifecycle */
export declare function registerServiceWorker(url: string, options?: ServiceWorkerOptions): ServiceWorkerHandle;

/** Reactive service worker state, returned by useServiceWorker() */
export interface ServiceWorkerState {
  /** Whether service workers are supported */
  supported: boolean;
  registered: Pulse<boolean>;
  installing: Pulse<boolean>;
  waiting: Pulse<boolean>;
  active: Pulse<boolean>;
  /** A new version is waiting: offer a reload */
  updateAvailable: Pulse<boolean>;
  error: Pulse<Error | null>;
  update(): Promise<ServiceWorkerRegistration | void | null>;
  /** Ask the waiting worker to activate */
  skipWaiting(): Promise<void>;
  unregister(): Promise<boolean>;
}

/** Register a service worker and expose its state as pulses (update banners) */
export declare function useServiceWorker(url: string, options?: ServiceWorkerOptions): ServiceWorkerState;

declare const _default: {
  registerServiceWorker: typeof registerServiceWorker;
  useServiceWorker: typeof useServiceWorker;
};
export default _default;
