/**
 * Async UI tests: createResource, Suspense boundaries, transitions, SSR.
 */

import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { pulse, effect } from '../runtime/pulse.js';
import { setAdapter, resetAdapter, MockDOMAdapter } from '../runtime/dom-adapter.js';
import {
  createResource,
  Suspense,
  startTransition,
  createTransition,
  isTransitionPending
} from '../runtime/suspense.js';
import { renderToString } from '../runtime/ssr.js';

/** Promise resolved or rejected by the test */
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Let promise callbacks run */
const settle = () => new Promise(resolve => setImmediate(resolve));

/** Text of a mock node tree */
function textOf(node) {
  if (node.nodeType === 3) return node.data ?? node.textContent ?? '';
  if (node.nodeType === 8) return '';
  return (node.childNodes || []).map(textOf).join('');
}

describe('createResource', () => {
  test('loads data and exposes state', async () => {
    const request = deferred();
    const resource = createResource(() => request.promise);
    assert.strictEqual(resource.state.get(), 'pending');
    assert.strictEqual(resource.loading.get(), true);
    assert.strictEqual(resource.value.get(), undefined);
    request.resolve({ name: 'Ada' });
    await settle();
    assert.strictEqual(resource.state.get(), 'ready');
    assert.strictEqual(resource.loading.get(), false);
    assert.deepStrictEqual(resource.read(), { name: 'Ada' });
  });

  test('synchronous fetchers resolve immediately', () => {
    const resource = createResource(() => 42);
    assert.strictEqual(resource.state.get(), 'ready');
    assert.strictEqual(resource.value.get(), 42);
  });

  test('exposes errors, then recovers on refetch', async () => {
    let attempt = 0;
    const resource = createResource(async () => {
      attempt++;
      if (attempt === 1) throw new Error('offline');
      return 'ok';
    });
    await settle();
    assert.strictEqual(resource.state.get(), 'errored');
    assert.strictEqual(resource.error.get().message, 'offline');
    await resource.refetch();
    assert.strictEqual(resource.state.get(), 'ready');
    assert.strictEqual(resource.value.get(), 'ok');
    assert.strictEqual(resource.error.get(), undefined);
  });

  test('a throwing fetcher is reported as an error', () => {
    const resource = createResource(() => {
      throw new TypeError('bad');
    });
    assert.strictEqual(resource.state.get(), 'errored');
    assert.ok(resource.error.get() instanceof TypeError);
  });

  test('refetches when the source changes, aborting the previous load', async () => {
    const id = pulse(1);
    const requests = new Map();
    const signals = [];
    const resource = createResource(id, (value, { signal }) => {
      signals.push(signal);
      const request = deferred();
      requests.set(value, request);
      return request.promise;
    });
    id.set(2);
    assert.strictEqual(signals[0].aborted, true);
    assert.strictEqual(signals[1].aborted, false);
    // The stale response arrives last and must be ignored
    requests.get(2).resolve('two');
    await settle();
    requests.get(1).resolve('one');
    await settle();
    assert.strictEqual(resource.value.get(), 'two');
  });

  test('a null source does not fetch', async () => {
    const id = pulse(null);
    let calls = 0;
    const resource = createResource(id, async value => {
      calls++;
      return value * 10;
    });
    assert.strictEqual(calls, 0);
    assert.strictEqual(resource.state.get(), 'unresolved');
    id.set(3);
    await settle();
    assert.strictEqual(calls, 1);
    assert.strictEqual(resource.value.get(), 30);
  });

  test('refetch passes refetching and the current value', async () => {
    const seen = [];
    const resource = createResource(async (_, info) => {
      seen.push({ refetching: info.refetching, value: info.value });
      return seen.length;
    });
    await settle();
    resource.refetch();
    assert.strictEqual(resource.state.get(), 'refreshing');
    await settle();
    assert.deepStrictEqual(seen, [
      { refetching: false, value: undefined },
      { refetching: true, value: 1 }
    ]);
  });

  test('initialValue with fetchInitial: false skips the first load', async () => {
    let calls = 0;
    const resource = createResource(async () => {
      calls++;
      return 'fresh';
    }, { initialValue: 'hydrated', fetchInitial: false });
    assert.strictEqual(resource.state.get(), 'ready');
    assert.strictEqual(resource.value.get(), 'hydrated');
    assert.strictEqual(calls, 0);
    await resource.refetch();
    assert.strictEqual(resource.value.get(), 'fresh');
  });

  test('mutate sets the value and cancels the pending load', async () => {
    const request = deferred();
    const resource = createResource(() => request.promise);
    resource.mutate('optimistic');
    request.resolve('server');
    await settle();
    assert.strictEqual(resource.value.get(), 'optimistic');
    resource.mutate(v => v + '!');
    assert.strictEqual(resource.value.get(), 'optimistic!');
  });

  test('dispose aborts and stops following the source', async () => {
    const id = pulse(1);
    let lastSignal;
    let calls = 0;
    const resource = createResource(id, (value, { signal }) => {
      calls++;
      lastSignal = signal;
      return deferred().promise;
    });
    resource.dispose();
    assert.strictEqual(lastSignal.aborted, true);
    id.set(2);
    assert.strictEqual(calls, 1);
  });

  test('is disposed with the effect that created it', () => {
    const id = pulse(1);
    let calls = 0;
    const stop = effect(() => {
      createResource(id, () => {
        calls++;
        return 'x';
      });
    });
    stop();
    id.set(2);
    assert.strictEqual(calls, 1);
  });

  test('rejects a missing fetcher', () => {
    assert.throws(() => createResource(pulse(1)), TypeError);
  });
});

describe('Suspense', () => {
  let adapter;

  beforeEach(() => {
    adapter = new MockDOMAdapter();
    setAdapter(adapter);
  });

  afterEach(() => {
    resetAdapter();
  });

  function mountBoundary(options, content) {
    const root = adapter.createElement('div');
    adapter.appendChild(root, Suspense(options, content));
    return root;
  }

  test('shows the fallback until resources load', async () => {
    const request = deferred();
    const root = mountBoundary({ fallback: () => 'Loading...' }, () => {
      const user = createResource(() => request.promise);
      const node = adapter.createTextNode('');
      effect(() => adapter.setTextContent(node, `Hello ${user.value.get() ?? ''}`));
      return node;
    });
    assert.strictEqual(textOf(root), 'Loading...');
    request.resolve('Ada');
    await settle();
    assert.strictEqual(textOf(root), 'Hello Ada');
  });

  test('waits for every resource of the boundary', async () => {
    const a = deferred();
    const b = deferred();
    const root = mountBoundary({ fallback: () => '...' }, () => {
      createResource(() => a.promise);
      createResource(() => b.promise);
      return 'done';
    });
    a.resolve(1);
    await settle();
    assert.strictEqual(textOf(root), '...');
    b.resolve(2);
    await settle();
    assert.strictEqual(textOf(root), 'done');
  });

  test('content without resources is shown directly', () => {
    const root = mountBoundary({ fallback: () => 'never' }, () => adapter.createTextNode('static'));
    assert.strictEqual(textOf(root), 'static');
  });

  test('shows the error view, and retry reloads', async () => {
    let attempt = 0;
    let retryFn;
    const root = mountBoundary({
      fallback: () => 'Loading',
      error: (err, retry) => {
        retryFn = retry;
        return `Failed: ${err.message}`;
      }
    }, () => {
      createResource(async () => {
        attempt++;
        if (attempt === 1) throw new Error('500');
        return 'data';
      });
      return 'Loaded';
    });
    await settle();
    assert.strictEqual(textOf(root), 'Failed: 500');
    retryFn();
    assert.strictEqual(textOf(root), 'Loading');
    await settle();
    assert.strictEqual(textOf(root), 'Loaded');
  });

  test('a later load shows the fallback again', async () => {
    const id = pulse(1);
    const requests = [];
    const root = mountBoundary({ fallback: () => 'Loading' }, () => {
      createResource(id, () => {
        const request = deferred();
        requests.push(request);
        return request.promise;
      });
      return 'Content';
    });
    requests[0].resolve();
    await settle();
    assert.strictEqual(textOf(root), 'Content');
    id.set(2);
    assert.strictEqual(textOf(root), 'Loading');
    requests[1].resolve();
    await settle();
    assert.strictEqual(textOf(root), 'Content');
  });

  test('nested boundaries suspend independently', async () => {
    const outer = deferred();
    const inner = deferred();
    const root = mountBoundary({ fallback: () => 'outer...' }, () => {
      createResource(() => outer.promise);
      return [
        adapter.createTextNode('A'),
        Suspense({ fallback: () => 'inner...' }, () => {
          createResource(() => inner.promise);
          return 'B';
        })
      ];
    });
    assert.strictEqual(textOf(root), 'outer...');
    outer.resolve();
    await settle();
    assert.strictEqual(textOf(root), 'Ainner...');
    inner.resolve();
    await settle();
    assert.strictEqual(textOf(root), 'AB');
  });

  test('rejects a missing content function', () => {
    assert.throws(() => Suspense({}, null), TypeError);
  });
});

describe('Transitions', () => {
  let adapter;

  beforeEach(() => {
    adapter = new MockDOMAdapter();
    setAdapter(adapter);
  });

  afterEach(() => {
    resetAdapter();
  });

  test('startTransition keeps revealed content while loading', async () => {
    const page = pulse(1);
    const requests = [];
    const root = adapter.createElement('div');
    let resource;
    adapter.appendChild(root, Suspense({ fallback: () => 'Loading' }, () => {
      resource = createResource(page, value => {
        const request = deferred();
        requests.push({ request, value });
        return request.promise;
      });
      const node = adapter.createTextNode('');
      effect(() => adapter.setTextContent(node, `Page ${resource.value.get() ?? ''}`));
      return node;
    }));
    requests[0].request.resolve(1);
    await settle();
    assert.strictEqual(textOf(root), 'Page 1');

    const done = startTransition(() => page.set(2));
    assert.strictEqual(isTransitionPending(), true);
    assert.strictEqual(textOf(root), 'Page 1');
    requests[1].request.resolve(2);
    await done;
    assert.strictEqual(isTransitionPending(), false);
    assert.strictEqual(textOf(root), 'Page 2');
  });

  test('createTransition tracks its own pending state', async () => {
    const query = pulse('a');
    const requests = [];
    createResource(query, () => {
      const request = deferred();
      requests.push(request);
      return request.promise;
    });
    const search = createTransition();
    assert.strictEqual(search.isPending.get(), false);
    const done = search.start(() => query.set('b'));
    assert.strictEqual(search.isPending.get(), true);
    assert.strictEqual(isTransitionPending(), false);
    requests[1].resolve('B');
    await done;
    assert.strictEqual(search.isPending.get(), false);
  });

  test('a transition with nothing to load resolves immediately', async () => {
    const value = pulse(0);
    await startTransition(() => value.set(1));
    assert.strictEqual(value.get(), 1);
  });

  test('a superseded load still ends the transition', async () => {
    const query = pulse('a');
    const requests = [];
    createResource(query, () => {
      const request = deferred();
      requests.push(request);
      return request.promise;
    });
    const search = createTransition();
    const done = search.start(() => query.set('b'));
    query.set('c');
    requests[2].resolve('C');
    await done;
    assert.strictEqual(search.isPending.get(), false);
  });
});

describe('Suspense with SSR', () => {
  test('renderToString waits for resources and renders the content', async () => {
    const { html } = await renderToString(() => Suspense({ fallback: () => 'Loading' }, () => {
      const user = createResource(async () => 'Ada', { key: 'user' });
      return `Hello ${user.value.get() ?? '?'}`;
    }));
    assert.ok(html.includes('Hello Ada'), html);
    assert.ok(!html.includes('Loading'), html);
  });

  test('resources with a source get one SSR key per source value', async () => {
    const id = pulse(7);
    const { html, state } = await renderToString(() => Suspense({ fallback: () => '...' }, () => {
      const item = createResource(id, async value => `item-${value}`, { key: 'item' });
      return String(item.value.get());
    }), { serializeState: true });
    assert.ok(html.includes('item-7'), html);
    assert.strictEqual(state['item:7'], 'item-7');
  });
});
