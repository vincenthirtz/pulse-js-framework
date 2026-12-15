/**
 * Form correctness tests: regressions for bugs fixed in runtime/form.js
 * (validation races, reset semantics, submit guards, persistence, field arrays,
 * file fields, validators).
 */
import { test, describe, mock, afterEach } from 'node:test';
import assert from 'node:assert';
import { effect } from '../runtime/pulse.js';
import { useForm, useField, useFieldArray, useFileField, validators as v } from '../runtime/form.js';

const flush = () => new Promise(resolve => setImmediate(resolve));

function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}

/** Async rule whose answers are released by the test, one call at a time */
function controlledRule() {
  const calls = [];
  const rule = v.asyncCustom((value) => {
    const d = deferred();
    calls.push({ value, ...d });
    return d.promise;
  }, { debounce: 0 });
  return { rule, calls };
}

// Lets debounce timers of 0 ms fire, then the promise chain run
const nextTimer = () => new Promise(resolve => setTimeout(resolve, 0));

async function waitForCalls(calls, n) {
  for (let i = 0; i < 50 && calls.length < n; i++) await nextTimer();
  assert.strictEqual(calls.length, n, `expected ${n} async validator calls`);
}

describe('validators', () => {
  test('pattern with a /g regex gives the same answer every time', () => {
    const rule = v.pattern(/a/g);
    assert.deepStrictEqual([1, 2, 3].map(() => rule.validate('a')), [true, true, true]);
  });

  test('minLength and maxLength count array items', () => {
    assert.strictEqual(v.minLength(3).validate([1, 2]), 'Must be at least 3 items');
    assert.strictEqual(v.minLength(2).validate([1, 2]), true);
    assert.strictEqual(v.maxLength(1).validate(['a', 'b']), 'Must be at most 1 items');
    assert.strictEqual(v.minLength(3).validate('ab'), 'Must be at least 3 characters');
  });

  test('asyncServer treats undefined as "no error"', async () => {
    assert.strictEqual(await v.asyncServer(async () => undefined).validate('x'), true);
    assert.strictEqual(await v.asyncServer(async () => 'Nope').validate('x'), 'Nope');
  });

  test('a throwing sync validator becomes a field error', () => {
    const field = useField('x', [v.custom(() => { throw new Error('boom'); })]);
    assert.strictEqual(field.validateSync(), false);
    assert.strictEqual(field.error.get(), 'boom');
    field.dispose();
  });
});

describe('useForm validation', () => {
  test('onChange shows a sync error and clears it once fixed', () => {
    const form = useForm({ name: 'x' }, { name: [v.required()] });
    form.fields.name.onChange('');
    assert.strictEqual(form.fields.name.error.get(), 'This field is required');
    form.fields.name.onChange('ok');
    assert.strictEqual(form.fields.name.error.get(), null);
    form.dispose();
  });

  test('a late async result cannot overwrite a newer sync error', async () => {
    const { rule, calls } = controlledRule();
    const form = useForm({ name: '' }, { name: [v.required(), rule] });

    form.fields.name.onChange('taken');
    await waitForCalls(calls, 1);
    form.fields.name.onChange(''); // required fails now
    assert.strictEqual(form.fields.name.error.get(), 'This field is required');

    calls[0].resolve(true); // the old async check passes
    await flush();
    assert.strictEqual(form.fields.name.error.get(), 'This field is required');
    assert.strictEqual(form.fields.name.validating.get(), false);
    form.dispose();
  });

  test('a superseded validation settles with the newer result instead of hanging', async () => {
    const { rule, calls } = controlledRule();
    const form = useForm({ name: 'a' }, { name: [rule] });

    const first = form.fields.name.validate();
    form.fields.name.value.set('b');
    const second = form.fields.name.validate();
    await waitForCalls(calls, 1); // the first run was cancelled during its debounce
    calls[0].resolve('Taken');

    assert.strictEqual(await second, false);
    assert.strictEqual(await first, false);
    assert.strictEqual(form.fields.name.error.get(), 'Taken');
    form.dispose();
  });

  test('dispose settles pending validations', async () => {
    const { rule } = controlledRule();
    const form = useForm({ name: 'a' }, { name: [rule] });
    const pending = form.fields.name.validate();
    form.dispose();
    assert.strictEqual(await pending, null);
  });

  test('form-level validate returning null messages means valid', async () => {
    const form = useForm({ a: 1 }, {}, { validate: () => ({ a: null, _form: undefined }) });
    assert.strictEqual(await form.validateAll(), true);
    assert.strictEqual(form.formError.get(), null);
    form.dispose();
  });

  test('validating inside an effect does not subscribe it to field values', () => {
    const form = useForm({ a: '', b: '' }, { a: [v.required()] });
    let runs = 0;
    const stop = effect(() => { runs++; form.validateAllSync(); });
    form.fields.b.value.set('x');
    form.fields.a.value.set('y');
    assert.strictEqual(runs, 1);
    stop();
    form.dispose();
  });

  test('select-multiple events give an array of selected values', () => {
    const form = useForm({ tags: [] });
    form.fields.tags.onChange({
      target: {
        type: 'select-multiple',
        options: [{ value: 'a', selected: true }, { value: 'b', selected: false }, { value: 'c', selected: true }]
      }
    });
    assert.deepStrictEqual(form.fields.tags.value.get(), ['a', 'c']);
    form.dispose();
  });
});

describe('useForm reset and dirty', () => {
  test('reset keeps explicit null values', () => {
    const form = useForm({ a: 1 });
    form.reset({ a: null });
    assert.strictEqual(form.fields.a.value.get(), null);
    form.dispose();
  });

  test('reset(newValues) becomes the new dirty baseline', () => {
    const form = useForm({ name: 'old' });
    form.reset({ name: 'new' });
    assert.strictEqual(form.fields.name.dirty.get(), false);
    assert.strictEqual(form.isDirty.get(), false);
    form.fields.name.value.set('changed');
    form.fields.name.reset();
    assert.strictEqual(form.fields.name.value.get(), 'new');
    form.dispose();
  });

  test('a copy of the initial array or object is not dirty', () => {
    const form = useForm({ tags: ['a'], address: { city: 'Paris' } });
    form.fields.tags.value.set(['a']);
    form.fields.address.value.set({ city: 'Paris' });
    assert.strictEqual(form.isDirty.get(), false);
    form.fields.tags.value.set(['a', 'b']);
    assert.strictEqual(form.isDirty.get(), true);
    form.dispose();
  });

  test('reset cancels a pending async validation', async () => {
    const { rule, calls } = controlledRule();
    const form = useForm({ name: 'a' }, { name: [rule] });
    const pending = form.fields.name.validate();
    await waitForCalls(calls, 1);
    form.reset();
    calls[0].resolve('Taken');
    assert.strictEqual(await pending, null);
    assert.strictEqual(form.fields.name.error.get(), null);
    assert.strictEqual(form.fields.name.validating.get(), false);
    form.dispose();
  });
});

describe('useForm submit', () => {
  test('a second submit while the first runs is ignored', async () => {
    const release = deferred();
    let submits = 0;
    const form = useForm({ a: 1 }, {}, {
      onSubmit: async () => { submits++; await release.promise; }
    });
    const first = form.handleSubmit();
    assert.strictEqual(form.isSubmitting.get(), true);
    assert.strictEqual(await form.handleSubmit(), false);
    release.resolve();
    assert.strictEqual(await first, true);
    assert.strictEqual(submits, 1);
    assert.strictEqual(form.isSubmitting.get(), false);
    form.dispose();
  });

  test('isSubmitting is reset when validation fails', async () => {
    const form = useForm({ a: '' }, { a: [v.required()] });
    assert.strictEqual(await form.handleSubmit(), false);
    assert.strictEqual(form.isSubmitting.get(), false);
    form.dispose();
  });

  test('onSubmit throwing a string or null sets a submit error', async () => {
    let thrown = 'Server says no';
    const form = useForm({ a: 1 }, {}, { onSubmit: () => { throw thrown; } });
    assert.strictEqual(await form.handleSubmit(), false);
    assert.strictEqual(form.submitError.get(), 'Server says no');
    thrown = null;
    assert.strictEqual(await form.handleSubmit(), false);
    assert.strictEqual(form.submitError.get(), 'Submit failed');
    form.dispose();
  });
});

describe('useForm persistence', () => {
  let saved;
  afterEach(() => {
    mock.timers.reset();
    globalThis.localStorage = saved;
  });

  function installStorage() {
    saved = globalThis.localStorage;
    const store = new Map();
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, val) => store.set(k, String(val)),
      removeItem: (k) => store.delete(k)
    };
    return store;
  }

  test('an untouched form does not create a draft', () => {
    const store = installStorage();
    mock.timers.enable({ apis: ['setTimeout'] });
    const form = useForm({ name: '' }, {}, { persist: true, persistKey: 'p1', persistDebounce: 10 });
    mock.timers.tick(20);
    assert.strictEqual(store.has('p1'), false);
    assert.strictEqual(form.hasDraft.get(), false);
    form.fields.name.value.set('x');
    mock.timers.tick(20);
    assert.strictEqual(JSON.parse(store.get('p1')).name, 'x');
    form.dispose();
  });

  test('dispose stops saving drafts', () => {
    const store = installStorage();
    mock.timers.enable({ apis: ['setTimeout'] });
    const form = useForm({ name: '' }, {}, { persist: true, persistKey: 'p2', persistDebounce: 10 });
    form.dispose();
    form.fields.name.value.set('after');
    mock.timers.tick(20);
    assert.strictEqual(store.has('p2'), false);
  });

  test('inherited keys of the saved draft are not restored', () => {
    const store = installStorage();
    store.set('p3', JSON.stringify({}));
    const form = useForm({ toString: 'value' }, {}, { persist: true, persistKey: 'p3' });
    assert.strictEqual(form.fields.toString.value.get(), 'value');
    form.dispose();
  });
});

describe('useField', () => {
  test('validate(allValues) still passes the given values to validators', async () => {
    const field = useField('secret', [v.matches('password')]);
    assert.strictEqual(await field.validate({ password: 'secret' }), true);
    assert.strictEqual(await field.validate({ password: 'other' }), false);
    field.dispose();
  });

  test('sync failure after touch cancels the in-flight async check', async () => {
    const { rule, calls } = controlledRule();
    const field = useField('', [v.required(), rule]);
    field.onBlur();
    field.onChange('abc');
    await waitForCalls(calls, 1);
    field.onChange('');
    calls[0].resolve(true);
    await flush();
    assert.strictEqual(field.error.get(), 'This field is required');
    field.dispose();
  });
});

describe('useFieldArray', () => {
  test('out-of-range move, swap, replace and remove are no-ops', () => {
    const arr = useFieldArray(['a', 'b']);
    arr.move(5, 0);
    arr.swap(0, 9);
    arr.replace(7, 'z');
    arr.remove(-1);
    assert.deepStrictEqual(arr.values.get(), ['a', 'b']);
    arr.dispose();
  });

  test('removing a field cancels its pending async validation', async () => {
    const { rule } = controlledRule();
    const arr = useFieldArray(['a'], [rule]);
    const pending = arr.fields.get()[0].validate();
    arr.remove(0);
    assert.strictEqual(await pending, null);
    arr.dispose();
  });
});

describe('useFileField', () => {
  const file = (name, type, size = 10) => ({ name, type, size });

  test('custom validate returning false is an error', () => {
    const field = useFileField({ validate: () => false });
    field.onChange({ target: { files: [file('a.txt', 'text/plain')] } });
    assert.strictEqual(field.error.get(), 'Invalid file');
  });

  test('accept supports extensions and strict wildcards', () => {
    const field = useFileField({ accept: ['.pdf', 'image/*'] });
    field.onChange({ target: { files: [file('Report.PDF', 'application/pdf')] } });
    assert.strictEqual(field.error.get(), null);
    field.onChange({ target: { files: [file('x.bin', 'imagery/x')] } });
    assert.match(field.error.get(), /not allowed/);
  });

  test('size error is readable for small limits', () => {
    const field = useFileField({ maxSize: 2048 });
    field.onChange({ target: { files: [file('big.txt', 'text/plain', 5000)] } });
    assert.strictEqual(field.error.get(), 'File "big.txt" exceeds maximum size of 2KB');
  });

  test('dragging over a child element keeps isDragging true', () => {
    const field = useFileField();
    const ev = { preventDefault() {}, stopPropagation() {} };
    field.onDragEnter(ev); // drop zone
    field.onDragEnter(ev); // child
    field.onDragLeave(ev); // leaving the zone for the child
    assert.strictEqual(field.isDragging.get(), true);
    field.onDragLeave(ev);
    assert.strictEqual(field.isDragging.get(), false);
  });
});
