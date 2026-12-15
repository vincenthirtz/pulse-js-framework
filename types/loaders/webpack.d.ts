/**
 * Type definitions for 'pulse-js-framework/webpack'
 * @module pulse-js-framework/webpack
 */

import type { WebpackPitchResult } from '../loaders.js';

// Shared option and result types, importable from this entry point too
export * from '../loaders.js';

/**
 * Pulse Webpack loader function.
 *
 * Add to your `module.rules` array:
 *
 * @example
 * // webpack.config.js
 * module.exports = {
 *   module: {
 *     rules: [
 *       {
 *         test: /\.pulse$/,
 *         use: [
 *           'style-loader',
 *           'css-loader',
 *           'pulse-js-framework/webpack'
 *         ]
 *       }
 *     ]
 *   }
 * };
 *
 * @param source - Raw `.pulse` file contents
 */
export default function pulseLoader(this: object, source: string): void;

/**
 * Pitch phase loader – runs before the normal loader chain.
 * Logs preprocessor availability on the first invocation.
 */
export function pitch(this: object): WebpackPitchResult;

/**
 * `false` – instructs Webpack to pass the source as a `string`, not a
 * `Buffer`.  Required for any loader that processes text.
 */
export const raw: false;
