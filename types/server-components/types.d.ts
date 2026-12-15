/**
 * Pulse Framework - Server Components: PSC wire format
 * @module pulse-js-framework/runtime/server-components
 */

/** Node type discriminators of the PSC wire format */
export declare const PSCNodeType: {
  readonly ELEMENT: 'element';
  readonly TEXT: 'text';
  readonly CLIENT: 'client';
  readonly FRAGMENT: 'fragment';
  readonly COMMENT: 'comment';
};

/** A PSCNodeType value */
export type PSCNodeTypeValue = (typeof PSCNodeType)[keyof typeof PSCNodeType];

/** PSC format version */
export declare const PSC_VERSION: '1.0';

/** DOM element */
export interface PSCElement {
  type: 'element';
  /** Lowercase tag name */
  tag: string;
  /** Attributes */
  props: Record<string, unknown>;
  children: PSCNode[];
}

/** Text node */
export interface PSCText {
  type: 'text';
  value: string;
}

/** Placeholder of a Client Component, loaded and rendered on the client */
export interface PSCClientBoundary {
  type: 'client';
  /** Component ID, key of the client manifest */
  id: string;
  /** Serialized (JSON-compatible) props */
  props: Record<string, unknown>;
  /** UI rendered while loading or when loading fails */
  fallback?: PSCNode | null;
}

/** Several nodes without a wrapper */
export interface PSCFragment {
  type: 'fragment';
  children: PSCNode[];
}

/** HTML comment */
export interface PSCComment {
  type: 'comment';
  value: string;
}

/** Any node of a PSC tree */
export type PSCNode = PSCElement | PSCText | PSCClientBoundary | PSCFragment | PSCComment;

/** Location of a Client Component chunk */
export interface ClientManifestEntry {
  /** Component ID */
  id: string;
  /** URL of the JS chunk, e.g. '/assets/Button.a1b2c3.js' */
  chunk: string;
  /** Names exported by the chunk, e.g. ['default'] */
  exports: string[];
}

/** Client Component ID -> chunk */
export type ClientManifest = Record<string, ClientManifestEntry>;

/** Server Component tree sent from server to client */
export interface PSCPayload {
  /** PSC format version */
  version: string;
  root: PSCNode;
  clientManifest: ClientManifest;
  /** Serialized server state */
  state?: Record<string, unknown>;
}

/** Whether a PSC node is an element */
export declare function isPSCElement(node: PSCNode | null | undefined): node is PSCElement;

/** Whether a PSC node is a text node */
export declare function isPSCText(node: PSCNode | null | undefined): node is PSCText;

/** Whether a PSC node is a Client Component boundary */
export declare function isPSCClientBoundary(node: PSCNode | null | undefined): node is PSCClientBoundary;

/** Whether a PSC node is a fragment */
export declare function isPSCFragment(node: PSCNode | null | undefined): node is PSCFragment;

/** Whether a PSC node is a comment */
export declare function isPSCComment(node: PSCNode | null | undefined): node is PSCComment;

/**
 * Validate the structure of a PSC payload (version, root tree, manifest entries).
 * @returns true
 * @throws {RuntimeError} code 'PSC_VALIDATION_ERROR' when the payload is invalid
 */
export declare function validatePSCPayload(payload: unknown): payload is PSCPayload;

/**
 * Validate the structure of a PSC node, recursively (max 100 levels).
 * @param node - Node to validate
 * @param depth - Current depth (default: 0)
 * @returns true
 * @throws {RuntimeError} code 'PSC_VALIDATION_ERROR' when the node is invalid
 */
export declare function validatePSCNode(node: unknown, depth?: number): node is PSCNode;
