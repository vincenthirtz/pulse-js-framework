/**
 * Type definitions for 'pulse-js-framework/esbuild'
 * @module pulse-js-framework/esbuild
 */

import type { EsbuildPluginOptions } from '../loaders.js';

// Shared option and result types, importable from this entry point too
export * from '../loaders.js';

/**
 * Create the Pulse ESBuild plugin.
 *
 * Registers an `onLoad` handler for `.pulse` files so ESBuild can include
 * them in the bundle.  Collected CSS is written to disk via an `onEnd` hook.
 *
 * @param options - Plugin configuration
 * @returns ESBuild plugin object (`{ name, setup }`)
 *
 * @example
 * // build.js
 * import * as esbuild from 'esbuild';
 * import pulsePlugin from 'pulse-js-framework/esbuild';
 *
 * await esbuild.build({
 *   entryPoints: ['src/main.js'],
 *   bundle: true,
 *   outfile: 'dist/bundle.js',
 *   plugins: [
 *     pulsePlugin({
 *       sourceMap: true,
 *       extractCss: 'dist/bundle.css'
 *     })
 *   ]
 * });
 */
export default function pulsePlugin(options?: EsbuildPluginOptions): object;
