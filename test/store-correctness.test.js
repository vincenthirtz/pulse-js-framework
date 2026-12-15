/**
 * Store correctness tests
 *
 * Regression tests for store bugs:
 * - nested pulses and their parent object stay in step ($getState, persistence)
 * - $setState replaces nested objects, $reset and undo reach nested values
 * - $subscribe tracks nested changes only, not what its callback reads
 * - validation: shared objects are not circular, mutated nested objects are checked
 * - Dates and class instances stay one value; dangerous and reserved keys
 * - persistence keeps new schema keys and objects saved over null
 * - module actions can call other actions and getters
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert';

import { effect } from '../runtime/pulse.js';
import {
  createStore,
  createModuleStore,
  usePlugin,
  historyPlugin
} from '../runtime/store.js';

describe('nested state', () => {
  test('setting a nested pulse updates its parent and the snapshot', () => {
    const store = createStore({ user: { name: 'Ada', address: { city: 'Paris' } }, count: 0 });
    store.user.address.city.set('Lyon');
    store.user.name.update((name) => name + '!');

    assert.deepStrictEqual(store.$getState(), {
      user: { name: 'Ada!', address: { city: 'Lyon' } },
      count: 0
    });
    assert.strictEqual(store.$pulses.user.get().address.city, 'Lyon');
    assert.ok(!Object.keys(store.$getState()).some((key) => key.includes('.')), 'no internal keys');
  });

  test('$setState replaces a nested object, children follow', () => {
    const store = createStore({ user: { name: 'Ada', age: 36 } });
    store.$setState({ user: { name: 'Grace' } });
    assert.strictEqual(store.user.name.get(), 'Grace');
    assert.strictEqual(store.user.age.get(), undefined);
    assert.deepStrictEqual(store.$getState(), { user: { name: 'Grace' } });

    store.$setState({ user: null });
    assert.strictEqual(store.user.name.get(), undefined);
    assert.deepStrictEqual(store.$getState(), { user: null });
  });

  test('$reset restores nested values', () => {
    const store = createStore({ settings: { theme: 'dark', font: { size: 14 } } });
    store.settings.font.size.set(20);
    store.settings.theme.set('light');
    store.$reset();
    assert.strictEqual(store.settings.font.size.get(), 14);
    assert.strictEqual(store.settings.theme.get(), 'dark');
    assert.deepStrictEqual(store.$getState(), { settings: { theme: 'dark', font: { size: 14 } } });
  });

  test('$subscribe sees nested changes and does not track its callback', () => {
    const store = createStore({ user: { name: 'Ada' }, other: 1 });
    const outside = createStore({ value: 0 });
    const calls = [];
    const stop = store.$subscribe((state) => {
      calls.push(state.user.name);
      outside.value.get();
    });
    store.user.name.set('Grace');
    outside.value.set(1);
    stop();
    assert.deepStrictEqual(calls, ['Ada', 'Grace']);
  });

  test('effects on the parent pulse run once per nested change', () => {
    const store = createStore({ user: { name: 'Ada', age: 36 } });
    let runs = 0;
    effect(() => { store.$pulses.user.get(); runs++; });
    store.$setState({ user: { name: 'Grace', age: 40 } });
    assert.strictEqual(runs, 2);
  });
});

describe('history plugin', () => {
  test('undo and redo reach nested values', () => {
    const store = createStore({ user: { name: 'Ada' } });
    usePlugin(store, historyPlugin);
    store.$setState({ user: { name: 'Grace' } });
    store.$undo();
    assert.strictEqual(store.user.name.get(), 'Ada');
    store.$redo();
    assert.strictEqual(store.user.name.get(), 'Grace');
  });

  test('an invalid update does not drop the redo states', () => {
    const store = createStore({ count: 0 });
    usePlugin(store, historyPlugin);
    store.$setState({ count: 1 });
    store.$undo();
    assert.throws(() => store.$setState({ count: () => 2 }));
    assert.strictEqual(store.$canRedo(), true);
    store.$redo();
    assert.strictEqual(store.count.get(), 1);
  });
});

describe('validation and keys', () => {
  test('the same object under two keys is not a circular reference', () => {
    const tag = { label: 'new' };
    const store = createStore({ a: null, b: null });
    assert.doesNotThrow(() => store.$setState({ a: tag, b: tag }));
    assert.doesNotThrow(() => createStore({ list: [tag, tag] }));
  });

  test('a nested object mutated after validation is checked again', () => {
    const store = createStore({ data: null });
    const data = { inner: { ok: true } };
    store.$setState({ data });
    data.inner.handler = () => {};
    assert.throws(() => store.$setState({ data }), /function/);
  });

  test('Dates, Maps and class instances stay one value', () => {
    class Point { constructor() { this.x = 1; } }
    const at = new Date(0);
    const store = createStore({ at, tags: new Map(), point: new Point() });
    assert.strictEqual(store.at.get(), at);
    assert.ok(store.tags.get() instanceof Map);
    assert.ok(store.point.get() instanceof Point);
  });

  test('inherited names in $setState are ignored, not a crash', () => {
    const store = createStore({ count: 0 });
    assert.doesNotThrow(() => store.$setState({ constructor: 1, toString: 2, count: 3 }));
    assert.strictEqual(store.count.get(), 3);
  });

  test('dangerous and reserved keys in the initial state are ignored', () => {
    const store = createStore(JSON.parse('{"__proto__": {"polluted": true}, "a": 1, "$reset": 5}'));
    assert.strictEqual(Object.getPrototypeOf(store), Object.prototype);
    assert.strictEqual(({}).polluted, undefined);
    assert.strictEqual(typeof store.$reset, 'function');
    assert.deepStrictEqual(store.$getState(), { a: 1 });
  });
});

describe('persistence', () => {
  let saved;
  before(() => {
    saved = new Map();
    globalThis.localStorage = {
      getItem: (key) => (saved.has(key) ? saved.get(key) : null),
      setItem: (key, value) => saved.set(key, String(value)),
      removeItem: (key) => saved.delete(key)
    };
  });
  after(() => {
    delete globalThis.localStorage;
  });

  test('saves top-level state only, nested changes included', () => {
    const store = createStore({ user: { name: 'Ada' } }, { persist: true, storageKey: 's1' });
    store.user.name.set('Grace');
    assert.deepStrictEqual(JSON.parse(saved.get('s1')), { user: { name: 'Grace' } });
  });

  test('keys added to a nested object since the save keep their default', () => {
    saved.set('s2', JSON.stringify({ settings: { theme: 'light' } }));
    const store = createStore({ settings: { theme: 'dark', lang: 'en' } }, { persist: true, storageKey: 's2' });
    assert.strictEqual(store.settings.theme.get(), 'light');
    assert.strictEqual(store.settings.lang.get(), 'en');
  });

  test('an object saved where the initial value is null is restored', () => {
    saved.set('s3', JSON.stringify({ user: { name: 'Ada', __proto__x: 1 } }));
    const store = createStore({ user: null }, { persist: true, storageKey: 's3' });
    assert.strictEqual(store.user.get().name, 'Ada');
  });

  test('a value saved where an object is expected is dropped', () => {
    saved.set('s4', JSON.stringify({ settings: 'oops', toString: 'x' }));
    const store = createStore({ settings: { theme: 'dark' } }, { persist: true, storageKey: 's4' });
    assert.strictEqual(store.settings.theme.get(), 'dark');
    assert.deepStrictEqual(Object.keys(store.$getState()), ['settings']);
  });
});

describe('module store', () => {
  test('actions can call other actions and read getters', () => {
    const store = createModuleStore({
      cart: {
        state: { items: [] },
        getters: { count: (cart) => cart.items.get().length },
        actions: {
          add: (cart, item) => cart.items.update((items) => [...items, item]),
          addTwice: (cart, item) => { cart.add(item); cart.add(item); return cart.count.get(); }
        }
      }
    });
    assert.strictEqual(store.cart.addTwice('apple'), 2);
    assert.deepStrictEqual(store.$getState(), { cart: { items: ['apple', 'apple'] } });
  });
});
