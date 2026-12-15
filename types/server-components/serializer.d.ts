/**
 * Pulse Framework - Server Components: serialization (server side)
 * @module pulse-js-framework/runtime/server-components
 */

import type { MockElement, MockNode } from '../dom-adapter.js';
import type { ClientManifest, PSCNode, PSCPayload } from './types.js';

/** Attribute marking a Client Component boundary (its value is the component ID) */
export declare const CLIENT_BOUNDARY_ATTR: 'data-pulse-client-id';

/** Attribute holding the JSON-serialized props of a Client Component */
export declare const CLIENT_PROPS_ATTR: 'data-pulse-client-props';

/** A DOM node, or a MockDOMAdapter node during SSR */
export type PSCSourceNode = Node | MockNode;

/** A DOM element, or a MockDOMAdapter element during SSR */
export type PSCSourceElement = Element | MockElement;

/** Options of serializeNode */
export interface SerializationOptions {
  /** Client Component IDs */
  clientComponents?: Set<string>;
  /** Client manifest */
  clientManifest?: ClientManifest;
  /** Include comment nodes (default: false) */
  includeComments?: boolean;
  /** Maximum tree depth; deeper nodes are dropped (default: 100) */
  maxDepth?: number;
}

/** Options of serializeToPSC */
export interface SerializeToPSCOptions extends SerializationOptions {
  /** Server state included in the payload */
  state?: Record<string, unknown>;
}

/**
 * Serialize a DOM node to a PSC node. Elements marked with
 * CLIENT_BOUNDARY_ATTR become client boundaries, whose props are validated
 * (serializability, secrets, XSS, size) and their children kept as fallback.
 * @param node - DOM or mock node
 * @param options - Serialization options
 * @param depth - Current depth (default: 0)
 * @returns The PSC node, or null for skipped nodes (blank text, comments...)
 * @throws {PSCSerializationError | RuntimeError} When client props are invalid
 */
export declare function serializeNode(
  node: PSCSourceNode | null | undefined,
  options?: SerializationOptions,
  depth?: number
): PSCNode | null;

/**
 * Serialize a DOM tree to a complete PSC payload.
 * @param root - Root DOM or mock node
 * @param options - Serialization options, client manifest and state
 * @throws {RuntimeError} code 'PSC_SERIALIZATION_FAILED' when the root is skipped
 * @example
 * const payload = serializeToPSC(rootElement, {
 *   clientManifest: { Button: { id: 'Button', chunk: '/Button.js', exports: ['default'] } },
 *   state: { user: { id: 1 } }
 * });
 */
export declare function serializeToPSC(root: PSCSourceNode, options?: SerializeToPSCOptions): PSCPayload;

/** Whether a node is an element marked with CLIENT_BOUNDARY_ATTR */
export declare function isClientBoundary(node: unknown): boolean;

/**
 * Mark an element as a Client Component boundary. Props are validated and
 * sanitized, then stored as JSON in CLIENT_PROPS_ATTR.
 * @param element - Element to mark
 * @param componentId - Client Component ID
 * @param props - Component props (must be JSON-serializable)
 * @throws {RuntimeError} When the element or the props are invalid
 */
export declare function markClientBoundary(
  element: PSCSourceElement,
  componentId: string,
  props?: Record<string, unknown>
): void;
