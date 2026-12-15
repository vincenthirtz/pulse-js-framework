/**
 * Pulse Framework - Server Components: reconstruction (client side)
 * @module pulse-js-framework/runtime/server-components
 */

import type { ClientManifest, PSCNode, PSCPayload } from './types.js';

/**
 * A Client Component: called with its deserialized props, returns a DOM node.
 * Props are typed loosely so that components with their own props type fit.
 */
export type ClientComponent = {
  bivarianceHack(props: object): Node | Promise<Node>;
}['bivarianceHack'];

/** Options of reconstructNode */
export interface ReconstructOptions {
  /** Pre-loaded Client Components, by ID */
  clientComponents?: Record<string, ClientComponent>;
  /** Manifest used to lazy-load the other Client Components */
  clientManifest?: ClientManifest;
}

/**
 * Rebuild DOM nodes from a PSC node, using the current DOM adapter. Client
 * boundaries are rendered with their component (loaded from the manifest if
 * needed); on failure, their fallback or a `.pulse-client-error` element.
 * @param pscNode - PSC node
 * @param options - Pre-loaded components and manifest
 * @returns A node, an array of nodes for a fragment, or null
 */
export declare function reconstructNode(
  pscNode: PSCNode | null | undefined,
  options?: ReconstructOptions
): Promise<Node | Node[] | null>;

/**
 * Rebuild the DOM tree of a PSC payload.
 * @returns A node, or an array of nodes when the root is a fragment
 * @throws {RuntimeError} code 'PSC_INVALID_PAYLOAD' when the root is missing
 * @example
 * const payload = await fetch('/products/123?_psc=1').then(r => r.json());
 * const tree = await reconstructPSCTree(payload);
 */
export declare function reconstructPSCTree(payload: PSCPayload): Promise<Node | Node[] | null>;

/**
 * Load a Client Component chunk with dynamic import() (cached by ID). The
 * component is the default export, or the export named after the ID.
 * @throws {RuntimeError} code 'PSC_COMPONENT_LOAD_FAILED'
 */
export declare function loadClientComponent(componentId: string, chunkUrl: string): Promise<ClientComponent>;

/**
 * Preload a Client Component chunk: adds a `<link rel="modulepreload">` in
 * browsers, then loads it.
 */
export declare function preloadClientComponent(componentId: string, chunkUrl: string): Promise<void>;

/**
 * Hydrate the Client Components of a DOM tree. Currently a no-op:
 * reconstruction already renders interactive components.
 */
export declare function hydrateClientComponents(
  root: Node,
  clientComponents: Record<string, ClientComponent>
): void;

/** Clear the cache of loaded Client Components */
export declare function clearComponentCache(): void;

/** Statistics of the Client Component cache */
export interface ComponentCacheStats {
  /** Number of loaded components */
  loaded: number;
  /** Number of components being loaded */
  loading: number;
  /** IDs of the loaded components */
  components: string[];
}

/** Get statistics of the Client Component cache */
export declare function getComponentCacheStats(): ComponentCacheStats;
