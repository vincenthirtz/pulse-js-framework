/**
 * Type definitions for 'pulse-js-framework/rollup'
 * @module pulse-js-framework/rollup
 */

import type { RollupPluginOptions } from '../loaders.js';

// Shared option and result types, importable from this entry point too
export * from '../loaders.js';

/**
 * Create the Pulse Rollup plugin.
 *
 * Transforms `.pulse` files to JavaScript.  Styles can be accumulated and
 * emitted as a single CSS asset via the `extractCss` option.
 *
 * @param options - Plugin configuration
 * @returns Rollup plugin object
 *
 * @example
 * // rollup.config.js
 * import pulsePlugin from 'pulse-js-framework/rollup';
 *
 * export default {
 *   input: 'src/main.js',
 *   output: { file: 'dist/bundle.js', format: 'es' },
 *   plugins: [
 *     pulsePlugin({
 *       sourceMap: true,
 *       extractCss: 'dist/bundle.css',
 *       sass: { loadPaths: ['src/styles'] }
 *     })
 *   ]
 * };
 */
export default function pulsePlugin(options?: RollupPluginOptions): object;
