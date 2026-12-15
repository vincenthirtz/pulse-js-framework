/**
 * Pulse Framework - Islands (partial hydration) Type Definitions
 * @module pulse-js-framework/runtime/islands
 */

/** When an island loads its JavaScript */
export type IslandStrategy = 'load' | 'idle' | 'visible' | 'media' | 'none';

/** The hydration strategies, in order */
export declare const ISLAND_STRATEGIES: readonly IslandStrategy[];

/** Compiled .pulse component */
export interface IslandComponent {
  render(options?: { props?: Record<string, unknown> }): unknown;
}

/** Render function called with the island's props */
export type IslandRenderFunction = (options: { props: Record<string, unknown> }) => unknown;

/** Lazy loader: `() => import('./Counter.js')` */
export type IslandLoader = () => Promise<unknown> | unknown;

/** Entry of hydrateIslands({ components }) */
export type IslandEntry = IslandComponent | IslandRenderFunction | IslandLoader;

export interface IslandOptions {
  /** Hydration strategy (default 'load') */
  hydrate?: IslandStrategy;
  /** Media query, required by the 'media' strategy */
  media?: string;
}

/**
 * Render a component as an island: a `<pulse-island>` wrapper with the
 * strategy and, during SSR, the JSON-serialized props.
 */
export declare function island(
  name: string,
  component: IslandComponent | IslandRenderFunction,
  props?: Record<string, unknown>,
  options?: IslandOptions
): Element;

export interface HydrateIslandsOptions {
  /** Island name -> component, render function or lazy loader */
  components: Record<string, IslandEntry>;
  /** Where to look for islands (default document) */
  root?: ParentNode | null;
  /** IntersectionObserver margin of the 'visible' strategy (default '200px') */
  rootMargin?: string;
  /** Called after each island hydrates */
  onHydrate?: (element: Element, name: string) => void;
  /** Called when an island fails to hydrate */
  onError?: (error: Error, element: Element) => void;
}

export interface IslandsHandle {
  /** Islands found and not hydrated yet */
  islands: Element[];
  /** Resolves when the 'load' and 'idle' islands are done */
  hydrated: Promise<void>;
  /** Hydrate an island now, whatever its strategy */
  hydrate(element: Element): Promise<void>;
  /** Stop observing and cancel pending hydrations */
  dispose(): void;
}

/** Hydrate the islands of a server-rendered page */
export declare function hydrateIslands(options: HydrateIslandsOptions): IslandsHandle;

declare const _default: {
  island: typeof island;
  hydrateIslands: typeof hydrateIslands;
  ISLAND_STRATEGIES: typeof ISLAND_STRATEGIES;
};
export default _default;
