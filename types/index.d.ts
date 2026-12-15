/**
 * Pulse Framework - Type Definitions
 * @module pulse-js-framework/runtime
 *
 * Mirrors runtime/index.js: every runtime module is re-exported, so each
 * module's declarations are the single source of truth.
 */

export * from './pulse.js';
export * from './dom.js';
export * from './router.js';
export * from './store.js';
export * from './context.js';
export * from './async.js';
export * from './form.js';
export * from './http.js';
export * from './websocket.js';
export * from './graphql.js';
export * from './ssr.js';
export * from './a11y.js';
export * from './native.js';
export * from './logger.js';
export * from './utils.js';
export * from './errors.js';
export * from './lru-cache.js';
export * from './dom-adapter.js';
export * from './sse.js';
export * from './persistence.js';
export * from './animation.js';
export * from './i18n.js';
export * from './runtime-sw.js';
export * from './element.js';
export * from './islands.js';

// Names exported by two modules above, resolved as in runtime/index.js
export { createContext } from './context.js';
export { setSSRMode } from './pulse.js';
// Type names declared by two modules
export type { TransitionOptions } from './dom.js';

// Module namespaces (default exports)
export { default as PulseCore } from './pulse.js';
export { default as PulseDOM } from './dom.js';
export { default as PulseRouter } from './router.js';
export { default as PulseStore } from './store.js';
export { default as PulseContext } from './context.js';
export { default as PulseAsync } from './async.js';
export { default as PulseForm } from './form.js';
export { default as PulseHttp } from './http.js';
export { default as PulseWebSocket } from './websocket.js';
export { default as PulseGraphQL } from './graphql.js';
export { default as PulseSSR } from './ssr.js';
export { default as PulseA11y } from './a11y.js';
export { default as PulseNative } from './native.js';
export { default as PulseLogger } from './logger.js';
export { default as PulseSSE } from './sse.js';
export { default as PulsePersistence } from './persistence.js';
export { default as PulseAnimation } from './animation.js';
export { default as PulseI18n } from './i18n.js';
export { default as PulseSW } from './runtime-sw.js';

// Types of modules outside the runtime entry, kept for compatibility
export type { HMRContext } from './hmr.js';
export type {
  Position,
  Mapping,
  SourceMapV3,
  OriginalPosition,
  SourceMapGenerator,
  SourceMapConsumer
} from './sourcemap.js';
