/**
 * Islands: island() wrapper, hydrateIslands() strategies, @island directive.
 */

import { describe, test, beforeEach, afterEach, after } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createDOM, Node as MockNode, HTMLElement as MockHTMLElement, DocumentFragment as MockFragment } from './mock-dom.js';
import { MockDOMAdapter, BrowserDOMAdapter, setAdapter, resetAdapter } from '../runtime/dom-adapter.js';
import { island, hydrateIslands, ISLAND_STRATEGIES } from '../runtime/islands.js';
import { renderToString } from '../runtime/ssr.js';
import { compile } from '../compiler/index.js';

const BROWSER_GLOBALS = ['document', 'Node', 'HTMLElement', 'DocumentFragment', 'requestIdleCallback', 'cancelIdleCallback', 'IntersectionObserver', 'matchMedia'];

/** Install browser globals for one test, restored afterwards */
function installGlobals(t, values) {
  const saved = {};
  for (const key of BROWSER_GLOBALS) {
    saved[key] = Object.getOwnPropertyDescriptor(globalThis, key);
  }
  for (const [key, value] of Object.entries(values)) {
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  t.after(() => {
    for (const key of BROWSER_GLOBALS) {
      if (saved[key]) Object.defineProperty(globalThis, key, saved[key]);
      else delete globalThis[key];
    }
  });
}

/** Parse server HTML the way a browser would (entities in attributes decoded) */
function parsePage(html) {
  const { document } = createDOM(`<html><body>${html}</body></html>`);
  for (const element of document.querySelectorAll('pulse-island[data-island]')) {
    const props = element.getAttribute('data-props');
    if (props) {
      element.setAttribute('data-props', props.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
    }
  }
  return document;
}

/** A render function building `<span class="count">{start}</span>` */
function counterRender(document) {
  return ({ props }) => {
    const span = document.createElement('span');
    span.className = 'count';
    span.appendChild(document.createTextNode(`client:${props.start ?? 'none'}`));
    return span;
  };
}

describe('island()', () => {
  let adapter;

  beforeEach(() => {
    adapter = new MockDOMAdapter();
    setAdapter(adapter);
  });

  afterEach(() => resetAdapter());

  test('renders the component inside a <pulse-island> wrapper', () => {
    let received = null;
    const Counter = {
      render({ props }) {
        received = props;
        return adapter.createTextNode(`count ${props.start}`);
      }
    };
    const node = island('Counter', Counter, { start: 3 }, { hydrate: 'idle' });
    assert.strictEqual(node.tagName, 'PULSE-ISLAND');
    assert.strictEqual(node.getAttribute('data-island'), 'Counter');
    assert.strictEqual(node.getAttribute('data-hydrate'), 'idle');
    assert.strictEqual(node.getAttribute('style'), 'display:contents');
    // Rendered client-side: already interactive, no props serialized
    assert.strictEqual(node.getAttribute('data-hydrated'), 'true');
    assert.strictEqual(node.getAttribute('data-props'), null);
    assert.deepStrictEqual(received, { start: 3 });
    assert.strictEqual(node.childNodes[0].textContent, 'count 3');
  });

  test('accepts render functions, arrays and text results', () => {
    const node = island('List', () => [adapter.createElement('b'), 'tail', null], {});
    assert.strictEqual(node.getAttribute('data-hydrate'), 'load');
    assert.strictEqual(node.childNodes.length, 2);
    assert.strictEqual(node.childNodes[0].tagName, 'B');
    assert.strictEqual(node.childNodes[1].textContent, 'tail');
  });

  test('stores the media query of the media strategy', () => {
    const node = island('Menu', () => null, {}, { hydrate: 'media', media: '(min-width: 800px)' });
    assert.strictEqual(node.getAttribute('data-media'), '(min-width: 800px)');
  });

  test('validates its arguments', () => {
    assert.deepStrictEqual([...ISLAND_STRATEGIES], ['load', 'idle', 'visible', 'media', 'none']);
    assert.throws(() => island('bad name', () => null), /invalid island name/);
    assert.throws(() => island('', () => null), /invalid island name/);
    assert.throws(() => island('X', () => null, {}, { hydrate: 'hover' }), /unknown hydration strategy "hover"/);
    assert.throws(() => island('X', () => null, {}, { hydrate: 'media' }), /needs a media query/);
    assert.throws(() => island('X', { nope: true }), /expected a compiled component/);
  });

  test('serializes JSON props during SSR, without functions or reactive getters', async () => {
    const Counter = { render: ({ props }) => adapter.createTextNode(`server ${props.start}`) };
    const { html } = await renderToString(() => island('Counter', Counter, {
      start: 5,
      label: 'a "quoted" <label>',
      label$: () => 'reactive',
      onSave: () => {},
      skipped: undefined
    }, { hydrate: 'visible' }));
    assert.match(html, /<pulse-island data-island="Counter" data-hydrate="visible"/);
    assert.ok(!html.includes('data-hydrated'), html);
    assert.ok(html.includes('server 5'), html);
    const document = parsePage(html);
    const element = document.querySelector('pulse-island');
    assert.deepStrictEqual(JSON.parse(element.getAttribute('data-props')), { start: 5, label: 'a "quoted" <label>' });
  });

  test('omits data-props when there is nothing to serialize', async () => {
    const { html } = await renderToString(() => island('Static', () => adapter.createTextNode('x'), { fn: () => {} }));
    assert.ok(!html.includes('data-props'), html);
  });
});

describe('hydrateIslands()', () => {
  test('hydrates load islands with their props, then reports them', async (t) => {
    const document = parsePage(
      `<pulse-island data-island="Counter" data-hydrate="load" data-props='{"start":5}'><span>server</span></pulse-island>` +
      '<pulse-island data-island="Counter" data-hydrated="true"><span>spa</span></pulse-island>'
    );
    installGlobals(t, { document });
    const events = [];
    const hydratedNames = [];
    const [element] = document.querySelectorAll('pulse-island');
    element.addEventListener('pulse:island-hydrated', event => events.push(event.detail.name));

    const result = hydrateIslands({
      components: { Counter: counterRender(document) },
      onHydrate: (el, name) => hydratedNames.push(name)
    });
    // The island already hydrated client-side is skipped
    assert.strictEqual(result.islands.length, 1);
    await result.hydrated;

    assert.strictEqual(element.getAttribute('data-hydrated'), 'true');
    assert.strictEqual(element.childNodes.length, 1);
    assert.strictEqual(element.childNodes[0].className, 'count');
    assert.strictEqual(element.textContent, 'client:5');
    assert.deepStrictEqual(events, ['Counter']);
    assert.deepStrictEqual(hydratedNames, ['Counter']);
  });

  test('loads lazy components: default export, named export, compiled component', async (t) => {
    const document = parsePage(
      '<pulse-island data-island="A"></pulse-island>' +
      '<pulse-island data-island="B"></pulse-island>' +
      '<pulse-island data-island="C"></pulse-island>' +
      '<pulse-island data-island="D"></pulse-island>'
    );
    installGlobals(t, { document });
    const make = label => ({ render: () => document.createTextNode(label) });
    const { hydrated, islands } = hydrateIslands({
      root: document,
      components: {
        A: async () => ({ default: make('a') }),
        B: async () => ({ B: make('b') }),
        C: make('c'),
        D: async () => make('d')
      }
    });
    await hydrated;
    assert.deepStrictEqual(islands.map(el => el.textContent), ['a', 'b', 'c', 'd']);
  });

  test('reports islands that fail, and keeps hydrating the others', async (t) => {
    const document = parsePage(
      '<pulse-island data-island="Missing"></pulse-island>' +
      '<pulse-island data-island="Empty"></pulse-island>' +
      '<pulse-island data-island="Broken"></pulse-island>' +
      '<pulse-island data-island="toString"></pulse-island>' +
      '<pulse-island data-island="Ok"></pulse-island>'
    );
    installGlobals(t, { document });
    const errors = [];
    const { hydrated, islands } = hydrateIslands({
      components: {
        Empty: async () => ({}),
        Broken: ({ props }) => { throw new Error(`boom ${Object.keys(props).length}`); },
        Ok: () => document.createTextNode('ok')
      },
      onError: (err, el) => errors.push(`${el.getAttribute('data-island')}: ${err.message}`)
    });
    await hydrated;
    assert.deepStrictEqual(errors.sort(), [
      'Broken: boom 0',
      'Empty: The loader of island "Empty" did not provide a component',
      'Missing: No component registered for island "Missing"',
      // Inherited properties are not components
      'toString: No component registered for island "toString"'
    ]);
    assert.strictEqual(islands[4].textContent, 'ok');
    assert.strictEqual(islands[0].getAttribute('data-hydrated'), null);
  });

  test('ignores invalid or dangerous props', async (t) => {
    const document = parsePage(
      `<pulse-island data-island="P" data-props='{"__proto__":{"polluted":true},"constructor":1,"ok":2}'></pulse-island>` +
      `<pulse-island data-island="P" data-props='not json'></pulse-island>` +
      `<pulse-island data-island="P" data-props='[1,2]'></pulse-island>`
    );
    installGlobals(t, { document });
    const seen = [];
    await hydrateIslands({
      components: { P: ({ props }) => { seen.push(props); return null; } }
    }).hydrated;
    assert.deepStrictEqual(seen[0], { ok: 2 });
    assert.strictEqual(Object.getPrototypeOf(seen[0]), Object.prototype);
    assert.strictEqual({}.polluted, undefined);
    assert.deepStrictEqual(seen.slice(1), [{}, {}]);
  });

  test('idle islands wait for requestIdleCallback', async (t) => {
    const document = parsePage('<pulse-island data-island="Counter" data-hydrate="idle"></pulse-island>');
    const callbacks = [];
    installGlobals(t, { document, requestIdleCallback: cb => callbacks.push(cb) });
    const { hydrated, islands } = hydrateIslands({ components: { Counter: counterRender(document) } });
    await Promise.resolve();
    assert.strictEqual(islands[0].getAttribute('data-hydrated'), null);
    assert.strictEqual(callbacks.length, 1);
    callbacks[0]();
    await hydrated;
    assert.strictEqual(islands[0].textContent, 'client:none');
  });

  test('visible islands hydrate when they intersect', async (t) => {
    const document = parsePage(
      '<pulse-island data-island="Counter" data-hydrate="visible"></pulse-island>' +
      '<pulse-island data-island="Counter" data-hydrate="visible"></pulse-island>'
    );
    const observers = [];
    class FakeIntersectionObserver {
      constructor(callback, options) {
        this.callback = callback;
        this.options = options;
        this.observed = new Set();
        this.disconnected = false;
        observers.push(this);
      }
      observe(target) { this.observed.add(target); }
      unobserve(target) { this.observed.delete(target); }
      disconnect() { this.disconnected = true; }
    }
    installGlobals(t, { document, IntersectionObserver: FakeIntersectionObserver });

    const handle = hydrateIslands({ components: { Counter: counterRender(document) }, rootMargin: '50px' });
    assert.strictEqual(observers.length, 1, 'one observer for every island');
    const [observer] = observers;
    assert.deepStrictEqual(observer.options, { rootMargin: '50px' });
    assert.strictEqual(observer.observed.size, 2);

    const [first, second] = handle.islands;
    observer.callback([{ target: first, isIntersecting: true, intersectionRatio: 1 }, { target: second, isIntersecting: false, intersectionRatio: 0 }]);
    await handle.hydrate(first);
    assert.strictEqual(first.getAttribute('data-hydrated'), 'true');
    assert.strictEqual(second.getAttribute('data-hydrated'), null);
    assert.deepStrictEqual([...observer.observed], [second]);

    // hydrate() forces an island whatever its strategy
    await handle.hydrate(second);
    assert.strictEqual(second.textContent, 'client:none');

    handle.dispose();
    assert.strictEqual(observer.disconnected, true);
  });

  test('media islands hydrate when the query matches', async (t) => {
    const document = parsePage(
      '<pulse-island data-island="Wide" data-hydrate="media" data-media="(min-width: 800px)"></pulse-island>' +
      '<pulse-island data-island="Now" data-hydrate="media" data-media="(min-width: 1px)"></pulse-island>'
    );
    const listeners = new Set();
    const queries = { '(min-width: 800px)': false, '(min-width: 1px)': true };
    installGlobals(t, {
      document,
      matchMedia: query => ({
        matches: queries[query],
        addEventListener: (type, fn) => listeners.add(fn),
        removeEventListener: (type, fn) => listeners.delete(fn)
      })
    });
    const render = label => () => document.createTextNode(label);
    const { hydrated, islands, hydrate } = hydrateIslands({ components: { Wide: render('wide'), Now: render('now') } });
    await hydrated;
    assert.strictEqual(islands[1].textContent, 'now');
    assert.strictEqual(islands[0].getAttribute('data-hydrated'), null);
    assert.strictEqual(listeners.size, 1);

    const [listener] = listeners;
    listener({ matches: false });
    assert.strictEqual(listeners.size, 1);
    listener({ matches: true });
    assert.strictEqual(listeners.size, 0);
    await hydrate(islands[0]);
    assert.strictEqual(islands[0].textContent, 'wide');
  });

  test('none islands stay server-rendered; strategies without browser support hydrate at once', async (t) => {
    const document = parsePage(
      '<pulse-island data-island="Static" data-hydrate="none"><i>server</i></pulse-island>' +
      '<pulse-island data-island="Lazy" data-hydrate="visible"></pulse-island>' +
      '<pulse-island data-island="Lazy" data-hydrate="media" data-media="(min-width: 1px)"></pulse-island>'
    );
    installGlobals(t, { document });
    const { hydrated, islands } = hydrateIslands({
      components: { Static: () => document.createTextNode('client'), Lazy: () => document.createTextNode('lazy') }
    });
    await hydrated;
    assert.strictEqual(islands[0].textContent, 'server');
    assert.strictEqual(islands[1].textContent, 'lazy');
    assert.strictEqual(islands[2].textContent, 'lazy');
  });

  test('dispose() cancels pending idle islands and loads in flight', async (t) => {
    const document = parsePage(
      '<pulse-island data-island="Idle" data-hydrate="idle"></pulse-island>' +
      '<pulse-island data-island="Slow"></pulse-island>'
    );
    const cancelled = [];
    let release;
    installGlobals(t, { document, requestIdleCallback: () => 7, cancelIdleCallback: id => cancelled.push(id) });
    const handle = hydrateIslands({
      components: {
        Idle: () => document.createTextNode('idle'),
        Slow: () => new Promise(resolve => { release = () => resolve({ default: () => document.createTextNode('slow') }); })
      }
    });
    handle.dispose();
    assert.deepStrictEqual(cancelled, [7]);
    release();
    await handle.hydrate(handle.islands[1]);
    assert.strictEqual(handle.islands[1].getAttribute('data-hydrated'), null);
  });

  test('is a no-op without a document', async () => {
    const handle = hydrateIslands({ root: null, components: {} });
    assert.deepStrictEqual(handle.islands, []);
    await handle.hydrated;
    await handle.hydrate();
    handle.dispose();
  });
});

describe('@island directive', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pulse-islands-'));
  after(() => rmSync(dir, { recursive: true, force: true }));

  const page = directive => `@page Home
import Counter from './Counter.pulse'

state {
  n: 1
}

view {
  main {
    h1 "Home"
    Counter(start=5, label=n) ${directive}
  }
}
`;

  test('compiles a component call to island()', () => {
    const result = compile(page('@island(visible)'), { filename: 'Home.pulse' });
    assert.ok(result.success !== false, JSON.stringify(result.errors));
    assert.match(result.code, /import \{ island \} from 'pulse-js-framework\/runtime';/);
    assert.ok(result.code.includes(
      "island('Counter', Counter, { start: 5, label$: () => n.get(), label: n.get() }, { hydrate: 'visible' })"
    ), result.code);
  });

  test('defaults to the load strategy, and accepts every strategy', () => {
    const plain = compile(page('@island'), { filename: 'Home.pulse' });
    assert.ok(plain.code.includes("{ hydrate: 'load' })"), plain.code);
    for (const strategy of ['load', 'idle', 'visible', 'none']) {
      const result = compile(page(`@island(${strategy})`), { filename: 'Home.pulse' });
      assert.ok(result.code.includes(`{ hydrate: '${strategy}' })`), strategy);
    }
  });

  test('a string argument is a media query', () => {
    const result = compile(page('@island("(min-width: 800px)")'), { filename: 'Home.pulse' });
    assert.ok(result.code.includes(`{ hydrate: 'media', media: "(min-width: 800px)" })`), result.code);
  });

  test('rejects unknown strategies and islands with slot content', () => {
    const invalid = compile(page('@island(hover)'), { filename: 'Home.pulse' });
    assert.strictEqual(invalid.success, false);
    assert.match(JSON.stringify(invalid.errors), /hover/);

    const slotted = compile(page('@island { "child" }'), { filename: 'Home.pulse' });
    assert.strictEqual(slotted.success, false);
    assert.match(JSON.stringify(slotted.errors), /island/i);
  });

  test('does not import island() when no island is used', () => {
    const result = compile(page(''), { filename: 'Home.pulse' });
    assert.ok(!result.code.includes('island'), result.code);
  });

  test('server render, then hydration of the island only', async (t) => {
    const runtimeUrl = new URL('../runtime/index.js', import.meta.url).href;
    writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
    const counter = compile(`@page Counter

props {
  start: 0
}

view {
  span.count "start {start}"
}
`, { filename: 'Counter.pulse', runtime: runtimeUrl, scopeStyles: false });
    assert.ok(counter.success !== false, JSON.stringify(counter.errors));
    writeFileSync(join(dir, 'Counter.js'), counter.code);
    const home = compile(page('@island(idle)'), { filename: 'Home.pulse', runtime: runtimeUrl, scopeStyles: false });
    assert.ok(home.success !== false, JSON.stringify(home.errors));
    writeFileSync(join(dir, 'Home.js'), home.code);

    const { Home } = await import(pathToFileURL(join(dir, 'Home.js')).href);
    const { html } = await renderToString(() => Home.render());
    assert.match(html, /<pulse-island data-island="Counter" data-hydrate="idle"[^>]*data-props="/);
    assert.ok(html.includes('start 5'), html);
    assert.ok(html.includes('<h1>Home</h1>'), html);

    // Browser side: only the island's component is loaded
    const document = parsePage(html);
    const idle = [];
    installGlobals(t, {
      document, Node: MockNode, HTMLElement: MockHTMLElement, DocumentFragment: MockFragment,
      requestIdleCallback: cb => idle.push(cb)
    });
    const element = document.querySelector('pulse-island');
    assert.deepStrictEqual(JSON.parse(element.getAttribute('data-props')), { start: 5, label: 1 });
    const serverSpan = element.querySelector('span');

    // The compiled component renders in the page's document
    setAdapter(new BrowserDOMAdapter());
    t.after(() => resetAdapter());
    const handle = hydrateIslands({
      components: { Counter: () => import(pathToFileURL(join(dir, 'Counter.js')).href) }
    });
    assert.strictEqual(idle.length, 1);
    idle[0]();
    await handle.hydrated;
    assert.strictEqual(element.getAttribute('data-hydrated'), 'true');
    assert.notStrictEqual(element.querySelector('span'), serverSpan);
    assert.strictEqual(element.textContent, 'start 5');
    assert.strictEqual(element.childNodes[0].className, 'count');
    assert.strictEqual(document.querySelector('h1').textContent, 'Home');
  });
});
