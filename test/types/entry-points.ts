/**
 * Usage checks for entry points whose declarations are wired through the
 * package.json "exports" map (imported by package name on purpose, so a
 * missing or wrong "types" condition fails here).
 */

import { renderToString, renderToStream, ClientOnly, ServerOnly, MismatchType, createPreloadMiddleware } from 'pulse-js-framework/runtime/ssr';
import { LRUCache } from 'pulse-js-framework/runtime/lru-cache';
import LRUCacheDefault from 'pulse-js-framework/runtime/lru-cache';
import { escapeHtml, sanitizeUrl } from 'pulse-js-framework/runtime/utils';
import utils from 'pulse-js-framework/runtime/utils';
import { MockDOMAdapter, setAdapter, getAdapter, resetAdapter } from 'pulse-js-framework/runtime/dom-adapter';
import { trackedPulse, enableDevTools } from 'pulse-js-framework/runtime/devtools';
import { createLogger, setLogLevel, LogLevel } from 'pulse-js-framework/runtime/logger/prod';
import { createLogger as createDevLogger } from 'pulse-js-framework/runtime/logger/dev';
import { getPlatform, isNativeAvailable } from 'pulse-js-framework/runtime/native';
import type { Platform } from 'pulse-js-framework/runtime/native';
import { PulseError, Errors } from 'pulse-js-framework/core/errors';

// SSR
async function ssr(): Promise<string> {
  const { html } = await renderToString(() => null);
  const stream: ReadableStream<Uint8Array> = renderToStream(() => null, {
    shellStart: '<html><body>',
    shellEnd: '</body></html>',
    onBoundaryError: (id: number, error: Error) => void [id, error]
  });
  void stream;
  const onClient: HTMLDivElement | Comment = ClientOnly(() => document.createElement('div'));
  const onServer: string | Comment = ServerOnly(() => 'server');
  void [onClient, onServer];
  const tag: 'tag' = MismatchType.TAG;
  void tag;
  const hints: string = createPreloadMiddleware('{"routes":{}}')('/');
  return html + hints;
}
void ssr;

// LRU cache
const cache = new LRUCache<string, number>(10, { trackMetrics: true });
cache.set('a', 1);
const hit: number | undefined = cache.get('a');
const hitRate: number = cache.getMetrics().hitRate;
cache.resetMetrics();
cache.setMetricsTracking(false);
const sameClass: typeof LRUCache = LRUCacheDefault;
void [hit, hitRate, sameClass];

// Utils
const safe: string = escapeHtml('<b>');
const url: string | null = sanitizeUrl('javascript:alert(1)');
const inBrowser: boolean = utils.isBrowser();
void [safe, url, inBrowser];

// DOM adapter
const mock = new MockDOMAdapter();
setAdapter(mock);
const node = mock.createElement('div');
node.setAttribute('id', 'x');
const names: string[] = node.getAttributeNames();
void [names, getAdapter()];
resetAdapter();

// Devtools
const tracked = trackedPulse(0, 'counter');
tracked.set(tracked.get() + 1);
enableDevTools({});

// Logger (prod and dev share the same declarations)
setLogLevel(LogLevel.WARN);
createLogger('app').warn('message');
createDevLogger('app').info('message');

// Native
const platform: Platform = getPlatform();
const native: boolean = isNativeAvailable();
void [platform, native];

// Core errors
const err = new PulseError('boom', { code: 'TEST' });
const code: string = err.code;
void [code, Errors];
