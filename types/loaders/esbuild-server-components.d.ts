/**
 * Type definitions for 'pulse-js-framework/esbuild/server-components'
 * @module pulse-js-framework/esbuild/server-components
 */

import type { ClientManifest, ServerComponentsPluginOptions } from '../loaders.js';

// Shared option and result types, importable from this entry point too
export * from '../loaders.js';

/**
 * Create the Pulse Server Components ESBuild plugin.
 *
 * Should be used together with the main Pulse ESBuild plugin.
 * Detects Client Components, validates Client → Server import boundaries,
 * maps components to output chunks via metafile, and generates a client manifest.
 *
 * Note: ESBuild does not support `manualChunks`. Use `splitting: true` in
 * your ESBuild config for code splitting.
 *
 * @param options - Plugin configuration
 * @returns ESBuild plugin object (`{ name, setup }`)
 *
 * @example
 * import * as esbuild from 'esbuild';
 * import pulsePlugin from 'pulse-js-framework/esbuild';
 * import pulseServerComponents from 'pulse-js-framework/esbuild/server-components';
 *
 * await esbuild.build({
 *   entryPoints: ['src/main.js'],
 *   bundle: true,
 *   outdir: 'dist',
 *   format: 'esm',
 *   splitting: true,
 *   metafile: true,
 *   plugins: [
 *     pulsePlugin(),
 *     pulseServerComponents()
 *   ]
 * });
 */
export default function pulseServerComponentsPlugin(
  options?: ServerComponentsPluginOptions
): object;

/**
 * Load the client manifest from disk (for use in the SSR server).
 *
 * @param manifestPath - Path to the JSON manifest file
 * @returns Parsed client manifest (returns an empty manifest on failure)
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
