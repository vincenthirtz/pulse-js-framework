/**
 * Type definitions for 'pulse-js-framework/vite'
 * @module pulse-js-framework/vite
 */

import type { VitePluginOptions, VitePluginUtils } from '../loaders.js';

// Shared option and result types, importable from this entry point too
export * from '../loaders.js';

/**
 * Create the Pulse Vite plugin.
 *
 * Transforms `.pulse` files to JavaScript and routes their `style` blocks
 * through Vite's CSS pipeline via a virtual CSS module.
 * SASS/SCSS is compiled automatically when `sass` is installed.
 *
 * @param options - Plugin configuration
 * @returns Vite plugin object
 *
 * @example
 * // vite.config.js
 * import { defineConfig } from 'vite';
 * import pulsePlugin from 'pulse-js-framework/vite';
 *
 * export default defineConfig({
 *   plugins: [
 *     pulsePlugin({ sourceMap: true })
 *   ]
 * });
 */
export default function pulsePlugin(options?: VitePluginOptions): object;

/**
 * HMR runtime snippet (string of JavaScript).
 *
 * Injected into `.pulse` module output in development to enable hot
 * module replacement via `import.meta.hot`.
 *
 * @example
 * import { hmrRuntime } from 'pulse-js-framework/vite';
 * // hmrRuntime is a JS string; concatenate it into your build output if needed
 */
export const hmrRuntime: string;

/**
 * Utility helpers for working with `.pulse` paths in custom Vite integrations.
 */
export const utils: VitePluginUtils;
