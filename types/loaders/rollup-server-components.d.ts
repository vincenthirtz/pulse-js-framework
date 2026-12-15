/**
 * Type definitions for 'pulse-js-framework/rollup/server-components'
 * @module pulse-js-framework/rollup/server-components
 */

import type { ClientManifest, ServerComponentsPluginOptions } from '../loaders.js';

// Shared option and result types, importable from this entry point too
export * from '../loaders.js';

/**
 * Create the Pulse Server Components Rollup plugin.
 *
 * Should be used together with the main Pulse Rollup plugin.
 * Detects Client Components, creates separate output chunks for them,
 * generates a client manifest, and validates Client → Server import rules.
 * The `closeBundle` hook is async (uses non-blocking I/O).
 *
 * @param options - Plugin configuration
 * @returns Rollup plugin object
 *
 * @example
 * // rollup.config.js
 * import pulsePlugin from 'pulse-js-framework/rollup';
 * import pulseServerComponents from 'pulse-js-framework/rollup/server-components';
 *
 * export default {
 *   input: 'src/main.js',
 *   output: { dir: 'dist', format: 'es' },
 *   plugins: [
 *     pulsePlugin(),
 *     pulseServerComponents()
 *   ]
 * };
 */
export default function pulseServerComponentsPlugin(
  options?: ServerComponentsPluginOptions
): object;

/**
 * Load the client manifest from disk (for use in the SSR server).
 *
 * @param manifestPath - Path to the JSON manifest file
 * @returns Parsed client manifest (returns an empty manifest on failure)
 *
 * @example
 * import { loadClientManifest } from 'pulse-js-framework/rollup/server-components';
 *
 * const manifest = loadClientManifest('./dist/.pulse-manifest.json');
 */
export function loadClientManifest(manifestPath: string): ClientManifest;

/**
 * Look up the chunk URL for a specific Client Component.
 *
 * @param manifest - Parsed client manifest
 * @param componentId - The component's ID string
 * @returns The chunk URL, or `null` if the component is not in the manifest
 */
export function getComponentChunk(
  manifest: ClientManifest,
  componentId: string
): string | null;

/**
 * Return a `Set` of all Client Component IDs registered in the manifest.
 *
 * @param manifest - Parsed client manifest
 * @returns Set of component ID strings
 */
export function getClientComponentIds(manifest: ClientManifest): Set<string>;
