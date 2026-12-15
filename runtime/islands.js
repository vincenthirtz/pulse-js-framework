/**
 * Pulse Islands - Partial hydration
 * @module pulse-js-framework/runtime/islands
 *
 * An SSR/SSG page ships as HTML; only the components marked as islands load
 * JavaScript, when their hydration strategy says so:
 *
 * | Strategy  | Hydrates                                         |
 * |-----------|--------------------------------------------------|
 * | `load`    | as soon as hydrateIslands() runs                 |
 * | `idle`    | when the browser is idle (requestIdleCallback)   |
 * | `visible` | when the island scrolls into view                |
 * | `media`   | when a media query matches                       |
 * | `none`    | never: server-rendered HTML only                 |
 *
 * In a .pulse view: `Counter(start=5) @island(visible)`, or
 * `@island("(min-width: 800px)")` for a media query.
 *
 * Server side, island() renders the component inside a
 * `<pulse-island data-island="Counter" data-hydrate="visible" data-props="{...}">`
 * wrapper. In the browser, hydrateIslands() loads each island's component
 * (lazily with import()) and renders it with the serialized props, replacing
 * the server HTML. Rendered client-side without SSR, island() simply renders
 * the component, so the same views work in SPAs.
 *
 * @example
 * // client entry of an SSR/SSG page: only island code is loaded
 * import { hydrateIslands } from 'pulse-js-framework/runtime/islands';
 *
 * hydrateIslands({
 *   components: {
 *     Counter: () => import('./components/Counter.js'),
 *     Search: () => import('./components/Search.js')
 *   }
 * });
 */

import { isSSRMode } from './pulse.js';
import { getAdapter } from './dom-adapter.js';
import { loggers } from './logger.js';

const log = loggers.dom;

/** Hydration strategies */
export const ISLAND_STRATEGIES = Object.freeze(['load', 'idle', 'visible', 'media', 'none']);

/** Keys never copied from serialized props */
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Serializable props: functions and reactive getters (`name$`) are dropped.
 * @param {Object} props
 * @returns {string|null} JSON, or null if not serializable
 * @private
 */
function serializeProps(props) {
  const plain = {};
  for (const [key, value] of Object.entries(props || {})) {
    if (key.endsWith('$') || typeof value === 'function' || value === undefined) continue;
    plain[key] = value;
  }
  try {
    return JSON.stringify(plain);
  } catch (err) {
    log.warn(`island(): props are not serializable, the island will hydrate without them: ${err.message}`);
    return null;
  }
}

/**
 * Parse serialized props into a plain object.
 * @param {string|null} json
 * @returns {Object}
 * @private
 */
function parseProps(json) {
  if (!json) return {};
  let value;
  try {
    value = JSON.parse(json);
  } catch {
    log.warn('hydrateIslands(): invalid data-props JSON, using no props');
    return {};
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const props = {};
  for (const [key, entry] of Object.entries(value)) {
    if (!FORBIDDEN_KEYS.has(key)) props[key] = entry;
  }
  return props;
}

/**
 * Append a render result to a parent through the adapter.
 * @private
 */
function appendResult(dom, parent, result) {
  if (result === null || result === undefined || result === false) return;
  if (Array.isArray(result)) {
    for (const item of result) appendResult(dom, parent, item);
  } else if (dom.isNode(result)) {
    dom.appendChild(parent, result);
  } else {
    dom.appendChild(parent, dom.createTextNode(String(result)));
  }
}

/**
 * Render a component: compiled component ({ render }) or render function.
 * @private
 */
function renderComponent(component, props) {
  if (typeof component === 'function') return component({ props });
  if (component && typeof component.render === 'function') return component.render({ props });
  throw new TypeError('island(): expected a compiled component or a render function');
}

/**
 * Render a component as an island.
 *
 * @param {string} name - Name used to find the component in hydrateIslands({ components })
 * @param {Object|Function} component - Compiled component or render function ({ props }) => Node
 * @param {Object} [props] - Props; must be JSON-serializable to reach the client
 * @param {Object} [options]
 * @param {'load'|'idle'|'visible'|'media'|'none'} [options.hydrate='load']
 * @param {string} [options.media] - Media query for the 'media' strategy
 * @returns {Node} The <pulse-island> element
 */
export function island(name, component, props = {}, options = {}) {
  const { hydrate = 'load', media = null } = options;
  if (typeof name !== 'string' || !/^[A-Za-z_$][\w$-]*$/.test(name)) {
    throw new TypeError(`island(): invalid island name "${name}"`);
  }
  if (!ISLAND_STRATEGIES.includes(hydrate)) {
    throw new TypeError(`island(): unknown hydration strategy "${hydrate}" (expected ${ISLAND_STRATEGIES.join(', ')})`);
  }
  if (hydrate === 'media' && !media) {
    throw new TypeError('island(): the "media" strategy needs a media query');
  }

  const dom = getAdapter();
  const wrapper = dom.createElement('pulse-island');
  dom.setAttribute(wrapper, 'data-island', name);
  dom.setAttribute(wrapper, 'data-hydrate', hydrate);
  if (media) dom.setAttribute(wrapper, 'data-media', media);
  // Layout-neutral wrapper
  dom.setAttribute(wrapper, 'style', 'display:contents');

  if (isSSRMode()) {
    const json = serializeProps(props);
    if (json !== null && json !== '{}') dom.setAttribute(wrapper, 'data-props', json);
  } else {
    // Client-side render (SPA): already interactive
    dom.setAttribute(wrapper, 'data-hydrated', 'true');
  }

  appendResult(dom, wrapper, renderComponent(component, props));
  return wrapper;
}

/**
 * Is a loader result a module (or component) rather than rendered content?
 * @private
 */
function isModuleLike(value, name) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && !('nodeType' in value) &&
    ('default' in value || name in value || typeof value.render === 'function');
}

/**
 * Pick the component of a loaded module: default export, a named export
 * matching the island, or the module itself when it is a compiled component.
 * @private
 */
function componentOf(loaded, name) {
  const component = loaded && typeof loaded === 'object' && typeof loaded.render !== 'function'
    ? (loaded.default ?? loaded[name])
    : loaded;
  if (!component || (typeof component !== 'function' && typeof component.render !== 'function')) {
    throw new Error(`The loader of island "${name}" did not provide a component`);
  }
  return component;
}

/**
 * Render an island from its registered entry: compiled component, render
 * function `({ props }) => Node`, or loader `() => import('./X.js')`.
 * A function without parameters is a loader when it returns a promise or a
 * module; otherwise what it returns is the rendered content.
 * @private
 */
async function renderEntry(entry, name, props, isDisposed) {
  if (entry && typeof entry === 'object' && typeof entry.render === 'function') return entry.render({ props });
  if (typeof entry !== 'function') throw new Error(`No component registered for island "${name}"`);
  if (entry.length > 0) return entry({ props });
  let output = entry();
  if (output && typeof output.then === 'function') {
    output = await output;
  } else if (!isModuleLike(output, name)) {
    return output;
  }
  if (isDisposed()) return undefined;
  return renderComponent(componentOf(output, name), props);
}

/**
 * Hydrate the islands of a server-rendered page.
 *
 * @param {Object} options
 * @param {Object<string, Object|Function>} options.components - Island name -> component,
 *   render function `({ props }) => Node`, or lazy loader `() => import('./X.js')`
 * @param {ParentNode} [options.root=document] - Where to look for islands
 * @param {string} [options.rootMargin='200px'] - IntersectionObserver margin for 'visible'
 * @param {function(Element, string): void} [options.onHydrate] - Called after each island hydrates
 * @param {function(Error, Element): void} [options.onError] - Called when an island fails
 * @returns {{ islands: Element[], hydrated: Promise<void>, hydrate: function(Element): Promise<void>, dispose: function(): void }}
 *   `hydrated` resolves when every island with a 'load' or 'idle' strategy is done
 */
export function hydrateIslands(options = {}) {
  const {
    components = {},
    root = typeof document !== 'undefined' ? document : null,
    rootMargin = '200px',
    onHydrate = null,
    onError = null
  } = options;

  if (!root || typeof root.querySelectorAll !== 'function') {
    return { islands: [], hydrated: Promise.resolve(), hydrate: async () => {}, dispose() {} };
  }

  const islands = Array.from(root.querySelectorAll('pulse-island[data-island]'))
    .filter(element => element.getAttribute('data-hydrated') !== 'true');
  const cleanups = [];
  const pending = new Map();
  let disposed = false;

  const hydrateOne = element => {
    if (pending.has(element)) return pending.get(element);
    const name = element.getAttribute('data-island');
    const promise = (async () => {
      if (disposed) return;
      if (!Object.prototype.hasOwnProperty.call(components, name)) {
        throw new Error(`No component registered for island "${name}"`);
      }
      const props = parseProps(element.getAttribute('data-props'));
      const result = await renderEntry(components[name], name, props, () => disposed);
      if (disposed) return;
      const nodes = [];
      const collect = value => {
        if (value === null || value === undefined || value === false) return;
        if (Array.isArray(value)) value.forEach(collect);
        else if (typeof value === 'object' && 'nodeType' in value) nodes.push(value);
        else nodes.push((element.ownerDocument || document).createTextNode(String(value)));
      };
      collect(result);
      element.replaceChildren(...nodes);
      element.setAttribute('data-hydrated', 'true');
      element.dispatchEvent(new CustomEvent('pulse:island-hydrated', { bubbles: true, detail: { name } }));
      if (onHydrate) onHydrate(element, name);
    })().catch(err => {
      log.warn(`Island "${name}" failed to hydrate:`, err.message);
      if (onError) onError(err, element);
    });
    pending.set(element, promise);
    return promise;
  };

  const eager = [];
  let observer = null;

  for (const element of islands) {
    const strategy = element.getAttribute('data-hydrate') || 'load';

    if (strategy === 'none') continue;

    if (strategy === 'idle') {
      eager.push(new Promise(resolve => {
        const run = () => resolve(hydrateOne(element));
        if (typeof requestIdleCallback === 'function') {
          const id = requestIdleCallback(run);
          cleanups.push(() => typeof cancelIdleCallback === 'function' && cancelIdleCallback(id));
        } else {
          const id = setTimeout(run, 1);
          cleanups.push(() => clearTimeout(id));
        }
      }));
      continue;
    }

    if (strategy === 'visible' && typeof IntersectionObserver === 'function') {
      if (!observer) {
        observer = new IntersectionObserver(entries => {
          for (const entry of entries) {
            if (entry.isIntersecting || entry.intersectionRatio > 0) {
              observer.unobserve(entry.target);
              hydrateOne(entry.target);
            }
          }
        }, { rootMargin });
        cleanups.push(() => observer.disconnect());
      }
      observer.observe(element);
      continue;
    }

    if (strategy === 'media') {
      const query = element.getAttribute('data-media');
      const mql = query && typeof matchMedia === 'function' ? matchMedia(query) : null;
      if (mql && !mql.matches) {
        const onChange = event => {
          if (!event.matches) return;
          mql.removeEventListener('change', onChange);
          hydrateOne(element);
        };
        mql.addEventListener('change', onChange);
        cleanups.push(() => mql.removeEventListener('change', onChange));
        continue;
      }
    }

    // 'load', or 'visible'/'media' without browser support: hydrate now
    eager.push(hydrateOne(element));
  }

  return {
    islands,
    hydrated: Promise.all(eager).then(() => undefined),
    /** Hydrate an island now, whatever its strategy */
    hydrate: element => hydrateOne(element),
    dispose() {
      disposed = true;
      for (const cleanup of cleanups) cleanup();
      cleanups.length = 0;
    }
  };
}

export default {
  island,
  hydrateIslands,
  ISLAND_STRATEGIES
};
