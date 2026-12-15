/**
 * Static subtree cloning: staticNode() runtime helper, MockNode.cloneNode(),
 * and the compiler hoisting of fully static view subtrees.
 */

import { describe, test, beforeEach, afterEach, after } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { MockDOMAdapter, setAdapter, resetAdapter } from '../runtime/dom-adapter.js';
import { el } from '../runtime/dom.js';
import { staticNode } from '../runtime/dom-static.js';
import { setHydrationMode } from '../runtime/ssr-hydrator.js';
import { renderToString } from '../runtime/ssr.js';
import { compile } from '../compiler/index.js';

describe('MockNode.cloneNode', () => {
  test('copies attributes and the subtree, not links or listeners', () => {
    const adapter = new MockDOMAdapter();
    const root = adapter.createElement('div');
    adapter.setAttribute(root, 'data-x', '1');
    root.className = 'box';
    const child = adapter.createElement('span');
    adapter.appendChild(child, adapter.createTextNode('hi'));
    adapter.appendChild(root, child);
    root.addEventListener('click', () => {});
    adapter.appendChild(adapter.getBody(), root);

    const shallow = root.cloneNode();
    assert.strictEqual(shallow.childNodes.length, 0);
    const copy = root.cloneNode(true);
    assert.strictEqual(copy.parentNode, null);
    assert.strictEqual(copy.getAttribute('data-x'), '1');
    assert.strictEqual(copy.className, 'box');
    assert.strictEqual(copy.childNodes[0].tagName, 'SPAN');
    assert.strictEqual(copy.childNodes[0].childNodes[0].data, 'hi');
    assert.notStrictEqual(copy.childNodes[0], child);
    assert.strictEqual(copy._eventListeners.size, 0);

    adapter.setAttribute(copy, 'data-x', '2');
    assert.strictEqual(root.getAttribute('data-x'), '1');
  });
});

describe('staticNode', () => {
  let adapter;

  beforeEach(() => {
    adapter = new MockDOMAdapter();
    setAdapter(adapter);
  });

  afterEach(() => {
    resetAdapter();
    setHydrationMode(false);
  });

  test('builds once per adapter, then clones', () => {
    let builds = 0;
    const card = staticNode(() => {
      builds++;
      return el('.card', el('h2', 'Title'), el('p', 'Body'));
    });
    const first = card();
    const second = card();
    const third = card();
    assert.strictEqual(builds, 1);
    assert.notStrictEqual(first, second);
    assert.notStrictEqual(second, third);
    assert.strictEqual(second.childNodes[0].childNodes[0].data, 'Title');

    setAdapter(new MockDOMAdapter());
    card();
    assert.strictEqual(builds, 2);
  });

  test('copies are independent of changes made to returned nodes', () => {
    const list = staticNode(() => el('ul', el('li', 'a'), el('li', 'b')));
    const first = list();
    first.childNodes[0].childNodes[0].data = 'changed';
    const second = list();
    assert.strictEqual(second.childNodes[0].childNodes[0].data, 'a');
  });

  test('keeps auto-ARIA attributes applied by el()', () => {
    const toolbar = staticNode(() => el('div', el('button', 'Save'), el('dialog', 'Hi')));
    toolbar();
    const copy = toolbar();
    assert.strictEqual(copy.childNodes[0].getAttribute('type'), 'button');
    assert.strictEqual(copy.childNodes[1].getAttribute('aria-modal'), 'true');
  });

  test('calls the factory every time while hydrating', () => {
    let builds = 0;
    const node = staticNode(() => {
      builds++;
      return adapter.createElement('div');
    });
    setHydrationMode(true);
    node();
    node();
    assert.strictEqual(builds, 2);
  });

  test('falls back to the factory for non-cloneable results', () => {
    let builds = 0;
    const value = staticNode(() => {
      builds++;
      return 'text';
    });
    assert.strictEqual(value(), 'text');
    assert.strictEqual(value(), 'text');
    assert.strictEqual(builds, 2);
  });
});

describe('compiler static subtree hoisting', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pulse-static-'));
  after(() => rmSync(dir, { recursive: true, force: true }));
  const runtimeUrl = new URL('../runtime/index.js', import.meta.url).href;

  const source = `
@page Landing

import Badge from './Badge.pulse'

state {
  name: "Ada"
  items: ["x", "y"]
  open: false
}

view {
  main {
    header.hero {
      h1 "Welcome"
      p.lead "A static intro"
      nav[aria-label=Main] {
        a[href=/docs] "Docs"
        a[href=/blog] "Blog"
      }
    }
    section {
      h2 "Hello {name}"
      ul {
        li "One"
        li "Two"
      }
      div {
        span "with event"
        button @click(open = !open) "Toggle"
      }
      div {
        span "with binding"
        input[value={name}]
      }
      div {
        Badge "component"
        span "inside"
      }
      ul {
        @for (item of items) {
          li "{item}"
        }
      }
    }
    footer "single element"
  }
}
`;

  function compileView(options = {}) {
    const result = compile(source, { filename: 'Landing.pulse', scopeStyles: false, ...options });
    assert.ok(result.success !== false, JSON.stringify(result.errors));
    return result.code;
  }

  test('hoists only fully static subtrees of two elements or more', () => {
    const code = compileView();
    const declarations = code.match(/const _static\d+ = staticNode/g) || [];
    assert.strictEqual(declarations.length, 2, code);
    assert.ok(code.includes("import { staticNode } from 'pulse-js-framework/runtime';"));
    const hoisted = code.slice(code.indexOf('// Static subtrees'), code.indexOf('// State'));
    assert.ok(hoisted.includes("el('header.hero'"));
    assert.ok(hoisted.includes("el('li',\n      \"One\")"));
    for (const dynamic of ['Toggle', 'with binding', 'inside', 'single element', 'Hello']) {
      assert.ok(!hoisted.includes(dynamic), `${dynamic} must not be hoisted`);
    }
  });

  test('can be disabled', () => {
    const code = compileView({ staticTemplates: false });
    assert.ok(!code.includes('staticNode'));
  });

  test('hoists at module level for @element components too', () => {
    const result = compile('@page Card\n@element "x-card"\nstate { n: 0 }\nview { .card { h2 "Title" p "Text" span "{n}" } }', { filename: 'Card.pulse' });
    const code = result.code;
    assert.ok(code.indexOf('const _static0') < code.indexOf('function __setup()'), code);
  });

  test('renders the same HTML with and without cloning', async () => {
    // Stub for the imported component (the compiler rewrites .pulse to .js)
    writeFileSync(join(dir, 'Badge.js'), 'export default { render: () => null };\n');
    writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
    const render = async (name, options) => {
      const code = compileView({ runtime: runtimeUrl, ...options });
      const file = join(dir, `${name}.mjs`);
      writeFileSync(file, code);
      const module = await import(pathToFileURL(file).href);
      // Render twice: the second render uses the clones
      await renderToString(() => module.Landing.render());
      return (await renderToString(() => module.Landing.render())).html;
    };
    const cloned = await render('Cloned', {});
    const plain = await render('Plain', { staticTemplates: false });
    assert.ok(cloned.includes('<nav aria-label="Main">'), cloned);
    assert.strictEqual(cloned, plain);
  });
});
