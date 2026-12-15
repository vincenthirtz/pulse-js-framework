# Pulse Export Map

> Load this context file when checking import paths for any module.

## Export Map

```javascript
// Core reactivity
import { pulse, effect, computed, batch, watch, createState, memo, memoComputed, fromPromise } from 'pulse-js-framework/runtime';

// DOM helpers (includes auto-ARIA)
import { el, mount, on, text, bind, model, list, when, show, match, configureA11y, onMount, onUnmount, component } from 'pulse-js-framework/runtime';

// Interop (Observable/RxJS, Svelte stores, async iterables, events, TC39 signals)
import { toObservable, fromObservable, toStore, fromStore, toAsyncIterable, fromAsyncIterable, fromEvent, toSignal, fromSignal } from 'pulse-js-framework/runtime/interop';

// Suspense (resources, boundaries, transitions)
import { createResource, Suspense, startTransition, createTransition, isTransitionPending } from 'pulse-js-framework/runtime/suspense';

// Local-first (cross-tab sync, offline queue, optimistic updates)
import { syncTabs, createOfflineQueue, optimistic } from 'pulse-js-framework/runtime/sync';

// Web Components (also re-exported by 'pulse-js-framework/runtime')
import { defineElement, isValidElementName } from 'pulse-js-framework/runtime/element';

// Islands / partial hydration (island also re-exported by 'pulse-js-framework/runtime')
import { island, hydrateIslands, ISLAND_STRATEGIES } from 'pulse-js-framework/runtime/islands';

// Router
import { createRouter, lazy, preload, viewTransitionName } from 'pulse-js-framework/runtime/router';

// Store
import { createStore, createActions, createGetters, combineStores, createModuleStore, usePlugin, loggerPlugin, historyPlugin } from 'pulse-js-framework/runtime/store';

// Context API
import { createContext, useContext, Provider, Consumer, provideMany, useContextSelector, disposeContext } from 'pulse-js-framework/runtime/context';

// Form
import { useForm, useField, useFieldArray, useFileField, validators } from 'pulse-js-framework/runtime/form';

// Async
import { useAsync, useResource, usePolling, createVersionedAsync } from 'pulse-js-framework/runtime/async';

// HTTP
import { createHttp, http, HttpError, useHttp, useHttpResource } from 'pulse-js-framework/runtime/http';

// WebSocket
import { createWebSocket, useWebSocket, WebSocketError } from 'pulse-js-framework/runtime/websocket';

// GraphQL
import { createGraphQLClient, useQuery, useMutation, useSubscription, GraphQLError } from 'pulse-js-framework/runtime/graphql';

// Accessibility
import { announce, trapFocus, createPreferences, validateA11y } from 'pulse-js-framework/runtime/a11y';

// Native (mobile)
import { createNativeStorage, createDeviceInfo, NativeUI, NativeClipboard } from 'pulse-js-framework/runtime/native';

// HMR
import { createHMRContext } from 'pulse-js-framework/runtime/hmr';

// DevTools (development only)
import { enableDevTools, trackedPulse, trackedEffect, getDependencyGraph } from 'pulse-js-framework/runtime/devtools';

// SSR (Server-Side Rendering)
import { renderToString, renderToStringSync, hydrate, serializeState, deserializeState, isSSR, ClientOnly, ServerOnly } from 'pulse-js-framework/runtime/ssr';

// Streaming SSR
import { renderToStream, renderToReadableStream } from 'pulse-js-framework/runtime/ssr';

// SSR Mismatch Detection
import { diffNodes, logMismatches, MismatchType, getSuggestion } from 'pulse-js-framework/runtime/ssr';

// SSR Preload Hints
import { generatePreloadHints, getRoutePreloads, parseBuildManifest, createPreloadMiddleware, hintsToHTML } from 'pulse-js-framework/runtime/ssr';

// Server Components (React Server Components-style architecture)
import {
  // PSC Wire Format
  serializeToPSC, reconstructPSCTree, PSCNodeType,
  // Server Rendering
  renderServerComponent, renderServerComponentToHTML,
  // Client Component Loading
  loadClientComponent, preloadClientComponent, hydrateClientComponents,
  // Server Actions
  createActionInvoker, useServerAction, bindFormAction,
  registerServerAction, executeServerAction,
  // Middleware
  createServerActionMiddleware, createFastifyActionPlugin, createHonoActionMiddleware,
  // Security
  validatePropSecurity, sanitizeError, CSRFTokenStore, generateCSRFToken, validateCSRFToken,
  // Rate Limiting
  RateLimiter, RedisRateLimitStore, MemoryRateLimitStore,
  // Errors
  PSCError, PSCSerializationError, PSCSecurityError, PSCCSRFError, PSCRateLimitError
} from 'pulse-js-framework/runtime/server-components';

// Server Framework Adapters
import { createExpressMiddleware } from 'pulse-js-framework/server/express';
import { createHonoMiddleware } from 'pulse-js-framework/server/hono';
import { createFastifyPlugin } from 'pulse-js-framework/server/fastify';

// Build Tool Integrations (Server Components)
import pulseServerComponents from 'pulse-js-framework/vite/server-components';     // Vite
import { addServerComponentsSupport } from 'pulse-js-framework/webpack/server-components';  // Webpack
import rollupServerComponents from 'pulse-js-framework/rollup/server-components';  // Rollup

// Lite build (about 11.6 KB gzipped)
import { pulse, effect, computed, el, mount, list, when } from 'pulse-js-framework/runtime/lite';

// Logger
import { logger, createLogger, loggers, LogLevel, setLogLevel } from 'pulse-js-framework/runtime/logger';

// LRU Cache
import { LRUCache } from 'pulse-js-framework/runtime/lru-cache';

// Utils (security)
import { escapeHtml, sanitizeUrl, safeSetAttribute, debounce, throttle } from 'pulse-js-framework/runtime/utils';

// DOM Adapter (SSR/testing)
import { BrowserDOMAdapter, MockDOMAdapter, setAdapter, getAdapter } from 'pulse-js-framework/runtime/dom-adapter';

// Errors
import { PulseError, Errors, formatError, ParserError, RuntimeError } from 'pulse-js-framework/runtime/errors';

// Compiler (each sub-entry is typed)
import { compile, parse, tokenize, Transformer } from 'pulse-js-framework/compiler';
import { Lexer, TokenType } from 'pulse-js-framework/compiler/lexer';
import { Parser, NodeType } from 'pulse-js-framework/compiler/parser';
import { transform } from 'pulse-js-framework/compiler/transformer';
import { preprocessStyles, detectPreprocessor } from 'pulse-js-framework/compiler/preprocessor';

// Service worker: registration from the page, and helpers inside the worker
import { registerServiceWorker, useServiceWorker } from 'pulse-js-framework/runtime/sw';
import { createCacheStrategy, enableSkipWaiting } from 'pulse-js-framework/sw';

// Test utilities
import { renderPulse, fireEvent, flushEffects, setupTestDOM } from 'pulse-js-framework/testing';

// Package root: the runtime plus compile, parse, tokenize and VERSION
import { pulse, compile, VERSION } from 'pulse-js-framework';

// Every entry point ships declarations; npm run typecheck checks that each
// runtime export is declared and each declared value exists at runtime.

// Build tool integrations
import pulsePlugin from 'pulse-js-framework/vite';        // Vite plugin
import pulseLoader from 'pulse-js-framework/webpack';     // Webpack loader
import rollupPlugin from 'pulse-js-framework/rollup';     // Rollup plugin
import esbuildPlugin from 'pulse-js-framework/esbuild';   // ESBuild plugin
import parcelPlugin from 'pulse-js-framework/parcel';     // Parcel transformer
import swcPlugin from 'pulse-js-framework/swc';           // SWC plugin
```

