/**
 * Web Components tests: defineElement() and the @element compiler directive.
 *
 * A minimal custom elements registry and Shadow DOM are emulated on top of
 * the mock DOM: construction from the registry, observed attribute
 * callbacks, attachShadow(), connectedCallback() on insertion.
 */

import { describe, test, after } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createDOM, HTMLElement as MockHTMLElement, DocumentFragment } from './mock-dom.js';

const { document: mockDocument, Node } = createDOM();
global.document = mockDocument;
global.Node = Node;

const tagByClass = new Map();
const classByTag = new Map();

class TestHTMLElement extends MockHTMLElement {
  constructor() {
    let ctor = new.target;
    while (ctor && !tagByClass.has(ctor)) ctor = Object.getPrototypeOf(ctor);
    super(tagByClass.get(ctor) || 'unknown-element');
    this.shadowRoot = null;
  }
  attachShadow({ mode }) {
    this.shadowRoot = new DocumentFragment();
    this.shadowRoot.mode = mode;
    this.shadowRoot.adoptedStyleSheets = [];
    return this.shadowRoot;
  }
  setAttribute(name, value) {
    const old = this.getAttribute(name);
    super.setAttribute(name, value);
    this._notifyAttribute(name, old, String(value));
  }
  removeAttribute(name) {
    const old = this.getAttribute(name);
    super.removeAttribute(name);
    this._notifyAttribute(name, old, null);
  }
  _notifyAttribute(name, old, value) {
    const observed = this.constructor.observedAttributes || [];
    if (observed.includes(name) && typeof this.attributeChangedCallback === 'function') {
      this.attributeChangedCallback(name, old, value);
    }
  }
}

class FakeCSSStyleSheet {
  replaceSync(css) {
    this.css = css;
  }
}

global.HTMLElement = TestHTMLElement;
global.CSSStyleSheet = FakeCSSStyleSheet;
global.customElements = {
  define(name, ctor) {
    if (classByTag.has(name)) throw new Error(`${name} already defined`);
    classByTag.set(name, ctor);
    tagByClass.set(ctor, name);
  },
  get(name) {
    return classByTag.get(name);
  }
};

/** Create an element like the parser would, then connect it */
function create(tag, attributes = {}, children = []) {
  const Ctor = customElements.get(tag);
  const element = new Ctor();
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  for (const child of children) element.appendChild(child);
  mockDocument.body.appendChild(element);
  element.connectedCallback();
  return element;
}

/** Text content of a node tree, including shadow roots */
function textOf(node) {
  if (node.nodeType === 3) return node.textContent;
  let text = '';
  for (const child of node.childNodes || []) text += textOf(child);
  return text;
}

const { pulse, computed, useProp } = await import('../runtime/pulse.js');
const { el, text } = await import('../runtime/dom.js');
const { defineElement, isValidElementName } = await import('../runtime/element.js');
const { compile } = await import('../compiler/index.js');

describe('defineElement', () => {
  test('renders in a shadow root with reactive attribute props', () => {
    defineElement('x-hello', ({ props }) => {
      const name = useProp(props, 'name', 'world');
      return el('p', text(() => `Hello ${name.get()}`));
    }, { props: { name: String }, styles: 'p { color: red }' });

    const element = create('x-hello', { name: 'Ada' });
    assert.strictEqual(element.shadowRoot.mode, 'open');
    assert.strictEqual(textOf(element.shadowRoot), 'Hello Ada');
    assert.strictEqual(element.shadowRoot.adoptedStyleSheets[0].css, 'p { color: red }');
    element.setAttribute('name', 'Grace');
    assert.strictEqual(textOf(element.shadowRoot), 'Hello Grace');
    element.name = 'Linus';
    assert.strictEqual(textOf(element.shadowRoot), 'Hello Linus');
    assert.strictEqual(element.name, 'Linus');
  });

  test('converts attributes by type and maps camelCase to kebab-case', () => {
    let seen;
    defineElement('x-typed', ({ props }) => {
      const count = useProp(props, 'count');
      const open = useProp(props, 'isOpen');
      const tags = useProp(props, 'tags');
      seen = computed(() => ({ count: count.get(), open: open.get(), tags: tags.get() }));
      return null;
    }, { props: { count: 0, isOpen: false, tags: { type: Array, default: [] } } });

    const element = create('x-typed', { count: '3', 'is-open': '', tags: '["a","b"]' });
    assert.deepStrictEqual(seen.get(), { count: 3, open: true, tags: ['a', 'b'] });
    element.removeAttribute('is-open');
    element.setAttribute('tags', 'not json');
    assert.strictEqual(seen.get().open, false);
    assert.strictEqual(seen.get().tags, undefined);
  });

  test('defaults apply until an attribute is set', () => {
    let label;
    defineElement('x-default', ({ props }) => {
      label = useProp(props, 'label');
      return null;
    }, { props: { label: { type: String, default: 'Untitled' } } });
    create('x-default');
    assert.strictEqual(label.get(), 'Untitled');
  });

  test('reflects props to attributes when asked', () => {
    defineElement('x-reflect', () => null, { props: { active: { type: Boolean, reflect: true }, size: { type: Number, reflect: true } } });
    const element = create('x-reflect');
    element.active = true;
    element.size = 2;
    assert.strictEqual(element.getAttribute('active'), '');
    assert.strictEqual(element.getAttribute('size'), '2');
    element.active = false;
    assert.strictEqual(element.hasAttribute('active'), false);
  });

  test('slots become native <slot> elements in shadow DOM', () => {
    defineElement('x-card', ({ slots }) => el('.card', slots.title(), slots.default()));
    const element = create('x-card');
    const [card] = element.shadowRoot.childNodes;
    const slotsFound = card.childNodes.map(node => [node.tagName, node.getAttribute('name')]);
    assert.deepStrictEqual(slotsFound, [['SLOT', 'title'], ['SLOT', null]]);
  });

  test('light DOM mode projects children into slots', () => {
    defineElement('x-light', ({ slots }) => el('section', slots.header(), slots.default()), { shadow: false });
    const header = mockDocument.createElement('h2');
    header.setAttribute('slot', 'header');
    header.textContent = 'Title';
    const body = mockDocument.createTextNode('Body');
    const element = create('x-light', {}, [header, body]);
    assert.strictEqual(element.shadowRoot, null);
    const [section] = element.childNodes;
    assert.strictEqual(section.tagName, 'SECTION');
    assert.strictEqual(textOf(section), 'TitleBody');
  });

  test('emit dispatches composed, bubbling custom events', () => {
    let emit;
    defineElement('x-emitter', ctx => {
      emit = ctx.emit;
      return null;
    });
    const element = create('x-emitter');
    const events = [];
    element.addEventListener('change', event => events.push(event));
    emit('change', { value: 1 });
    assert.strictEqual(events.length, 1);
    assert.deepStrictEqual(events[0].detail, { value: 1 });
    assert.strictEqual(events[0].bubbles, true);
    assert.strictEqual(events[0].composed, true);
  });

  test('renders once, even when reconnected', () => {
    let renders = 0;
    defineElement('x-once', () => {
      renders++;
      return null;
    });
    const element = create('x-once');
    element.connectedCallback();
    assert.strictEqual(renders, 1);
  });

  test('keeps the first definition of a tag', () => {
    const first = defineElement('x-twice', () => null);
    const second = defineElement('x-twice', () => 'other');
    assert.strictEqual(first, second);
  });

  test('validates names and components', () => {
    assert.strictEqual(isValidElementName('my-app'), true);
    assert.strictEqual(isValidElementName('myapp'), false);
    assert.strictEqual(isValidElementName('My-App'), false);
    assert.strictEqual(isValidElementName('font-face'), false);
    assert.throws(() => defineElement('nohyphen', () => null), TypeError);
    assert.throws(() => defineElement('x-bad', {}), TypeError);
  });

  test('returns undefined without custom elements (SSR)', () => {
    const registry = global.customElements;
    global.customElements = undefined;
    try {
      assert.strictEqual(defineElement('x-ssr', () => null), undefined);
    } finally {
      global.customElements = registry;
    }
  });
});

describe('@element compiler directive', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pulse-element-'));
  after(() => rmSync(dir, { recursive: true, force: true }));
  const runtimeUrl = new URL('../runtime/index.js', import.meta.url).href;

  async function compileAndImport(name, source) {
    const result = compile(source, { filename: `${name}.pulse`, runtime: runtimeUrl });
    assert.ok(result.success !== false, JSON.stringify(result.errors));
    const file = join(dir, `${name}.mjs`);
    writeFileSync(file, result.code);
    return { code: result.code, module: await import(pathToFileURL(file).href) };
  }

  test('compiles a component into a custom element with per-instance state', async () => {
    const { code, module } = await compileAndImport('Counter', `
@page Counter
@element "x-counter"

props {
  label: "Count"
}

state {
  count: 0
}

actions {
  increment() { count++ }
}

view {
  .counter {
    span "{label}: {count}"
    button @click(increment()) "+"
  }
}

style {
  .counter { padding: 8px }
}
`);
    assert.ok(!code.includes('document.head.appendChild'), 'styles must not go to <head>');
    assert.strictEqual(module.Counter.tag, 'x-counter');
    assert.strictEqual(typeof module.Counter.__setup, 'function');

    const first = create('x-counter', { label: 'Clicks' });
    const second = create('x-counter');
    assert.strictEqual(textOf(first.shadowRoot), 'Clicks: 0+');
    assert.strictEqual(textOf(second.shadowRoot), 'Count: 0+');
    assert.ok(first.shadowRoot.adoptedStyleSheets[0].css.includes('padding: 8px'));

    // Each instance has its own state
    const button = first.shadowRoot.childNodes[0].childNodes[1];
    button.click();
    button.click();
    assert.strictEqual(textOf(first.shadowRoot), 'Clicks: 2+');
    assert.strictEqual(textOf(second.shadowRoot), 'Count: 0+');

    first.setAttribute('label', 'Taps');
    assert.strictEqual(textOf(first.shadowRoot), 'Taps: 2+');
  });

  test('init() runs once per instance', async () => {
    const { module } = await compileAndImport('Clock', `
@page Clock
@element "x-clock"

state {
  started: 0
}

actions {
  init() { started = started + 1 }
}

view {
  p "started {started}"
}
`);
    const element = create('x-clock');
    assert.strictEqual(textOf(element.shadowRoot), 'started 1');
    // render() outside the element is an independent instance too
    const standalone = module.Clock.render();
    assert.ok(standalone);
  });

  test('rejects invalid element names at compile time', () => {
    const result = compile('@element "Counter"\nview { p "x" }', { filename: 'Bad.pulse' });
    assert.strictEqual(result.success, false);
    assert.match(result.errors[0].message, /Invalid custom element name "Counter"/);
  });

  test('components without @element are unchanged', () => {
    const result = compile('@page Plain\nstate { n: 0 }\nview { p "{n}" }\nstyle { p { color: red } }', { filename: 'Plain.pulse' });
    assert.ok(!result.code.includes('__setup'));
    assert.ok(!result.code.includes('defineElement'));
    assert.ok(result.code.includes('document.head.appendChild'));
  });
});
