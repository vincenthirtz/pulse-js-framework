/**
 * Router integration of the View Transitions API.
 */

import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { createDOM, createMockWindow } from './mock-dom.js';

const { document: mockDocument, Node } = createDOM('<!DOCTYPE html><html><body><div id="app"></div></body></html>');
const { window: mockWindow, resetHistory } = createMockWindow(mockDocument);

global.window = mockWindow;
global.document = mockDocument;
global.Node = Node;
global.requestAnimationFrame = fn => setTimeout(fn, 0).unref();

const { createRouter, viewTransitionName } = await import('../runtime/router.js');
const { el } = await import('../runtime/dom.js');
const { pulse } = await import('../runtime/pulse.js');

/** Fake document.startViewTransition recording its calls */
function installViewTransitions({ levelTwo = true } = {}) {
  const calls = [];
  mockDocument.startViewTransition = arg => {
    if (!levelTwo && typeof arg !== 'function') throw new TypeError('callback expected');
    const update = typeof arg === 'function' ? arg : arg.update;
    const call = { types: typeof arg === 'function' ? null : arg.types, contentDuringUpdate: null };
    calls.push(call);
    const updateCallbackDone = Promise.resolve().then(update);
    return {
      updateCallbackDone,
      ready: updateCallbackDone,
      finished: updateCallbackDone.then(() => undefined),
      skipTransition() {}
    };
  };
  return calls;
}

function setReducedMotion(reduce) {
  mockWindow.matchMedia = query => ({
    matches: reduce && query.includes('prefers-reduced-motion: reduce'),
    media: query
  });
}

describe('Router view transitions', () => {
  let container;

  beforeEach(() => {
    resetHistory();
    setReducedMotion(false);
    container = mockDocument.createElement('div');
  });

  afterEach(() => {
    delete mockDocument.startViewTransition;
    delete mockWindow.matchMedia;
  });

  function makeRouter(options = {}) {
    const router = createRouter({
      routes: {
        '/': () => el('p', 'home'),
        '/about': () => el('p', 'about'),
        '/plain': { handler: () => el('p', 'plain'), meta: { viewTransition: false } },
        '/async': () => Promise.resolve(() => el('p', 'async page'))
      },
      ...options
    });
    router.outlet(container);
    router.start();
    return router;
  }

  test('navigations run inside startViewTransition with direction types', async () => {
    const calls = installViewTransitions();
    const router = makeRouter({ viewTransitions: true });
    await router.navigate('/about');
    assert.strictEqual(calls.length, 1);
    assert.deepStrictEqual(calls[0].types, ['pulse-forward']);
    assert.strictEqual(container.textContent, 'about');
    assert.strictEqual(mockDocument.documentElement.dataset.pulseNavigation, 'forward');
  });

  test('replace navigations use the replace type', async () => {
    const calls = installViewTransitions();
    const router = makeRouter({ viewTransitions: true });
    await router.navigate('/about', { replace: true });
    assert.deepStrictEqual(calls[0].types, ['pulse-replace']);
  });

  test('custom types are added, from an array or a function', async () => {
    const calls = installViewTransitions();
    const router = makeRouter({
      viewTransitions: { types: ({ to, direction }) => [`to${to.path.replace('/', '-')}`, direction] }
    });
    await router.navigate('/about');
    assert.deepStrictEqual(calls[0].types, ['pulse-forward', 'to-about', 'forward']);
  });

  test('back navigation is detected from the history index', async () => {
    const calls = installViewTransitions();
    const router = makeRouter({ viewTransitions: true });
    await router.navigate('/about');
    await router.navigate('/');
    mockWindow.history.back();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepStrictEqual(calls.at(-1).types, ['pulse-back']);
    assert.strictEqual(container.textContent, 'about');
    mockWindow.history.forward();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepStrictEqual(calls.at(-1).types, ['pulse-forward']);
  });

  test('the update waits for async route components', async () => {
    installViewTransitions();
    const router = makeRouter({ viewTransitions: true });
    await router.navigate('/async');
    assert.strictEqual(container.textContent, 'async page');
  });

  test('falls back to the callback form without transition types support', async () => {
    const calls = installViewTransitions({ levelTwo: false });
    const router = makeRouter({ viewTransitions: true });
    await router.navigate('/about');
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0].types, null);
    assert.strictEqual(container.textContent, 'about');
  });

  test('disabled by default, per navigation, per route and for reduced motion', async () => {
    const calls = installViewTransitions();
    const plainRouter = makeRouter();
    await plainRouter.navigate('/about');
    assert.strictEqual(calls.length, 0);

    const router = makeRouter({ viewTransitions: true });
    await router.navigate('/about', { viewTransition: false });
    await router.navigate('/plain');
    assert.strictEqual(calls.length, 0);
    assert.strictEqual(container.textContent, 'plain');

    setReducedMotion(true);
    await router.navigate('/');
    assert.strictEqual(calls.length, 0);

    const motionRouter = makeRouter({ viewTransitions: { respectReducedMotion: false } });
    await motionRouter.navigate('/about');
    assert.strictEqual(calls.length, 1);
  });

  test('works without browser support', async () => {
    const router = makeRouter({ viewTransitions: true });
    await router.navigate('/about');
    assert.strictEqual(container.textContent, 'about');
    assert.strictEqual(router.viewTransition.get(), null);
  });

  test('exposes the running transition', async () => {
    installViewTransitions();
    const router = makeRouter({ viewTransitions: true });
    const navigation = router.navigate('/about');
    await navigation;
    // Cleared once finished
    await new Promise(resolve => setImmediate(resolve));
    assert.strictEqual(router.viewTransition.get(), null);
  });

  test('CSS route transitions are skipped inside a view transition', async () => {
    installViewTransitions();
    const router = makeRouter({ viewTransitions: true, transition: { duration: 50 } });
    await router.navigate('/about');
    const view = container.firstChild;
    assert.strictEqual(view.className.includes('route-enter'), false);
  });
});

describe('viewTransitionName', () => {
  test('sets, updates and clears the name', () => {
    const name = pulse('card-1');
    const node = viewTransitionName(el('div'), name);
    assert.strictEqual(node.style.viewTransitionName, 'card-1');
    name.set('card-2');
    assert.strictEqual(node.style.viewTransitionName, 'card-2');
    name.set(null);
    assert.strictEqual(node.style.viewTransitionName, '');
    assert.strictEqual(viewTransitionName(el('img'), 'hero').style.viewTransitionName, 'hero');
  });
});
