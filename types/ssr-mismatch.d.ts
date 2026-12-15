/**
 * Pulse Framework - Hydration Mismatch Detection Type Definitions
 * @module pulse-js-framework/runtime/ssr-mismatch
 */

/**
 * Types of hydration mismatches that can be detected
 */
export declare const MismatchType: {
  readonly TAG: 'tag';
  readonly TEXT: 'text';
  readonly ATTRIBUTE: 'attribute';
  readonly CHILDREN: 'children';
  readonly EXTRA_NODE: 'extra';
  readonly MISSING_NODE: 'missing';
};

/** A MismatchType value */
export type MismatchTypeValue = (typeof MismatchType)[keyof typeof MismatchType];

/**
 * A hydration mismatch between server and client rendering
 */
export interface MismatchReport {
  /** MismatchType value */
  type: MismatchTypeValue;
  /** CSS-like path to the mismatched node, e.g. `div > ul:nth-child(2)` */
  path: string;
  /** What the server rendered */
  expected: string;
  /** What the client rendered */
  actual: string;
  /** Actionable suggestion to fix the mismatch */
  suggestion: string;
}

/**
 * Details given to getSuggestion; the relevant fields depend on the type.
 */
export interface MismatchSuggestionContext {
  /** TAG: server tag name */
  serverTag?: string;
  /** TAG: client tag name */
  clientTag?: string;
  /** TAG / MISSING_NODE: server node */
  serverNode?: Node;
  /** TAG / EXTRA_NODE: client node */
  clientNode?: Node;
  /** TEXT: server text */
  serverText?: string;
  /** TEXT: client text */
  clientText?: string;
  /** CHILDREN: server child count */
  serverCount?: number;
  /** CHILDREN: client child count */
  clientCount?: number;
  /** CHILDREN: tag of the parent element */
  tag?: string;
}

/**
 * Compare a server-rendered DOM node with a client-rendered one, recursively.
 * Comment nodes are ignored.
 * @param serverNode - Node from the server-rendered HTML
 * @param clientNode - Node from the client render
 * @param path - Current DOM path, for reporting (default: '')
 * @returns Mismatch reports (empty when the nodes match)
 * @example
 * const reports = diffNodes(container.firstChild, clientRoot);
 * if (reports.length) logMismatches(reports);
 */
export declare function diffNodes(
  serverNode: Node | null | undefined,
  clientNode: Node | null | undefined,
  path?: string
): MismatchReport[];

/**
 * Generate an actionable suggestion for a mismatch.
 * @param type - MismatchType value (other values get a generic suggestion)
 * @param context - Details of the mismatch
 * @returns Suggestion text
 */
export declare function getSuggestion(
  type: MismatchTypeValue | (string & {}),
  context?: MismatchSuggestionContext
): string;

/**
 * Log mismatch reports with console.warn, numbered and formatted.
 * Does nothing when there is no report.
 * @param reports - Mismatch reports
 */
export declare function logMismatches(reports: MismatchReport[] | null | undefined): void;

declare const _default: {
  MismatchType: typeof MismatchType;
  diffNodes: typeof diffNodes;
  getSuggestion: typeof getSuggestion;
  logMismatches: typeof logMismatches;
};

export default _default;
