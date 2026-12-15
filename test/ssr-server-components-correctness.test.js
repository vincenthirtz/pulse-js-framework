/**
 * SSR and Server Components correctness tests
 *
 * Regression tests for bugs fixed in SSR and Server Components:
 * - async Server Components keep their DOM adapter across awaits
 * - render timers are cleared, errors keep their cause
 * - overlapping server renders keep their own context and SSR mode
 * - renderToStream preload hints, cookies on every server, env without process
 * - PSC client: fragment roots, unsafe attributes, rate limit headers
 * - rate limits shared through one store, Redis clients without setEx
 */

import { test, describe, mock, afterEach } from 'node:test';
import assert from 'node:assert';
import { fileURLToPath } from 'node:url';

import { el } from '../runtime/dom.js';
import { MockDOMAdapter, withAdapter, withAdapterAsync, getAdapter, setAdapterStorage, resetAdapter } from '../runtime/dom-adapter.js';
import { isSSRMode, enterSSRMode, exitSSRMode, setSSRMode } from '../runtime/pulse.js';
import { PulseError, RuntimeError } from '../runtime/errors.js';
import { renderToString, renderToStringSync } from '../runtime/ssr.js';
import { renderToStream } from '../runtime/ssr-stream.js';
import { useAsync } from '../runtime/async.js';
import {
  renderServerComponent,
  renderServerComponentToHTML,
  executeAsyncComponent
} from '../runtime/server-components/server.js';
import { reconstructPSCTree } from '../runtime/server-components/client.js';
import { registerAction, createActionInvoker, clearActionRegistry } from '../runtime/server-components/actions.js';
import { RateLimiter, MemoryRateLimitStore, RedisRateLimitStore } from '../runtime/server-components/security-ratelimit.js';
import { readEnv, isProductionEnv, setResponseCookie } from '../runtime/server-components/utils/http.js';
import { generateCSRFTokenForResponse } from '../runtime/server-components/actions-server.js';
import { PSCNodeType } from '../runtime/server-components/types.js';

/** A promise with its resolve function */
function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

// ============================================================================
// Async Server Components
// ============================================================================

describe('renderServerComponentToHTML', () => {
  test('renders an async component that creates elements after an await', async () => {
    async function Page({ name }) {
      await Promise.resolve();
      return el('h1', `Hello ${name}`);
    }
    const html = await renderServerComponentToHTML(Page, { name: 'Ada' });
    assert.strictEqual(html, '<h1>Hello Ada</h1>');
  });

  test('overlapping renders each keep their own adapter', async () => {
    const gateA = deferred();
    const gateB = deferred();
    async function Page({ name, gate }) {
      const title = el('h1', name);
      await gate.promise;
      return el('section', title, el('p', `${name} body`));
    }
    const a = renderServerComponentToHTML(Page, { name: 'A', gate: gateA });
    const b = renderServerComponentToHTML(Page, { name: 'B', gate: gateB });
    gateB.resolve();
    gateA.resolve();
    assert.deepStrictEqual(await Promise.all([a, b]), [
      '<section><h1>A</h1><p>A body</p></section>',
      '<section><h1>B</h1><p>B body</p></section>'
    ]);
  });

  test('renders an array of nodes and strings', async () => {
    const html = await renderServerComponentToHTML(() => ['x', el('b', 'y'), null]);
    assert.strictEqual(html, 'x<b>y</b>');
  });

  test('keeps the component error as cause', async () => {
    const boom = new TypeError('boom');
    await assert.rejects(
      renderServerComponentToHTML(function Broken() { throw boom; }),
      (error) => {
        assert.strictEqual(error.code, 'PSC_SERVER_RENDER_FAILED');
        assert.match(error.message, /Broken/);
        assert.strictEqual(error.cause, boom);
        return true;
      }
    );
  });

  test('times out with PSC_SERVER_RENDER_TIMEOUT', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const pending = renderServerComponentToHTML(() => new Promise(() => {}), {}, { timeout: 50 });
    t.mock.timers.tick(50);
    await assert.rejects(pending, { code: 'PSC_SERVER_RENDER_TIMEOUT' });
  });

  test('a component whose error message says "timed out" is not a timeout', async () => {
    await assert.rejects(
      renderServerComponent(async () => { throw new Error('upstream timed out'); }),
      { code: 'PSC_SERVER_RENDER_FAILED' }
    );
  });
});

describe('executeAsyncComponent', () => {
  test('clears its timeout timer once the component resolves', async (t) => {
    const set = t.mock.method(globalThis, 'setTimeout');
    const clear = t.mock.method(globalThis, 'clearTimeout');
    const result = await executeAsyncComponent(async () => 'done', {}, 60000);
    assert.strictEqual(result, 'done');
    const handle = set.mock.calls.at(-1).result;
    assert.ok(clear.mock.calls.some((call) => call.arguments[0] === handle));
  });

  test('wraps synchronous throws and keeps the cause', async () => {
    const boom = new Error('sync');
    await assert.rejects(
      executeAsyncComponent(() => { throw boom; }, {}),
      (error) => error.code === 'PSC_ASYNC_COMPONENT_FAILED' && error.cause === boom
    );
  });

  test('rejects a component that is not a function', async () => {
    await assert.rejects(executeAsyncComponent('nope', {}), { code: 'PSC_INVALID_COMPONENT' });
    // renderServerComponent must not crash reading component.name
    await assert.rejects(renderServerComponent(null), (error) => {
      assert.strictEqual(error.code, 'PSC_SERVER_RENDER_FAILED');
      assert.strictEqual(error.cause.code, 'PSC_INVALID_COMPONENT');
      return true;
    });
  });
});

// ============================================================================
// DOM adapter across awaits
// ============================================================================

describe('withAdapterAsync', () => {
  afterEach(() => {
    setAdapterStorage(null);
    resetAdapter();
  });

  test('keeps the adapter after an await and restores it afterwards', async () => {
    const outer = new MockDOMAdapter();
    const inner = new MockDOMAdapter();
    await withAdapter(outer, async () => {
      // A sync scope does not leak into an async one opened inside it
      await withAdapterAsync(inner, async () => {
        assert.strictEqual(getAdapter(), inner);
        await Promise.resolve();
        assert.strictEqual(getAdapter(), inner);
      });
    });
    assert.throws(() => getAdapter(), { code: 'DOM_ADAPTER_MISSING' });
  });

  test('a synchronous withAdapter inside wins over the async scope', async () => {
    const asyncAdapter = new MockDOMAdapter();
    const syncAdapter = new MockDOMAdapter();
    await withAdapterAsync(asyncAdapter, async () => {
      await Promise.resolve();
      assert.strictEqual(withAdapter(syncAdapter, () => getAdapter()), syncAdapter);
      assert.strictEqual(getAdapter(), asyncAdapter);
    });
  });

  test('uses a custom store given to setAdapterStorage', async () => {
    let current;
    const runs = [];
    setAdapterStorage({
      getStore: () => current,
      run(value, fn) {
        runs.push(value);
        const prev = current;
        current = value;
        try { return fn(); } finally { current = prev; }
      }
    });
    const adapter = new MockDOMAdapter();
    const seen = await withAdapterAsync(adapter, () => getAdapter());
    assert.strictEqual(seen, adapter);
    assert.deepStrictEqual(runs, [adapter]);
  });
});

// ============================================================================
// SSR mode and overlapping renders
// ============================================================================

describe('SSR mode', () => {
  afterEach(() => setSSRMode(false));

  test('stays on until every overlapping render has ended', () => {
    enterSSRMode();
    enterSSRMode();
    exitSSRMode();
    assert.strictEqual(isSSRMode(), true);
    exitSSRMode();
    assert.strictEqual(isSSRMode(), false);
    exitSSRMode();
    assert.strictEqual(isSSRMode(), false);
  });

  test('a nested renderToStringSync does not end the outer render', async () => {
    let modeAfterNested;
    const { html } = await renderToString(() => {
      const inner = renderToStringSync(() => el('i', 'inner'));
      modeAfterNested = isSSRMode();
      return el('div', inner);
    });
    assert.strictEqual(modeAfterNested, true);
    assert.strictEqual(html, '<div>&lt;i&gt;inner&lt;/i&gt;</div>');
    assert.strictEqual(isSSRMode(), false);
  });

  test('overlapping renderToString calls each get their own async data', async () => {
    const gates = { A: deferred(), B: deferred() };
    const loaders = {
      A: () => gates.A.promise.then(() => 'data A'),
      B: () => gates.B.promise.then(() => 'data B')
    };
    const page = (name) => () => {
      const { data } = useAsync(loaders[name]);
      return el('p', String(data.get() ?? 'loading'));
    };

    const a = renderToString(page('A'));
    const b = renderToString(page('B'));
    gates.B.resolve();
    await b.then(({ html }) => assert.strictEqual(html, '<p>data B</p>'));
    assert.strictEqual(isSSRMode(), true, 'render A is still running');
    gates.A.resolve();
    assert.strictEqual((await a).html, '<p>data A</p>');
    assert.strictEqual(isSSRMode(), false);
  });

  test('waiting for async data clears its timeout timer', async (t) => {
    const set = t.mock.method(globalThis, 'setTimeout');
    const clear = t.mock.method(globalThis, 'clearTimeout');
    const loader = async () => 'ok';
    const { html } = await renderToString(() => {
      const { data } = useAsync(loader);
      return el('p', String(data.get() ?? ''));
    }, { timeout: 60000 });
    assert.strictEqual(html, '<p>ok</p>');
    const handles = set.mock.calls.map((call) => call.result);
    const cleared = new Set(clear.mock.calls.map((call) => call.arguments[0]));
    assert.ok(handles.length > 0 && handles.every((h) => cleared.has(h)));
  });
});

// ============================================================================
// Streaming
// ============================================================================

describe('renderToStream', () => {
  async function readAll(stream) {
    return await new Response(stream).text();
  }

  const manifest = {
    routes: { '/': { entry: '/assets/main.js', css: ['/assets/main.css'] } }
  };

  test('inserts preload hints before </head>', async () => {
    const html = await readAll(renderToStream(() => el('main', 'hi'), {
      shellStart: '<html><head><title>x</title></head><body>',
      shellEnd: '</body></html>',
      generatePreloadHints: true,
      manifest,
      route: '/'
    }));
    const head = html.slice(0, html.indexOf('</head>'));
    assert.match(head, /<link rel="modulepreload" href="\/assets\/main\.js"/);
    assert.match(head, /<link rel="preload" href="\/assets\/main\.css" as="style"/);
    assert.match(html, /<main>hi<\/main><\/body><\/html>$/);
    assert.strictEqual(isSSRMode(), false);
  });

  test('without manifest and route, the shell is unchanged', async () => {
    const html = await readAll(renderToStream(() => el('main', 'hi'), {
      shellStart: '<head></head>',
      generatePreloadHints: true
    }));
    assert.strictEqual(html, '<head></head><main>hi</main>');
  });
});

// ============================================================================
// Cookies and environment
// ============================================================================

describe('setResponseCookie', () => {
  const options = { maxAge: 3600000, secure: true, sameSite: 'Strict' };

  test('Express res.cookie gets maxAge in milliseconds', () => {
    const calls = [];
    assert.strictEqual(setResponseCookie({ cookie: (...args) => calls.push(args) }, 'csrf', 'v', options), true);
    assert.strictEqual(calls[0][2].maxAge, 3600000);
    assert.strictEqual(calls[0][2].sameSite, 'strict');
  });

  test('@fastify/cookie setCookie gets maxAge in seconds', () => {
    const calls = [];
    setResponseCookie({ setCookie: (...args) => calls.push(args) }, 'csrf', 'v', options);
    assert.strictEqual(calls[0][2].maxAge, 3600);
  });

  test('Hono context appends a Set-Cookie header', () => {
    const calls = [];
    const c = { req: {}, header: (...args) => calls.push(args) };
    setResponseCookie(c, 'csrf', 'a b', options);
    assert.deepStrictEqual(calls, [[
      'Set-Cookie', 'csrf=a%20b; Path=/; Max-Age=3600; SameSite=Strict; Secure', { append: true }
    ]]);
  });

  test('Node ServerResponse keeps cookies already set', () => {
    const headers = { 'set-cookie': 'session=1' };
    const res = {
      getHeader: (name) => headers[name.toLowerCase()],
      setHeader: (name, value) => { headers[name.toLowerCase()] = value; }
    };
    setResponseCookie(res, 'csrf', 'v', {});
    assert.deepStrictEqual(headers['set-cookie'], ['session=1', 'csrf=v; Path=/; SameSite=Strict']);
  });

  test('Fetch Headers and unsupported targets', () => {
    const headers = new Headers();
    assert.strictEqual(setResponseCookie(headers, 'csrf', 'v', {}), true);
    assert.strictEqual(headers.get('set-cookie'), 'csrf=v; Path=/; SameSite=Strict');
    assert.strictEqual(setResponseCookie({}, 'csrf', 'v', {}), false);
    assert.strictEqual(setResponseCookie(null, 'csrf', 'v', {}), false);
  });

  test('generateCSRFTokenForResponse works with a Hono context', async () => {
    const calls = [];
    const token = await generateCSRFTokenForResponse({ req: {}, header: (...args) => calls.push(args) }, { secureCookie: false });
    assert.ok(token);
    assert.strictEqual(calls.length, 1);
    assert.ok(calls[0][1].startsWith(`csrf-token=${encodeURIComponent(token)};`));
    assert.ok(!calls[0][1].includes('Secure'));
  });
});

describe('readEnv', () => {
  test('returns undefined when there is no process global', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'process');
    const saved = globalThis.process;
    Object.defineProperty(globalThis, 'process', { value: undefined, configurable: true, writable: true });
    try {
      assert.strictEqual(readEnv('NODE_ENV'), undefined);
      assert.strictEqual(isProductionEnv(), false);
    } finally {
      Object.defineProperty(globalThis, 'process', descriptor);
    }
    assert.strictEqual(globalThis.process, saved);
  });
});

// ============================================================================
// Browser bundle
// ============================================================================

describe('browser bundle', () => {
  test('the server-components entry bundles for the browser', async (t) => {
    let esbuild;
    try {
      esbuild = await import('esbuild');
    } catch {
      t.skip('esbuild is not installed');
      return;
    }
    const entry = fileURLToPath(new URL('../runtime/server-components/index.js', import.meta.url));
    const result = await esbuild.build({
      entryPoints: [entry],
      bundle: true,
      write: false,
      platform: 'browser',
      format: 'esm',
      logLevel: 'silent'
    });
    assert.strictEqual(result.errors.length, 0);
    const code = result.outputFiles[0].text;
    assert.ok(!/from\s*["'](node:)?(crypto|async_hooks)["']/.test(code));
  });
});

// ============================================================================
// PSC client
// ============================================================================

describe('reconstructPSCTree', () => {
  test('a fragment root becomes one DocumentFragment', async () => {
    const adapter = new MockDOMAdapter();
    const root = await withAdapterAsync(adapter, () => reconstructPSCTree({
      version: '1.0',
      root: {
        type: PSCNodeType.FRAGMENT,
        children: [
          { type: PSCNodeType.ELEMENT, tag: 'p', props: {}, children: [{ type: PSCNodeType.TEXT, value: 'a' }] },
          { type: PSCNodeType.TEXT, value: 'b' }
        ]
      }
    }));
    assert.ok(!Array.isArray(root));
    assert.strictEqual(root.childNodes.length, 2);
  });

  test('drops event handler attributes and javascript: URLs', async () => {
    const adapter = new MockDOMAdapter();
    const root = await withAdapterAsync(adapter, () => reconstructPSCTree({
      version: '1.0',
      root: {
        type: PSCNodeType.ELEMENT,
        tag: 'a',
        props: { href: 'javascript:alert(1)', onclick: 'alert(2)', title: 'ok', class: 'link' },
        children: []
      }
    }));
    assert.strictEqual(root.getAttribute('href'), null);
    assert.strictEqual(root.getAttribute('onclick'), null);
    assert.strictEqual(root.getAttribute('title'), 'ok');
    assert.strictEqual(root.getAttribute('class'), 'link');
  });
});

describe('Server Action rate limit response', () => {
  afterEach(() => {
    clearActionRegistry();
  });

  test('resetAt is a timestamp and an HTTP-date Retry-After is understood', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-01-01T00:00:00Z') });
    registerAction('limited', { endpoint: '/_actions' });
    t.mock.method(globalThis, 'fetch', async () => new Response('{"reason":"User rate limit exceeded"}', {
      status: 429,
      headers: {
        'Retry-After': 'Thu, 01 Jan 2026 00:00:30 GMT',
        'X-RateLimit-Reset': '2026-01-01T00:01:00.000Z',
        'X-RateLimit-Limit': '5'
      }
    }));
    const invoke = createActionInvoker('limited', { autoRetry: false });
    await assert.rejects(invoke(), (error) => {
      assert.strictEqual(error.name, 'PSCRateLimitError');
      assert.strictEqual(error.retryAfter, 30000);
      assert.strictEqual(error.resetAt, Date.parse('2026-01-01T00:01:00Z'));
      assert.strictEqual(error.limit, 5);
      return true;
    });
  });
});

// ============================================================================
// Rate limiting with a shared store
// ============================================================================

describe('RateLimiter with a shared store', () => {
  test('two servers sharing one store enforce one limit', async () => {
    const store = new MemoryRateLimitStore();
    const options = { perUser: { maxRequests: 2, windowMs: 60000 }, store };
    const serverA = new RateLimiter(options);
    const serverB = new RateLimiter(options);
    try {
      assert.strictEqual((await serverA.check({ ip: '10.0.0.1' })).allowed, true);
      assert.strictEqual((await serverB.check({ ip: '10.0.0.1' })).allowed, true);
      assert.strictEqual((await serverA.check({ ip: '10.0.0.1' })).allowed, false);
      assert.strictEqual((await serverB.check({ ip: '10.0.0.1' })).allowed, false);
    } finally {
      store.dispose();
    }
  });

  test('RedisRateLimitStore works with ioredis-style and set-only clients', async () => {
    const calls = [];
    const ioredis = { setex: async (...args) => calls.push(['setex', ...args]), get: async () => null };
    await new RedisRateLimitStore(ioredis, { prefix: 'p:' }).set('k', { a: 1 }, 1500);
    const plain = { set: async (...args) => calls.push(['set', ...args]), get: async () => null };
    await new RedisRateLimitStore(plain, { prefix: 'p:' }).set('k', { a: 1 }, 1500);
    assert.deepStrictEqual(calls, [
      ['setex', 'p:k', 2, '{"a":1}'],
      ['set', 'p:k', '{"a":1}', 'PX', 1500]
    ]);
  });
});

// ============================================================================
// Errors
// ============================================================================

describe('PulseError cause', () => {
  test('keeps options.cause, and has none when not given', () => {
    const cause = new Error('root');
    assert.strictEqual(new RuntimeError('x', { cause }).cause, cause);
    assert.ok(!('cause' in new PulseError('y')));
  });
});
