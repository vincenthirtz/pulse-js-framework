/**
 * Local-first tests (runtime/sync.js): cross-tab sync, offline queue, optimistic updates.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert';
import { pulse } from '../runtime/pulse.js';
import { createStore } from '../runtime/store.js';
import { createMemoryAdapter } from '../runtime/persistence.js';
import { syncTabs, createOfflineQueue, optimistic } from '../runtime/sync.js';

const settle = () => new Promise(resolve => setImmediate(resolve));

/** In-memory BroadcastChannel: async delivery to the other instances of a name */
function createChannelHub() {
  const channels = new Map();
  class FakeBroadcastChannel {
    constructor(name) {
      this.name = name;
      this.onmessage = null;
      this.closed = false;
      if (!channels.has(name)) channels.set(name, new Set());
      channels.get(name).add(this);
    }
    postMessage(data) {
      if (this.closed) throw new Error('closed');
      const copy = structuredClone(data);
      for (const peer of channels.get(this.name)) {
        if (peer !== this) queueMicrotask(() => peer.onmessage?.({ data: copy }));
      }
    }
    close() {
      this.closed = true;
      channels.get(this.name).delete(this);
    }
  }
  return FakeBroadcastChannel;
}

describe('syncTabs', () => {
  test('syncs a pulse between tabs', async () => {
    const BroadcastChannel = createChannelHub();
    const tabA = pulse(0);
    const tabB = pulse(0);
    const a = syncTabs(tabA, { channel: 'counter', BroadcastChannel });
    const b = syncTabs(tabB, { channel: 'counter', BroadcastChannel });
    tabA.set(5);
    await settle();
    assert.strictEqual(tabB.get(), 5);
    tabB.set(7);
    await settle();
    assert.strictEqual(tabA.get(), 7);
    a.dispose();
    b.dispose();
  });

  test('syncs store keys, honoring include/exclude', async () => {
    const BroadcastChannel = createChannelHub();
    const storeA = createStore({ theme: 'light', draft: '', count: 0 });
    const storeB = createStore({ theme: 'light', draft: '', count: 0 });
    syncTabs(storeA, { channel: 'prefs', exclude: ['draft'], BroadcastChannel });
    syncTabs(storeB, { channel: 'prefs', exclude: ['draft'], BroadcastChannel });
    storeA.$setState({ theme: 'dark', draft: 'secret', count: 2 });
    await settle();
    assert.strictEqual(storeB.theme.get(), 'dark');
    assert.strictEqual(storeB.count.get(), 2);
    assert.strictEqual(storeB.draft.get(), '');
  });

  test('a new tab catches up from the open ones', async () => {
    const BroadcastChannel = createChannelHub();
    const tabA = pulse('initial');
    syncTabs(tabA, { channel: 'late', BroadcastChannel });
    tabA.set('changed');
    await settle();
    const tabB = pulse('initial');
    syncTabs(tabB, { channel: 'late', BroadcastChannel });
    await settle();
    assert.strictEqual(tabB.get(), 'changed');
  });

  test('concurrent writes converge on the same value', async () => {
    const BroadcastChannel = createChannelHub();
    const tabA = pulse(0);
    const tabB = pulse(0);
    syncTabs(tabA, { channel: 'race', BroadcastChannel });
    syncTabs(tabB, { channel: 'race', BroadcastChannel });
    await settle();
    // Both write before receiving the other's message
    tabA.set(1);
    tabB.set(2);
    await settle();
    assert.strictEqual(tabA.get(), tabB.get());
  });

  test('ignores malformed messages and forbidden keys', async () => {
    const BroadcastChannel = createChannelHub();
    const store = createStore({ name: 'a' });
    syncTabs(store, { channel: 'evil', BroadcastChannel });
    const attacker = new BroadcastChannel('evil');
    attacker.postMessage(null);
    attacker.postMessage({ type: 'update', from: 'x', clock: 1, entries: 'nope' });
    attacker.postMessage({ type: 'update', from: 'x', clock: 1, entries: [['__proto__', { polluted: true }, 1, 'x']] });
    attacker.postMessage({ type: 'update', from: 'x', clock: 1, entries: [['name', 'b', 'not-a-number', 'x']] });
    await settle();
    assert.strictEqual(store.name.get(), 'a');
    assert.strictEqual({}.polluted, undefined);
    attacker.postMessage({ type: 'update', from: 'x', clock: 9, entries: [['name', 'b', 9, 'x']] });
    await settle();
    assert.strictEqual(store.name.get(), 'b');
  });

  test('stops syncing once disposed', async () => {
    const BroadcastChannel = createChannelHub();
    const tabA = pulse(0);
    const tabB = pulse(0);
    const a = syncTabs(tabA, { channel: 'stop', BroadcastChannel });
    syncTabs(tabB, { channel: 'stop', BroadcastChannel });
    a.dispose();
    tabA.set(3);
    await settle();
    assert.strictEqual(tabB.get(), 0);
  });

  test('works with the real BroadcastChannel', async () => {
    const tabA = pulse('x');
    const tabB = pulse('x');
    const channel = `real-${process.pid}-${Date.now()}`;
    const a = syncTabs(tabA, { channel });
    const b = syncTabs(tabB, { channel });
    try {
      tabA.set('y');
      for (let i = 0; i < 50 && tabB.get() !== 'y'; i++) await settle();
      assert.strictEqual(tabB.get(), 'y');
    } finally {
      a.dispose();
      b.dispose();
    }
  });

  test('degrades without BroadcastChannel, validates arguments', () => {
    const handle = syncTabs(pulse(0), { channel: 'none', BroadcastChannel: null });
    assert.strictEqual(handle.supported, false);
    assert.throws(() => syncTabs(pulse(0), {}), TypeError);
    assert.throws(() => syncTabs({}, { channel: 'x' }), TypeError);
  });
});

describe('createOfflineQueue', () => {
  /** Manual scheduler: retries run when the test says so */
  function manualSchedule() {
    const tasks = [];
    const schedule = (fn, delay) => {
      const task = { fn, delay, cancelled: false };
      tasks.push(task);
      return () => { task.cancelled = true; };
    };
    const runNext = async () => {
      const task = tasks.shift();
      if (task && !task.cancelled) task.fn();
      await settle();
    };
    return { schedule, tasks, runNext };
  }

  test('sends mutations in order while online', async () => {
    const sent = [];
    const queue = createOfflineQueue({
      online: pulse(true),
      handlers: { save: async payload => { sent.push(payload); } }
    });
    await queue.enqueue('save', 1);
    await queue.enqueue('save', 2);
    await settle();
    assert.deepStrictEqual(sent, [1, 2]);
    assert.strictEqual(queue.size.get(), 0);
    queue.dispose();
  });

  test('holds mutations offline and sends them when back online', async () => {
    const online = pulse(false);
    const sent = [];
    const queue = createOfflineQueue({ online, handlers: { save: async p => { sent.push(p); } } });
    await queue.enqueue('save', 'a');
    await queue.enqueue('save', 'b');
    await settle();
    assert.deepStrictEqual(sent, []);
    assert.strictEqual(queue.size.get(), 2);
    online.set(true);
    await settle();
    assert.deepStrictEqual(sent, ['a', 'b']);
    queue.dispose();
  });

  test('coalesces items with the same key', async () => {
    const online = pulse(false);
    const sent = [];
    const queue = createOfflineQueue({ online, handlers: { save: async p => { sent.push(p); } } });
    await queue.enqueue('save', { v: 1 }, { key: 'doc' });
    await queue.enqueue('save', { v: 2 }, { key: 'doc' });
    await queue.enqueue('save', { v: 'other' }, { key: 'other' });
    online.set(true);
    await settle();
    assert.deepStrictEqual(sent, [{ v: 2 }, { v: 'other' }]);
    queue.dispose();
  });

  test('retries with backoff, keeping order, then moves to failed', async () => {
    const { schedule, tasks, runNext } = manualSchedule();
    const errors = [];
    let failFirst = 2;
    const sent = [];
    const queue = createOfflineQueue({
      online: pulse(true),
      schedule,
      maxAttempts: 3,
      onError: (err, item) => errors.push(item.payload),
      handlers: {
        save: async p => {
          if (p === 'first' && failFirst-- > 0) throw new Error('503');
          sent.push(p);
        },
        broken: async () => { throw new Error('always'); }
      }
    });
    await queue.enqueue('save', 'first');
    await queue.enqueue('save', 'second');
    await settle();
    assert.deepStrictEqual(sent, []);
    assert.strictEqual(tasks[0].delay, 1000);
    await runNext();
    assert.strictEqual(tasks[0].delay, 2000);
    await runNext();
    assert.deepStrictEqual(sent, ['first', 'second']);
    assert.deepStrictEqual(errors, ['first', 'first']);

    await queue.enqueue('broken', 'x');
    await settle();
    await runNext();
    await runNext();
    assert.strictEqual(queue.size.get(), 0);
    assert.strictEqual(queue.failed.get().length, 1);
    assert.strictEqual(queue.failed.get()[0].error, 'always');
    queue.dispose();
  });

  test('unknown mutations go straight to failed', async () => {
    const queue = createOfflineQueue({ online: pulse(true), handlers: {} });
    await queue.enqueue('missing', 1);
    await settle();
    assert.strictEqual(queue.failed.get().length, 1);
    queue.dispose();
  });

  test('retryFailed puts failed items back', async () => {
    let healthy = false;
    const sent = [];
    const queue = createOfflineQueue({
      online: pulse(true),
      maxAttempts: 1,
      handlers: { save: async p => { if (!healthy) throw new Error('down'); sent.push(p); } }
    });
    await queue.enqueue('save', 'later');
    await settle();
    assert.strictEqual(queue.failed.get().length, 1);
    healthy = true;
    await queue.retryFailed();
    assert.deepStrictEqual(sent, ['later']);
    assert.strictEqual(queue.failed.get().length, 0);
    queue.dispose();
  });

  test('persists the queue and resumes it in a new session', async () => {
    const adapter = createMemoryAdapter();
    const first = createOfflineQueue({ adapter, online: pulse(false), handlers: {} });
    await first.ready;
    await first.enqueue('save', { id: 1 });
    first.dispose();

    const sent = [];
    const second = createOfflineQueue({
      adapter,
      online: pulse(true),
      handlers: { save: async p => { sent.push(p); } }
    });
    await second.ready;
    await settle();
    assert.deepStrictEqual(sent, [{ id: 1 }]);
    assert.deepStrictEqual((await adapter.getItem('pulse-offline-queue')).pending, []);
    second.dispose();
  });

  test('rejects invalid mutation names', async () => {
    const queue = createOfflineQueue({ online: pulse(true) });
    await assert.rejects(() => queue.enqueue(''), TypeError);
    queue.dispose();
  });
});

describe('optimistic', () => {
  test('keeps the update when the commit succeeds', async () => {
    const likes = pulse(1);
    const result = await optimistic(likes, n => n + 1, async value => `saved ${value}`);
    assert.strictEqual(result, 'saved 2');
    assert.strictEqual(likes.get(), 2);
  });

  test('rolls back a pulse when the commit fails', async () => {
    const likes = pulse(1);
    let rollback;
    await assert.rejects(
      optimistic(likes, 5, async () => { throw new Error('nope'); }, { onRollback: info => { rollback = info; } }),
      /nope/
    );
    assert.strictEqual(likes.get(), 1);
    assert.deepStrictEqual(rollback.conflicts, []);
  });

  test('applies at once, before the commit resolves', async () => {
    const likes = pulse(1);
    let release;
    const pending = optimistic(likes, 2, () => new Promise(resolve => { release = resolve; }));
    assert.strictEqual(likes.get(), 2);
    release();
    await pending;
  });

  test('rolls back only untouched store keys and reports conflicts', async () => {
    const store = createStore({ title: 'Draft', tags: 'a', views: 0 });
    let reject;
    let rollback;
    const pending = optimistic(
      store,
      () => ({ title: 'Published', tags: 'a,b' }),
      () => new Promise((_, rej) => { reject = rej; }),
      { onRollback: info => { rollback = info; } }
    );
    assert.strictEqual(store.title.get(), 'Published');
    store.tags.set('edited meanwhile');
    reject(new Error('conflict'));
    await assert.rejects(pending, /conflict/);
    assert.strictEqual(store.title.get(), 'Draft');
    assert.strictEqual(store.tags.get(), 'edited meanwhile');
    assert.deepStrictEqual(rollback.conflicts, ['tags']);
  });

  test('validates arguments', async () => {
    await assert.rejects(optimistic({}, 1, async () => {}), TypeError);
    await assert.rejects(optimistic(pulse(0), 1, null), TypeError);
  });
});
