/**
 * Pulse Framework - Mobile native bridge type definitions
 *
 * `pulse-js-framework/mobile` is a browser script with no exports: importing
 * it (or loading it with a `<script>` tag) installs the `PulseMobile` global
 * used by Pulse Android/iOS apps, with web fallbacks. For the reactive,
 * validated wrapper see `pulse-js-framework/runtime/native`.
 *
 * @module pulse-js-framework/mobile
 */

import type { Platform, NetworkStatus } from './native.js';

export type { Platform, NetworkStatus } from './native.js';

/** Device information (native fields depend on the platform) */
export interface MobileDeviceInfo {
  platform: string;
  /** Web fallback only */
  userAgent?: string;
  /** Web fallback only */
  language?: string;
  /** Web fallback only */
  online?: boolean;
  [key: string]: unknown;
}

/** Payload of onNetworkChange callbacks (`type` only for native events) */
export interface NetworkChange {
  connected: boolean;
  type?: string;
}

/** Key-value storage: native storage in apps, localStorage on the web */
export interface PulseMobileStorage {
  setItem(key: string, value: string): Promise<void>;
  getItem(key: string): Promise<string | null>;
  removeItem(key: string): Promise<void>;
  clear(): Promise<void>;
  keys(): Promise<string[]>;
  /** JSON-parsed value, or null when missing or invalid */
  getObject<T = unknown>(key: string): Promise<T | null>;
  /** Store a value as JSON */
  setObject(key: string, value: unknown): Promise<void>;
}

export interface PulseMobileDevice {
  getInfo(): Promise<MobileDeviceInfo>;
  getNetworkStatus(): Promise<NetworkStatus>;
  /** Listen to connectivity changes (listeners cannot be removed) */
  onNetworkChange(callback: (status: NetworkChange) => void): void;
}

export interface PulseMobileUI {
  /** Native toast, or a temporary fixed-position element on the web */
  showToast(message: string, isLong?: boolean): Promise<void>;
  /** Vibrate for `duration` ms (default 100) */
  vibrate(duration?: number): Promise<void>;
}

export interface PulseMobileClipboard {
  copy(text: string): Promise<void>;
  read(): Promise<string>;
}

export interface PulseMobileApp {
  /** Exit the app (Android only; warns elsewhere) */
  exit(): Promise<void>;
  /** Minimize the app (native only; warns on the web) */
  minimize(): Promise<void>;
  /** Called when the app is hidden or paused (listeners cannot be removed) */
  onPause(callback: () => void): void;
  /** Called when the app becomes visible again (listeners cannot be removed) */
  onResume(callback: () => void): void;
  /** Called on the Android back button (`pulse:backButton` event) */
  onBackButton(callback: (event: Event) => void): void;
}

/** The `PulseMobile` global installed by the bridge script */
export interface PulseMobileBridge {
  readonly isNative: boolean;
  readonly isAndroid: boolean;
  readonly isIOS: boolean;
  readonly platform: Platform;
  Storage: PulseMobileStorage;
  Device: PulseMobileDevice;
  UI: PulseMobileUI;
  Clipboard: PulseMobileClipboard;
  App: PulseMobileApp;
}

/** Response sent by the iOS host to `__pulseNativeCallback` */
export interface NativeCallbackResponse {
  success: boolean;
  data?: unknown;
  error?: string;
}

/** Detail of the `pulse:ready` window event */
export interface PulseReadyDetail {
  platform: Platform;
}

declare global {
  /** Native bridge installed by `pulse-js-framework/mobile` */
  var PulseMobile: PulseMobileBridge;
  /** Dispatch `pulse:ready` (called by the native host once the bridge is ready; automatic on the web) */
  var initPulseNative: () => void;
  /** Resolve a pending iOS bridge call (called by the native host) */
  var __pulseNativeCallback: (id: string, response: NativeCallbackResponse) => void;
}
