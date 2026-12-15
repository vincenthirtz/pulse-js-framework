/**
 * Pulse Server Components (PSC) - Server Rendering Helpers
 *
 * Server-side helpers for rendering Server Components with async support
 * and Client Component boundary detection.
 *
 * @module pulse-js-framework/runtime/server-components/server
 */

import { markClientBoundary } from './serializer.js';
import { RuntimeError } from '../errors.js';
import { MockDOMAdapter, withAdapterAsync } from '../dom-adapter.js';
import { serializeChildren } from '../ssr-serializer.js';
import { loggers } from '../logger.js';

const log = loggers.dom;

/**
 * Name of a component for error messages.
 * @param {unknown} component
 * @returns {string}
 */
function componentName(component) {
  return (typeof component === 'function' && component.name) || 'anonymous';
}

// ============================================================================
// Server Component Rendering
// ============================================================================

/**
 * Render a Server Component with support for async components.
 * Executes async component functions and waits for their results.
 *
 * @param {Function} component - Component factory function
 * @param {Object} props - Component props
 * @param {Object} options - Rendering options
 * @param {Set<string>} [options.clientComponents] - Set of Client Component IDs
 * @param {number} [options.timeout=5000] - Timeout for async components (ms)
 * @returns {Promise<Node>} Rendered DOM node
 *
 * @example
 * async function ServerProductPage({ productId }) {
 *   const product = await db.products.findById(productId);
 *   return el('.product', product.name);
 * }
 *
 * const node = await renderServerComponent(ServerProductPage, { productId: 123 });
 */
export async function renderServerComponent(component, props = {}, options = {}) {
  const timeout = options.timeout || 5000;
  const name = componentName(component);
  const clientComponents = options.clientComponents || new Set();

  try {
    // Execute component (may be async)
    const result = await executeAsyncComponent(component, props, timeout);

    // Mark Client Component boundaries in the tree
    if (result && clientComponents.size > 0) {
      markClientBoundaries(result, clientComponents);
    }

    return result;

  } catch (error) {
    const isTimeout = error?.code === 'PSC_ASYNC_COMPONENT_TIMEOUT';

    throw new RuntimeError(
      isTimeout
        ? `Server Component rendering timed out after ${timeout}ms`
        : `Server Component rendering failed: ${name}`,
      {
        code: isTimeout ? 'PSC_SERVER_RENDER_TIMEOUT' : 'PSC_SERVER_RENDER_FAILED',
        context: `Component: ${name}`,
        suggestion: isTimeout
          ? `Increase timeout or optimize component: ${name}`
          : 'Check component for errors or timeout issues',
        // Keep the component's own error, not our wrapper around it
        cause: error?.code === 'PSC_ASYNC_COMPONENT_FAILED' ? error.cause : error
      }
    );
  }
}

/**
 * Execute an async Server Component with timeout.
 * Handles both sync and async component functions.
 *
 * @param {Function} component - Component factory
 * @param {Object} props - Component props
 * @param {number} timeout - Timeout in milliseconds
 * @returns {Promise<any>} Component result
 *
 * @example
 * async function MyComponent(props) {
 *   const data = await fetchData(props.id);
 *   return el('div', data.name);
 * }
 *
 * const result = await executeAsyncComponent(MyComponent, { id: 1 }, 5000);
 */
export async function executeAsyncComponent(component, props, timeout = 5000) {
  if (typeof component !== 'function') {
    throw new RuntimeError('Component must be a function', {
      code: 'PSC_INVALID_COMPONENT',
      context: `Received: ${typeof component}`
    });
  }

  const name = componentName(component);
  const timedOut = Symbol('timeout');
  let timer = null;

  // Race the component with a timer that is always cleared afterwards,
  // so a fast render does not keep the process alive.
  const timeoutPromise = new Promise((resolve) => {
    timer = setTimeout(() => resolve(timedOut), timeout);
  });

  let result;
  try {
    // A synchronous throw is turned into a rejection here
    const resultPromise = new Promise((resolve) => resolve(component(props)));
    result = await Promise.race([resultPromise, timeoutPromise]);
  } catch (error) {
    throw new RuntimeError(`Async component execution failed: ${name}`, {
      code: 'PSC_ASYNC_COMPONENT_FAILED',
      context: `Component: ${name}`,
      cause: error
    });
  } finally {
    clearTimeout(timer);
  }

  if (result === timedOut) {
    throw new RuntimeError(`Component execution timed out after ${timeout}ms`, {
      code: 'PSC_ASYNC_COMPONENT_TIMEOUT',
      context: `Component: ${name}`
    });
  }
  return result;
}

// ============================================================================
// Client Component Boundary Detection
// ============================================================================

/**
 * Detect and mark Client Component boundaries in a DOM tree.
 * Walks the tree and marks elements that are Client Components.
 *
 * @param {Node} node - Root node to process
 * @param {Set<string>} clientComponents - Set of Client Component IDs
 *
 * @example
 * const tree = el('.app',
 *   ServerComponent(),
 *   ClientButton({ text: 'Click' }) // Will be marked as client boundary
 * );
 *
 * markClientBoundaries(tree, new Set(['ClientButton']));
 */
export function markClientBoundaries(node, clientComponents) {
  if (!node || !clientComponents || clientComponents.size === 0) {
    return;
  }

  // Check if this node is a Client Component
  const componentId = detectClientComponent(node);
  if (componentId && clientComponents.has(componentId)) {
    // Extract props from the element
    const props = extractComponentProps(node);
    markClientBoundary(node, componentId, props);
    return; // Don't traverse into client boundaries
  }

  // Recursively process children
  if (node.childNodes) {
    for (let i = 0; i < node.childNodes.length; i++) {
      markClientBoundaries(node.childNodes[i], clientComponents);
    }
  }
}

/**
 * Detect if a node is a Client Component by checking for markers.
 * Client Components are identified by data-component-id attribute or
 * special class names.
 *
 * @param {Node} node - Node to check
 * @returns {string|null} Component ID or null
 */
function detectClientComponent(node) {
  if (!node || node.nodeType !== 1) {
    return null;
  }

  // Check for explicit component ID attribute
  if (node.hasAttribute && node.hasAttribute('data-component-id')) {
    return node.getAttribute('data-component-id');
  }

  // Check for component class marker (e.g., 'pulse-component-Button')
  if (node.className && typeof node.className === 'string') {
    const match = node.className.match(/pulse-component-(\w+)/);
    if (match) {
      return match[1];
    }
  }

  return null;
}

/**
 * Extract props from a component element.
 * Reads data-prop-* attributes and constructs a props object.
 *
 * @param {Element} element - Component element
 * @returns {Record<string, any>} Props object
 */
function extractComponentProps(element) {
  const props = {};

  if (!element.attributes) {
    return props;
  }

  // Extract data-prop-* attributes
  for (let i = 0; i < element.attributes.length; i++) {
    const attr = element.attributes[i];
    const match = attr.name.match(/^data-prop-(.+)$/);
    if (match) {
      const propName = match[1];
      try {
        // Try to parse as JSON
        props[propName] = JSON.parse(attr.value);
      } catch {
        // Fallback to string value
        props[propName] = attr.value;
      }
    }
  }

  return props;
}

// ============================================================================
// Server-Side Rendering Integration
// ============================================================================

/**
 * Render a Server Component tree to HTML string.
 * Integrates with existing SSR infrastructure.
 *
 * @param {Function} component - Root component
 * @param {Object} props - Component props
 * @param {Object} options - Rendering options
 * @returns {Promise<string>} Rendered HTML string
 *
 * @example
 * const html = await renderServerComponentToHTML(App, { userId: 1 });
 */
export async function renderServerComponentToHTML(component, props = {}, options = {}) {
  const adapter = new MockDOMAdapter();

  // The adapter must stay active across the component's awaits
  return withAdapterAsync(adapter, async () => {
    const node = await renderServerComponent(component, props, options);

    if (node !== null && node !== undefined && node !== false) {
      const body = adapter.getBody();
      if (Array.isArray(node)) {
        for (const child of node) appendRendered(adapter, body, child);
      } else {
        appendRendered(adapter, body, node);
      }
    }

    return serializeChildren(adapter.getBody());
  });
}

/**
 * Append a rendered value (node, string or number) to a parent.
 * @param {MockDOMAdapter} adapter
 * @param {any} parent
 * @param {any} value
 */
function appendRendered(adapter, parent, value) {
  if (value === null || value === undefined || value === false) return;
  if (typeof value === 'string' || typeof value === 'number') {
    adapter.appendChild(parent, adapter.createTextNode(String(value)));
  } else {
    adapter.appendChild(parent, value);
  }
}

// ============================================================================
// Component Registry
// ============================================================================

/**
 * Component registry for server-side rendering.
 * Maps component names to their factory functions.
 */
class ComponentRegistry {
  constructor() {
    this.#components = new Map();
    this.#clientComponents = new Set();
  }

  /** @type {Map<string, Function>} */
  #components;

  /** @type {Set<string>} */
  #clientComponents;

  /**
   * Register a Server Component.
   *
   * @param {string} name - Component name
   * @param {Function} factory - Component factory function
   *
   * @example
   * registry.registerServer('ProductList', ProductListComponent);
   */
  registerServer(name, factory) {
    if (this.#components.has(name)) {
      log.warn(`Component '${name}' already registered, overwriting`);
    }
    this.#components.set(name, factory);
  }

  /**
   * Register a Client Component.
   *
   * @param {string} name - Component name
   * @param {Function} factory - Component factory function
   *
   * @example
   * registry.registerClient('Button', ButtonComponent);
   */
  registerClient(name, factory) {
    this.registerServer(name, factory); // Also register as server for SSR
    this.#clientComponents.add(name);
  }

  /**
   * Get a component by name.
   *
   * @param {string} name - Component name
   * @returns {Function|null} Component factory or null
   */
  get(name) {
    return this.#components.get(name) || null;
  }

  /**
   * Check if a component is a Client Component.
   *
   * @param {string} name - Component name
   * @returns {boolean} True if client component
   */
  isClientComponent(name) {
    return this.#clientComponents.has(name);
  }

  /**
   * Get all Client Component IDs.
   *
   * @returns {Set<string>} Set of client component names
   */
  getClientComponents() {
    return new Set(this.#clientComponents);
  }

  /**
   * Clear the registry.
   */
  clear() {
    this.#components.clear();
    this.#clientComponents.clear();
  }
}

/**
 * Global component registry instance.
 */
export const componentRegistry = new ComponentRegistry();

/**
 * Create a new isolated component registry.
 *
 * @returns {ComponentRegistry} New registry instance
 *
 * @example
 * const registry = createComponentRegistry();
 * registry.registerServer('MyComponent', MyComponentFactory);
 */
export function createComponentRegistry() {
  return new ComponentRegistry();
}

// ============================================================================
// Exports
// ============================================================================

export default {
  renderServerComponent,
  executeAsyncComponent,
  markClientBoundaries,
  renderServerComponentToHTML,
  componentRegistry,
  createComponentRegistry
};
