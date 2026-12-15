/**
 * Pulse Elements - Pulse components as standard Web Components
 * @module pulse-js-framework/runtime/element
 *
 * `defineElement()` registers a custom element backed by a Pulse component,
 * usable from plain HTML, React, Vue, Angular, Svelte or a CMS:
 *
 * - each instance gets its own state (components compiled with `@element`
 *   carry a per-instance `__setup()`; plain render functions work too)
 * - attributes and properties are reactive props (typed: String, Number,
 *   Boolean, Object/Array as JSON), optionally reflected to attributes
 * - Shadow DOM by default, with the component styles adopted in the shadow
 *   root and native `<slot>`s for slots; light DOM mode available
 * - `emit(name, detail)` dispatches bubbling, composed CustomEvents
 *
 * In a `.pulse` file, `@element "x-counter"` does all of this at compile time.
 *
 * @example
 * import { defineElement } from 'pulse-js-framework/runtime/element';
 *
 * defineElement('x-greeting', ({ props, emit }) => {
 *   const name = useProp(props, 'name', 'world');
 *   return el('button', () => `Hello ${name.get()}`, { onclick: () => emit('greet', name.get()) });
 * }, { props: { name: String } });
 *
 * // <x-greeting name="Ada"></x-greeting>
 */

import { pulse, untrack } from './pulse.js';
import { loggers } from './logger.js';

const log = loggers.dom;

/** Prop type converters (attribute string <-> value) */
const TYPES = new Map([
  [String, {
    fromAttribute: value => value,
    toAttribute: value => (value === null || value === undefined ? null : String(value))
  }],
  [Number, {
    fromAttribute: value => (value === null ? undefined : Number(value)),
    toAttribute: value => (value === null || value === undefined ? null : String(value))
  }],
  [Boolean, {
    fromAttribute: value => value !== null && value !== 'false',
    toAttribute: value => (value ? '' : null)
  }],
  [Object, {
    fromAttribute: parseJSONAttribute,
    toAttribute: value => (value === null || value === undefined ? null : JSON.stringify(value))
  }],
  [Array, {
    fromAttribute: parseJSONAttribute,
    toAttribute: value => (value === null || value === undefined ? null : JSON.stringify(value))
  }]
]);

/** Names that can never be custom element names */
const RESERVED_NAMES = new Set([
  'annotation-xml', 'color-profile', 'font-face', 'font-face-src',
  'font-face-uri', 'font-face-format', 'font-face-name', 'missing-glyph'
]);

/**
 * @param {string|null} value
 * @returns {*}
 * @private
 */
function parseJSONAttribute(value) {
  if (value === null) return undefined;
  try {
    return JSON.parse(value);
  } catch {
    log.warn(`Invalid JSON attribute value: ${value}`);
    return undefined;
  }
}

/**
 * Whether a string is a valid custom element name.
 * @param {string} name
 * @returns {boolean}
 */
export function isValidElementName(name) {
  return typeof name === 'string'
    && /^[a-z][a-z0-9._]*-[a-z0-9._-]*$/.test(name)
    && !RESERVED_NAMES.has(name);
}

/**
 * camelCase -> kebab-case attribute name.
 * @param {string} name
 * @returns {string}
 * @private
 */
function toAttributeName(name) {
  return name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
}

/**
 * Infer a prop type from its default value.
 * @private
 */
function inferType(value) {
  if (typeof value === 'number') return Number;
  if (typeof value === 'boolean') return Boolean;
  if (Array.isArray(value)) return Array;
  if (value !== null && typeof value === 'object') return Object;
  return String;
}

/**
 * Normalize the props option to { name: { type, default, attribute, reflect } }.
 * @private
 */
function normalizeProps(props) {
  const result = {};
  if (!props) return result;
  if (Array.isArray(props)) {
    for (const name of props) result[name] = { type: String, default: undefined, attribute: toAttributeName(name), reflect: false };
    return result;
  }
  for (const [name, spec] of Object.entries(props)) {
    if (typeof spec === 'function') {
      result[name] = { type: spec, default: undefined, attribute: toAttributeName(name), reflect: false };
    } else if (spec && typeof spec === 'object' && !Array.isArray(spec) && ('type' in spec || 'default' in spec || 'attribute' in spec || 'reflect' in spec)) {
      result[name] = {
        type: spec.type ?? inferType(spec.default),
        default: spec.default,
        attribute: spec.attribute === false ? null : (spec.attribute ?? toAttributeName(name)),
        reflect: Boolean(spec.reflect)
      };
    } else {
      // Plain default value
      result[name] = { type: inferType(spec), default: spec, attribute: toAttributeName(name), reflect: false };
    }
  }
  return result;
}

/**
 * Resolve the per-instance render function of a component.
 * @private
 */
function resolveRender(component) {
  if (typeof component === 'function') return component;
  if (component && typeof component.__setup === 'function') return component.__setup();
  if (component && typeof component.render === 'function') return component.render;
  throw new TypeError('defineElement() expects a render function or a compiled Pulse component');
}

/**
 * Normalize a render result to nodes.
 * @private
 */
function toNodes(result) {
  if (result === null || result === undefined || result === false) return [];
  const list = Array.isArray(result) ? result.flat() : [result];
  return list
    .filter(item => item !== null && item !== undefined && item !== false)
    .map(item => (typeof item === 'object' && 'nodeType' in item ? item : document.createTextNode(String(item))));
}

/**
 * Create the shadow root styles (constructable stylesheet, or <style> fallback).
 * @private
 */
function adoptStyles(root, css, sheetCache) {
  if (!css) return;
  if (typeof CSSStyleSheet === 'function' && 'adoptedStyleSheets' in root) {
    try {
      if (!sheetCache.sheet) {
        sheetCache.sheet = new CSSStyleSheet();
        sheetCache.sheet.replaceSync(css);
      }
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheetCache.sheet];
      return;
    } catch {
      // fall through to <style>
    }
  }
  const style = document.createElement('style');
  style.textContent = css;
  root.appendChild(style);
}

/**
 * Define a custom element backed by a Pulse component.
 *
 * @param {string} tagName - Custom element name (must contain a hyphen)
 * @param {Function|Object} component - `({ props, slots, host, emit }) => Node`, or a compiled component
 * @param {Object} [options]
 * @param {Object|string[]} [options.props] - name -> type (String, Number, Boolean, Object, Array),
 *   default value, or { type, default, attribute, reflect }
 * @param {string} [options.styles] - CSS for the shadow root
 * @param {boolean|'open'|'closed'} [options.shadow='open'] - Shadow DOM mode; false renders in light DOM
 * @param {Object} [options.registry] - CustomElementRegistry (default: window.customElements)
 * @returns {CustomElementConstructor|undefined} The element class (undefined where custom elements are unavailable, e.g. SSR)
 */
export function defineElement(tagName, component, options = {}) {
  if (!isValidElementName(tagName)) {
    throw new TypeError(`defineElement(): "${tagName}" is not a valid custom element name (lowercase, with a hyphen)`);
  }
  if (typeof component !== 'function' && !(component && (typeof component.__setup === 'function' || typeof component.render === 'function'))) {
    throw new TypeError('defineElement() expects a render function or a compiled Pulse component');
  }

  const registry = options.registry ?? (typeof customElements !== 'undefined' ? customElements : null);
  const Base = typeof HTMLElement !== 'undefined' ? HTMLElement : null;
  if (!registry || !Base) return undefined;

  const existing = registry.get(tagName);
  if (existing) {
    if (existing.__pulseComponent !== component) {
      log.warn(`defineElement(): <${tagName}> is already defined; keeping the first definition`);
    }
    return existing;
  }

  const props = normalizeProps(options.props);
  const shadowMode = options.shadow === undefined || options.shadow === true ? 'open' : options.shadow;
  const styles = options.styles ?? (component && typeof component === 'object' ? component.styles : undefined);
  const sheetCache = { sheet: null };
  const attributeToProp = new Map();
  for (const [name, spec] of Object.entries(props)) {
    if (spec.attribute) attributeToProp.set(spec.attribute, name);
  }

  class PulseElement extends Base {
    static get observedAttributes() {
      return [...attributeToProp.keys()];
    }

    constructor() {
      super();
      /** @type {Object<string, import('./pulse.js').Pulse>} */
      this._pulseProps = {};
      this._pulseRendered = false;
      this._pulseReflecting = false;
      for (const [name, spec] of Object.entries(props)) {
        this._pulseProps[name] = pulse(spec.default);
      }
      // Properties set before the element was upgraded
      for (const name of Object.keys(props)) {
        if (Object.prototype.hasOwnProperty.call(this, name)) {
          const value = this[name];
          delete this[name];
          this[name] = value;
        }
      }
    }

    connectedCallback() {
      if (this._pulseRendered) return;
      this._pulseRendered = true;

      const root = shadowMode ? (this.shadowRoot ?? this.attachShadow({ mode: shadowMode })) : this;
      if (shadowMode) adoptStyles(root, styles, sheetCache);

      // Light DOM content becomes the default slot without shadow DOM
      const lightChildren = shadowMode ? [] : Array.from(this.childNodes);

      const propGetters = {};
      for (const name of Object.keys(props)) {
        propGetters[`${name}$`] = () => this._pulseProps[name].get();
      }

      const slots = new Proxy({}, {
        get: (_, slotName) => {
          if (typeof slotName !== 'string') return undefined;
          return () => {
            if (shadowMode) {
              const slot = document.createElement('slot');
              if (slotName !== 'default') slot.setAttribute('name', slotName);
              return slot;
            }
            if (slotName === 'default') {
              return lightChildren.filter(node => !(node.getAttribute && node.getAttribute('slot')));
            }
            return lightChildren.filter(node => node.getAttribute && node.getAttribute('slot') === slotName);
          };
        },
        has: () => true
      });

      const host = this;
      const render = resolveRender(component);
      const nodes = untrack(() => toNodes(render({
        props: propGetters,
        slots,
        host,
        emit: (name, detail) => host.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }))
      })));

      if (!shadowMode) {
        for (const child of lightChildren) {
          if (child.parentNode === this) this.removeChild(child);
        }
      }
      for (const node of nodes) root.appendChild(node);
    }

    attributeChangedCallback(attribute, _oldValue, value) {
      if (this._pulseReflecting) return;
      const name = attributeToProp.get(attribute);
      if (!name) return;
      this._pulseProps[name].set(props[name].type && TYPES.has(props[name].type)
        ? TYPES.get(props[name].type).fromAttribute(value)
        : value);
    }
  }

  for (const [name, spec] of Object.entries(props)) {
    Object.defineProperty(PulseElement.prototype, name, {
      configurable: true,
      enumerable: true,
      get() {
        return this._pulseProps[name].peek();
      },
      set(value) {
        this._pulseProps[name].set(value);
        if (spec.reflect && spec.attribute && TYPES.has(spec.type)) {
          const attribute = TYPES.get(spec.type).toAttribute(value);
          this._pulseReflecting = true;
          try {
            if (attribute === null) this.removeAttribute(spec.attribute);
            else this.setAttribute(spec.attribute, attribute);
          } finally {
            this._pulseReflecting = false;
          }
        }
      }
    });
  }

  PulseElement.__pulseComponent = component;
  registry.define(tagName, PulseElement);
  return PulseElement;
}

export default {
  defineElement,
  isValidElementName
};
