/**
 * Router correctness tests
 *
 * Regression tests for router bugs:
 * - paths carrying a query string or hash, hash mode query, base handling
 * - param names, malformed percent-encoding, bare wildcards
 * - overlapping navigations, redirect loops, push kept through redirects
 * - guards on the first load and on back/forward (with undo)
 * - outlet: stale async components, untracked handlers, loading state
 * - link() clicks and active state, lazy()/preload(), scroll restoration
 */

import { test, describe, beforeEach, mock } from 'node:test';
import assert from 'node:assert';

import { createDOM, createMockWindow } from './mock-dom.js';

const { document: mockDocument, Node } = createDOM('<!DOCTYPE html><html><body><div id="app"></div></body></html>');
const { window: mockWindow, resetHistory } = createMockWindow(mockDocument);

global.window = mockWindow;
global.document = mockDocument;
global.Node = Node;

const { createRouter, lazy, preload } = await import('../runtime/router.js');
const { el } = await import('../runtime/dom.js');
const { pulse } = await import('../runtime/pulse.js');

/** A promise with its resolve and reject functions */
function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

/** Let pending promise callbacks run */
const flush = () => new Promise((resolve) => setImmediate(resolve));

/** Start a router and stop it when the test ends */
function started(t, options) {
  const router = createRouter(options);
  const stop = router.start();
  t.after(stop);
  return router;
}

/** Current URL of the mock window */
function currentUrl() {
  return mockWindow.location.pathname + mockWindow.location.search + mockWindow.location.hash;
}

describe('router locations', () => {
  beforeEach(resetHistory);

  test('a path with a query string and hash is matched on its path', async (t) => {
    const router = started(t, { routes: { '/': () => el('p'), '/search': () => el('p', 'Search') } });
    assert.strictEqual(await router.navigate('/search?q=pulse&page=2#results'), true);
    assert.strictEqual(router.path.get(), '/search');
    assert.notStrictEqual(router.route.get(), null);
    assert.deepStrictEqual(router.query.get(), { q: 'pulse', page: '2' });
    assert.strictEqual(currentUrl(), '/search?q=pulse&page=2#results');
  });

  test('options.query is merged over the query of the path', async (t) => {
    const router = started(t, { routes: { '/': () => el('p'), '/list': () => el('p') } });
    await router.navigate('/list?sort=name&page=1', { query: { page: 3, filter: null } });
    assert.deepStrictEqual(router.query.get(), { sort: 'name', page: '3' });
  });

  test('hash mode reads the query from the hash', async (t) => {
    mockWindow.history.replaceState(null, '', '/#/search?q=x');
    const router = started(t, { mode: 'hash', routes: { '/': () => el('p'), '/search': () => el('p') } });
    await router.isReady();
    assert.strictEqual(router.path.get(), '/search');
    assert.deepStrictEqual(router.query.get(), { q: 'x' });
  });

  test('the base is only stripped on a segment boundary, with or without trailing slash', async (t) => {
    mockWindow.history.replaceState(null, '', '/app/users');
    const router = started(t, { base: '/app/', routes: { '/': () => el('p'), '/users': () => el('p') } });
    await router.isReady();
    assert.strictEqual(router.path.get(), '/users');
    await router.navigate('/');
    assert.strictEqual(mockWindow.location.pathname, '/app/');

    mockWindow.history.replaceState(null, '', '/application');
    const other = started(t, { base: '/app', routes: { '*': () => el('p') } });
    await other.isReady();
    assert.strictEqual(other.path.get(), '/application');
  });
});

describe('route matching', () => {
  beforeEach(resetHistory);

  test('routes sharing a prefix keep their own param names', async (t) => {
    const router = started(t, {
      routes: {
        '/': () => el('p'),
        '/users/:id': () => el('p'),
        '/users/:userId/edit': () => el('p')
      }
    });
    await router.navigate('/users/7/edit');
    assert.deepStrictEqual(router.params.get(), { userId: '7' });
    await router.navigate('/users/8');
    assert.deepStrictEqual(router.params.get(), { id: '8' });
  });

  test('malformed percent-encoding does not throw', async (t) => {
    const router = started(t, { routes: { '/': () => el('p'), '/tags/:tag': () => el('p') } });
    assert.strictEqual(await router.navigate('/tags/%E0%A4%A'), true);
    assert.strictEqual(router.params.get().tag, '%E0%A4%A');
    assert.deepStrictEqual(router.matchRoute('/tags/:tag', '/tags/%ZZ'), { tag: '%ZZ' });
  });

  test('a bare * at the end of a pattern is a wildcard', () => {
    const router = createRouter({ routes: { '/files/*': () => el('p') } });
    assert.deepStrictEqual(router.matchRoute('/files/*', '/files/a/b.txt'), { wildcard: 'a/b.txt' });
    assert.strictEqual(router.getMatchedRoutes('/files/a?x=1').length, 1);
  });

  test('isActive and link active state work segment by segment', async (t) => {
    const router = started(t, { routes: { '/': () => el('p'), '/users': () => el('p'), '/users-admin': () => el('p') } });
    await router.navigate('/users-admin');
    assert.strictEqual(router.isActive('/users'), false);
    assert.strictEqual(router.isActive('/users-admin?tab=1'), true);
    const prefixLink = router.link('/users', 'Users', { exact: false });
    const exactLink = router.link('/users-admin?tab=1', 'Admin');
    assert.ok(!prefixLink.classList.contains('active'));
    assert.ok(exactLink.classList.contains('active'));
    assert.strictEqual(exactLink.getAttribute('aria-current'), 'page');
  });
});

describe('navigation', () => {
  beforeEach(resetHistory);

  test('a newer navigation wins over a slower older one', async (t) => {
    const gate = deferred();
    const router = started(t, {
      routes: {
        '/': () => el('p'),
        '/slow': { handler: () => el('p'), beforeEnter: () => gate.promise },
        '/fast': () => el('p')
      }
    });
    await router.isReady();
    const slow = router.navigate('/slow');
    assert.strictEqual(await router.navigate('/fast'), true);
    gate.resolve(true);
    assert.strictEqual(await slow, false);
    assert.strictEqual(router.path.get(), '/fast');
    assert.strictEqual(mockWindow.location.pathname, '/fast');
    assert.strictEqual(router.loading.get(), false);
  });

  test('a redirect loop stops instead of recursing forever', async (t) => {
    const router = started(t, { routes: { '/': () => el('p'), '/a': () => el('p'), '/b': () => el('p') } });
    await router.isReady();
    router.beforeEach((to) => (to.path === '/a' ? '/b' : to.path === '/b' ? '/a' : undefined));
    assert.strictEqual(await router.navigate('/a'), false);
    assert.strictEqual(router.path.get(), '/');
    assert.strictEqual(router.loading.get(), false);
  });

  test('a redirect route keeps the push of the navigation', async (t) => {
    const router = started(t, { routes: { '/': () => el('p'), '/old': { redirect: '/new' }, '/new': () => el('p') } });
    await router.isReady();
    const before = mockWindow.history.length;
    await router.navigate('/old');
    assert.strictEqual(router.path.get(), '/new');
    assert.strictEqual(mockWindow.history.length, before + 1, 'the page we came from stays in history');
  });

  test('middleware meta does not leak into the route definition', async (t) => {
    const meta = { title: 'Page' };
    const router = started(t, {
      routes: { '/': () => el('p'), '/page': { handler: () => el('p'), meta } },
      middleware: [async (ctx, next) => { ctx.meta.visitedAt = 1; await next(); }]
    });
    await router.navigate('/page');
    assert.deepStrictEqual(router.meta.get(), { title: 'Page', visitedAt: 1 });
    assert.deepStrictEqual(meta, { title: 'Page' });
  });
});

describe('guards on load and on back/forward', () => {
  beforeEach(resetHistory);

  test('the first load follows redirect routes and runs guards', async (t) => {
    mockWindow.history.replaceState(null, '', '/admin?tab=2');
    const router = createRouter({
      routes: { '/': { redirect: '/home' }, '/home': () => el('p'), '/admin': () => el('p'), '/login': () => el('p') }
    });
    router.beforeEach((to) => (to.path === '/admin' ? '/login' : undefined));
    t.after(router.start());
    assert.strictEqual(await router.isReady(), true);
    assert.strictEqual(router.path.get(), '/login');
    assert.strictEqual(mockWindow.location.pathname, '/login');
  });

  test('a guard blocking Back keeps the page and puts the URL back', async (t) => {
    const router = started(t, { routes: { '/': () => el('p'), '/a': () => el('p'), '/b': () => el('p') } });
    await router.isReady();
    await router.navigate('/a');
    await router.navigate('/b');
    router.beforeEach((to) => to.path !== '/a');

    mockWindow.history.back();
    await flush();
    assert.strictEqual(router.path.get(), '/b');
    assert.strictEqual(mockWindow.location.pathname, '/b');

    // The undo is not taken for a user navigation: the next Back is handled
    router.beforeEach(() => true);
    mockWindow.history.back();
    await flush();
    assert.strictEqual(router.path.get(), '/b', 'still blocked by the first guard');
  });

  test('a guard throwing on Back is logged, not an unhandled rejection', async (t) => {
    const router = started(t, { routes: { '/': () => el('p'), '/a': () => el('p'), '/b': () => el('p') } });
    await router.isReady();
    await router.navigate('/a');
    await router.navigate('/b');
    router.beforeEach(() => { throw new Error('guard failed'); });
    const unhandled = mock.fn();
    process.on('unhandledRejection', unhandled);
    t.after(() => process.off('unhandledRejection', unhandled));

    mockWindow.history.back();
    await flush();
    await flush();
    assert.strictEqual(unhandled.mock.callCount(), 0);
    assert.strictEqual(router.path.get(), '/b');
    assert.strictEqual(mockWindow.location.pathname, '/b');
  });
});

describe('outlet', () => {
  beforeEach(resetHistory);

  test('an async component that resolves after leaving its route is not shown', async (t) => {
    const slow = deferred();
    const router = started(t, {
      routes: { '/': () => el('p', 'Home'), '/slow': () => slow.promise, '/fast': () => el('p', 'Fast') }
    });
    const container = mockDocument.createElement('div');
    router.outlet(container);
    await router.navigate('/slow');
    assert.strictEqual(router.loading.get(), true, 'loading while the component loads');
    await router.navigate('/fast');
    assert.strictEqual(router.loading.get(), false);
    slow.resolve(() => el('p', 'Slow'));
    await flush();
    assert.strictEqual(container.textContent, 'Fast');
  });

  test('a module with a default export is rendered', async (t) => {
    const router = started(t, {
      routes: { '/': () => el('p', 'Home'), '/mod': () => Promise.resolve({ default: () => el('p', 'Module') }) }
    });
    const container = mockDocument.createElement('div');
    router.outlet(container);
    await router.navigate('/mod');
    await flush();
    assert.strictEqual(container.textContent, 'Module');
    assert.strictEqual(router.loading.get(), false);
  });

  test('signals read by a route handler do not re-create the page', async (t) => {
    const count = pulse(0);
    let renders = 0;
    const router = started(t, {
      routes: { '/': () => { renders++; return el('p', `Count ${count.get()}`); } }
    });
    router.outlet(mockDocument.createElement('div'));
    await router.isReady();
    const before = renders;
    count.set(1);
    count.set(2);
    assert.strictEqual(renders, before);
  });
});

describe('link clicks', () => {
  beforeEach(resetHistory);

  test('modified, non-primary and target=_blank clicks are left to the browser', async (t) => {
    const router = started(t, { routes: { '/': () => el('p'), '/x': () => el('p') } });
    await router.isReady();
    const a = router.link('/x', 'X');
    const click = (props = {}) => {
      const event = { type: 'click', button: 0, defaultPrevented: false, preventDefault: mock.fn(), ...props };
      a.dispatchEvent(event);
      return event;
    };

    for (const props of [{ shiftKey: true }, { altKey: true }, { ctrlKey: true }, { button: 1 }, { defaultPrevented: true }]) {
      assert.strictEqual(click(props).preventDefault.mock.callCount(), 0, JSON.stringify(props));
    }
    a.setAttribute('target', '_blank');
    assert.strictEqual(click().preventDefault.mock.callCount(), 0, 'target=_blank');
    a.removeAttribute('target');

    assert.strictEqual(click().preventDefault.mock.callCount(), 1);
    await flush();
    assert.strictEqual(router.path.get(), '/x');
  });
});

describe('lazy and preload', () => {
  beforeEach(resetHistory);

  test('preload loads the module without rendering it', async () => {
    let renders = 0;
    let imports = 0;
    const Page = lazy(() => {
      imports++;
      return Promise.resolve({ default: () => { renders++; return el('p', 'Page'); } });
    });
    const module = await preload(Page);
    assert.strictEqual(typeof module.default, 'function');
    assert.strictEqual(imports, 1);
    assert.strictEqual(renders, 0);
    // Rendered from the cache, synchronously, without importing again
    const node = Page({});
    assert.strictEqual(node.textContent, 'Page');
    assert.strictEqual(imports, 1);
  });

  test('a default export with render() works on first load and from the cache', async () => {
    const Page = lazy(() => Promise.resolve({ default: { render: () => el('p', 'Rendered') } }), { timeout: 0 });
    const first = Page({});
    await flush();
    assert.strictEqual(first.textContent, 'Rendered');
    assert.strictEqual(Page({}).textContent, 'Rendered');
  });

  test('the load timeout timer is cleared once the module is loaded', async (t) => {
    const set = t.mock.method(globalThis, 'setTimeout');
    const clear = t.mock.method(globalThis, 'clearTimeout');
    const Page = lazy(() => Promise.resolve({ default: () => el('p') }), { timeout: 60000, delay: 0 });
    Page({});
    await flush();
    const timer = set.mock.calls.find((call) => call.arguments[1] === 60000)?.result;
    assert.ok(timer, 'a timeout timer was set');
    assert.ok(clear.mock.calls.some((call) => call.arguments[0] === timer));
  });
});

describe('scroll', () => {
  beforeEach(resetHistory);

  test('a new page starts at the top, Back restores the saved position', async (t) => {
    const calls = [];
    t.mock.method(mockWindow, 'scrollTo', (...args) => calls.push(args));
    const router = started(t, { routes: { '/': () => el('p'), '/a': () => el('p'), '/b': () => el('p') } });
    await router.isReady();
    await router.navigate('/a');
    mockWindow.scrollX = 0;
    mockWindow.scrollY = 500;
    await router.navigate('/b');
    mockWindow.scrollY = 0;
    // Visiting /a again from a link starts at the top
    calls.length = 0;
    await router.navigate('/a');
    assert.deepStrictEqual(calls.at(-1), [0, 0]);

    // Back to /b, then Back to /a restores where /a was left
    mockWindow.scrollY = 120;
    mockWindow.history.back();
    await flush();
    mockWindow.history.back();
    await flush();
    assert.strictEqual(router.path.get(), '/a');
    assert.deepStrictEqual(calls.at(-1), [0, 120]);
    mockWindow.scrollY = 0;
  });

  test('a hash scrolls to the element with that id', async (t) => {
    const target = mockDocument.createElement('section');
    target.scrollIntoView = mock.fn();
    t.mock.method(mockDocument, 'getElementById', (id) => (id === 'part 2' ? target : null));
    const router = started(t, { routes: { '/': () => el('p'), '/doc': () => el('p') } });
    await router.isReady();
    await router.navigate('/doc#part%202');
    assert.strictEqual(target.scrollIntoView.mock.callCount(), 1);
  });
});
