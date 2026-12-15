/**
 * Pulse DOM Static Templates
 * Clone-based creation of static subtrees (used by the compiler)
 *
 * The compiler hoists each fully static subtree of a view (no bindings,
 * events, directives or components) into `staticNode(() => el(...))`.
 * The first call builds the subtree with el() (auto-ARIA included) and keeps
 * a pristine copy; later calls return `cloneNode(true)` of it, which avoids
 * re-parsing selectors and re-creating each element one by one.
 *
 * @module dom-static
 */

import { getAdapter } from './dom-adapter.js';
import { isHydratingMode } from './ssr-hydrator.js';

/**
 * Wrap a static subtree factory so that it is built once per DOM adapter
 * and cloned afterwards.
 *
 * Falls back to calling the factory when hydrating (existing nodes are
 * claimed instead) or when nodes cannot be cloned.
 *
 * @param {function(): Node} factory - Builds the subtree (static el() calls only)
 * @returns {function(): Node} Returns a fresh copy of the subtree on each call
 * @example
 * const card = staticNode(() => el('.card', el('h2', 'Title'), el('p', 'Text')));
 * container.appendChild(card());
 */
export function staticNode(factory) {
  /** @type {WeakMap<Object, Node|null>} adapter -> pristine subtree (null: not cloneable) */
  const templates = new WeakMap();

  return function createStatic() {
    if (isHydratingMode()) return factory();

    const dom = getAdapter();
    const template = templates.get(dom);
    if (template) return template.cloneNode(true);
    if (template === null) return factory();

    const node = factory();
    if (node && typeof node.cloneNode === 'function') {
      // Keep a pristine copy: the returned node may be changed by user code
      templates.set(dom, node.cloneNode(true));
    } else {
      templates.set(dom, null);
    }
    return node;
  };
}

export default { staticNode };
