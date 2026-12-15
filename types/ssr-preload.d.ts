/**
 * Pulse Framework - SSR Preload Hints Type Definitions
 * @module pulse-js-framework/runtime/ssr-preload
 */

/**
 * Build manifest entry for a route
 */
export interface RouteManifestEntry {
  /** Entry JS file path */
  entry: string;
  /** CSS file paths */
  css?: string[];
  /** Whether the route is lazy-loaded (only lazy routes are prefetched) */
  lazy?: boolean;
  /** Direct import dependencies (chunk names or paths) */
  imports?: string[];
}

/**
 * Build manifest describing route assets
 */
export interface BuildManifest {
  /** Route entries, by route path */
  routes: Record<string, RouteManifestEntry>;
  /** Shared chunks: name -> path (all are modulepreloaded) */
  chunks?: Record<string, string>;
  /** Base URL prepended to every asset path */
  base?: string;
}

/**
 * A resource hint, rendered as a `<link>` tag
 */
export interface PreloadHint {
  /** Resource URL */
  href: string;
  /** Link relation */
  rel: 'preload' | 'modulepreload' | 'prefetch' | (string & {});
  /** Resource type (script, style, font, image) */
  as?: string;
  /** MIME type */
  type?: string;
  /** Whether the crossorigin attribute is needed */
  crossorigin?: boolean;
}

/**
 * Options for preload hint generation
 */
export interface PreloadOptions {
  /** Prefetch likely next routes (default: true) */
  prefetchAdjacent?: boolean;
  /**
   * Routes to prefetch. Default: up to 5 routes at the same depth or one
   * level deeper than the current route.
   */
  adjacentRoutes?: string[];
}

/**
 * Parse a build manifest.
 * @param manifest - Manifest object (returned as is), or its JSON string
 * @returns The build manifest
 */
export declare function parseBuildManifest(manifest: BuildManifest | string): BuildManifest;

/**
 * Generate the resource hints of a route: modulepreload for its entry and
 * imports, preload for its CSS, modulepreload for the shared chunks and
 * prefetch for adjacent lazy routes.
 * @param manifest - Build manifest
 * @param currentRoute - Current route path
 * @param options - Generation options
 * @returns Preload hints
 */
export declare function getRoutePreloads(
  manifest: BuildManifest,
  currentRoute: string,
  options?: PreloadOptions
): PreloadHint[];

/**
 * Generate the HTML link tags preloading a route's resources.
 * @param manifest - Build manifest, or its JSON string
 * @param currentRoute - Current route path
 * @param options - Generation options
 * @returns HTML link tags, one per line
 * @example
 * const hints = generatePreloadHints(manifest, '/dashboard');
 * // '<link rel="modulepreload" href="/assets/dashboard.js">\n...'
 */
export declare function generatePreloadHints(
  manifest: BuildManifest | string,
  currentRoute: string,
  options?: PreloadOptions
): string;

/**
 * Convert preload hints to HTML link tags (attribute values are escaped).
 * @param hints - Preload hints
 * @returns HTML link tags, one per line ('' when there is none)
 */
export declare function hintsToHTML(hints: PreloadHint[] | null | undefined): string;

/**
 * Create a function returning the preload link tags of each route.
 * The manifest is parsed once.
 * @param manifest - Build manifest, or its JSON string
 * @param options - Generation options
 * @returns Function (route) => HTML link tags
 * @example
 * const getPreloads = createPreloadMiddleware(manifest);
 * const hints = getPreloads('/dashboard'); // inject into <head>
 */
export declare function createPreloadMiddleware(
  manifest: BuildManifest | string,
  options?: PreloadOptions
): (route: string) => string;

declare const _default: {
  parseBuildManifest: typeof parseBuildManifest;
  getRoutePreloads: typeof getRoutePreloads;
  generatePreloadHints: typeof generatePreloadHints;
  hintsToHTML: typeof hintsToHTML;
  createPreloadMiddleware: typeof createPreloadMiddleware;
};

export default _default;
