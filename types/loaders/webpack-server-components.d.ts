/**
 * Type definitions for 'pulse-js-framework/webpack/server-components'
 * @module pulse-js-framework/webpack/server-components
 */

import type { ClientManifest, ServerComponentsPluginOptions } from '../loaders.js';

// Shared option and result types, importable from this entry point too
export * from '../loaders.js';

/**
 * Webpack plugin class that adds Server Components support alongside the
 * standard Pulse Webpack loader.
 *
 * Detects Client Components, maps them to their output chunks, emits a
 * client manifest asset, and validates import rules (Client must not import
 * Server-only modules).
 *
 * @example
 * const PulseServerComponentsPlugin = require('pulse-js-framework/webpack/server-components').default;
 *
 * module.exports = {
 *   plugins: [new PulseServerComponentsPlugin({ manifestPath: 'dist/.pulse-manifest.json' })]
 * };
 */
declare class PulseServerComponentsPlugin {
  constructor(options?: ServerComponentsPluginOptions);

  /**
   * Webpack `apply` entry point.
   * @param compiler - Webpack `Compiler` instance
   */
  apply(compiler: object): void;
}

export default PulseServerComponentsPlugin;

/**
 * Convenience factory that constructs a `PulseServerComponentsPlugin`
 * instance.  Equivalent to `new PulseServerComponentsPlugin(options)`.
 *
 * @param options - Plugin configuration
 * @returns Plugin instance ready to add to `config.plugins`
 *
 * @example
 * const { addServerComponentsSupport } = require('pulse-js-framework/webpack/server-components');
 *
 * module.exports = {
 *   plugins: [
 *     addServerComponentsSupport({ manifestPath: 'dist/.pulse-manifest.json' })
 *   ]
 * };
 */
export function addServerComponentsSupport(
  options?: ServerComponentsPluginOptions
): PulseServerComponentsPlugin;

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
