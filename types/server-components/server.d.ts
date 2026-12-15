/**
 * Pulse Framework - Server Components: server rendering helpers
 * @module pulse-js-framework/runtime/server-components
 */

import type { PSCSourceNode } from './serializer.js';

/** Options of renderServerComponent */
export interface RenderServerComponentOptions {
  /**
   * Client Component IDs: elements with a matching `data-component-id`
   * attribute or `pulse-component-<ID>` class are marked as client boundaries
   */
  clientComponents?: Set<string>;
  /** Timeout for async components in ms (default: 5000) */
  timeout?: number;
}

/**
 * A component factory of a registry. Props are typed loosely so that
 * components with their own props type fit.
 */
export type ServerComponentFactory = {
  bivarianceHack(props: object): unknown;
}['bivarianceHack'];

/**
 * Render a Server Component, sync or async, with a timeout, then mark its
 * Client Component boundaries.
 * @param component - Component function
 * @param props - Component props (default: {})
 * @param options - Rendering options
 * @returns The rendered node
 * @throws {RuntimeError} code 'PSC_SERVER_RENDER_TIMEOUT' or 'PSC_SERVER_RENDER_FAILED'
 * @example
 * async function ProductPage({ id }: { id: number }) {
 *   const product = await db.products.find(id);
 *   return el('.product', product.name);
 * }
 * const node = await renderServerComponent(ProductPage, { id: 123 });
 */
export declare function renderServerComponent<P, R>(
  component: (props: P) => R | Promise<R>,
  props?: P,
  options?: RenderServerComponentOptions
): Promise<R>;

/**
 * Execute a sync or async component with a timeout.
 * @param component - Component function
 * @param props - Component props
 * @param timeout - Timeout in ms (default: 5000)
 * @throws {RuntimeError} code 'PSC_ASYNC_COMPONENT_TIMEOUT', 'PSC_ASYNC_COMPONENT_FAILED'
 *   or 'PSC_INVALID_COMPONENT'
 */
export declare function executeAsyncComponent<P, R>(
  component: (props: P) => R | Promise<R>,
  props: P,
  timeout?: number
): Promise<R>;

/**
 * Walk a DOM tree and mark as client boundaries the elements identified as
 * one of the given Client Components (`data-component-id` attribute or
 * `pulse-component-<ID>` class); their `data-prop-*` attributes become props.
 */
export declare function markClientBoundaries(
  node: PSCSourceNode | null | undefined,
  clientComponents: Set<string>
): void;

/**
 * Render a Server Component to an HTML string, with a MockDOMAdapter.
 * @param component - Root component
 * @param props - Component props (default: {})
 * @param options - Rendering options
 * @returns Rendered HTML
 */
export declare function renderServerComponentToHTML<P>(
  component: (props: P) => unknown,
  props?: P,
  options?: RenderServerComponentOptions
): Promise<string>;

/** Registry of Server and Client Components, by name */
export interface ComponentRegistry {
  /** Register a Server Component (overwrites with a warning) */
  registerServer(name: string, factory: ServerComponentFactory): void;
  /** Register a Client Component (also registered as a Server Component for SSR) */
  registerClient(name: string, factory: ServerComponentFactory): void;
  /** Get a component factory, or null */
  get(name: string): ServerComponentFactory | null;
  /** Whether a component was registered as a Client Component */
  isClientComponent(name: string): boolean;
  /** Names of the Client Components (a copy) */
  getClientComponents(): Set<string>;
  /** Remove every component */
  clear(): void;
}

/** Global component registry */
export declare const componentRegistry: ComponentRegistry;

/** Create an isolated component registry */
export declare function createComponentRegistry(): ComponentRegistry;
