/**
 * Type definitions for 'pulse-js-framework/vite/server-components'
 * @module pulse-js-framework/vite/server-components
 */

import type { ClientManifest, ViteServerComponentsPluginOptions } from '../loaders.js';

// Shared option and result types, importable from this entry point too
export * from '../loaders.js';

/**
 * Create the Pulse Server Components Vite plugin.
 *
 * Should be used together with the main Pulse Vite plugin.
 * Detects Client Components (marked via `'use client'` directive), splits
 * them into separate chunks, generates a client manifest, and validates
 * that Client Components do not import Server-only modules.
 *
 * @param options - Plugin configuration
 * @returns Vite plugin object
 *
 * @example
 * // vite.config.js
 * import pulsePlugin from 'pulse-js-framework/vite';
 * import pulseServerComponents from 'pulse-js-framework/vite/server-components';
 *
 * export default {
 *   plugins: [
 *     pulsePlugin(),
 *     pulseServerComponents()
 *   ]
 * };
 */
export default function pulseServerComponentsPlugin(
  options?: ViteServerComponentsPluginOptions
): object;

/**
 * Load the client manifest from disk (for use in the SSR server).
 *
 * @param manifestPath - Path to the JSON manifest file
 * @returns Parsed client manifest (returns an empty manifest on failure)
 *
 * @example
 * import { loadClientManifest } from 'pulse-js-framework/vite/server-components';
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
