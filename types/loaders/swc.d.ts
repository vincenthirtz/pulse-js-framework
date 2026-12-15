/**
 * Type definitions for 'pulse-js-framework/swc'
 * @module pulse-js-framework/swc
 */

import type { SwcBatchResult, SwcPluginInstance, SwcPluginOptions, SwcTransformResult } from '../loaders.js';

// Shared option and result types, importable from this entry point too
export * from '../loaders.js';

/**
 * Create a Pulse SWC plugin instance.
 *
 * Returns a plugin object with `buildStart`, `transform`, and `buildEnd`
 * methods that mirror the lifecycle of Rollup / ESBuild plugins so the
 * same plugin can be integrated into any SWC-based pipeline.
 *
 * @param options - Plugin configuration
 * @returns SWC plugin instance
 *
 * @example
 * import pulsePlugin from 'pulse-js-framework/swc';
 *
 * const plugin = pulsePlugin({ extractCss: 'dist/bundle.css' });
 * plugin.buildStart();
 * const result = plugin.transform(source, 'src/App.pulse');
 * plugin.buildEnd();  // Writes accumulated CSS
 */
export default function pulsePlugin(options?: SwcPluginOptions): SwcPluginInstance;

/**
 * Read a `.pulse` file from disk and compile it to JavaScript.
 *
 * This is a convenience wrapper around `transformPulseCode` that handles
 * file I/O for you.
 *
 * @param filePath - Path to the `.pulse` file
 * @param options - Plugin options (same as `pulsePlugin`)
 * @returns Transform result
 *
 * @example
 * import { transformPulseFile } from 'pulse-js-framework/swc';
 *
 * const { code, css, error } = transformPulseFile('src/App.pulse', {
 *   sourceMap: true
 * });
 */
export function transformPulseFile(
  filePath: string,
  options?: SwcPluginOptions
): SwcTransformResult;

/**
 * Compile a `.pulse` source string to JavaScript.
 *
 * @param source - `.pulse` source code
 * @param options - Plugin options plus an optional `filename` for source maps
 * @returns Transform result
 *
 * @example
 * import { transformPulseCode } from 'pulse-js-framework/swc';
 *
 * const { code, css, error } = transformPulseCode(pulseSource, {
 *   filename: 'App.pulse',
 *   sourceMap: true
 * });
 */
export function transformPulseCode(
  source: string,
  options?: SwcPluginOptions & { filename?: string }
): SwcTransformResult;

/**
 * Compile multiple `.pulse` files in a single pass.
 *
 * Internally creates one plugin instance for the whole batch so CSS is
 * accumulated and written to disk once at the end (when `extractCss` is set).
 *
 * @param files - Array of `.pulse` file paths
 * @param options - Plugin options (same as `pulsePlugin`)
 * @returns Array of per-file results
 *
 * @example
 * import { buildPulseFiles } from 'pulse-js-framework/swc';
 *
 * const results = buildPulseFiles(
 *   ['src/App.pulse', 'src/Home.pulse'],
 *   { extractCss: 'dist/bundle.css' }
 * );
 */
export function buildPulseFiles(
  files: string[],
  options?: SwcPluginOptions
): SwcBatchResult[];

/**
 * Async variant of `transformPulseFile` that reads files non-blocking.
 *
 * @param filePath - Path to the `.pulse` file
 * @param options - Plugin options
 * @returns Promise resolving to transform result
 */
export function transformPulseFileAsync(
  filePath: string,
  options?: SwcPluginOptions
): Promise<SwcTransformResult>;

/**
 * Async variant of `buildPulseFiles` that reads files non-blocking.
 *
 * @param files - Array of `.pulse` file paths
 * @param options - Plugin options
 * @returns Promise resolving to array of per-file results
 */
export function buildPulseFilesAsync(
  files: string[],
  options?: SwcPluginOptions
): Promise<SwcBatchResult[]>;
