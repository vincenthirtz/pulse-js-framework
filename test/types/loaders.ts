/**
 * Type tests: every build tool entry point resolves to its own declarations
 * and exposes its default export.
 * Compile-time only (npm run typecheck); never executed.
 */
import vitePlugin from 'pulse-js-framework/vite';
import viteServerComponents from 'pulse-js-framework/vite/server-components';
import pulseLoader, { pitch, raw } from 'pulse-js-framework/webpack';
import WebpackServerComponents from 'pulse-js-framework/webpack/server-components';
import rollupPlugin from 'pulse-js-framework/rollup';
import rollupServerComponents from 'pulse-js-framework/rollup/server-components';
import esbuildPlugin from 'pulse-js-framework/esbuild';
import esbuildServerComponents from 'pulse-js-framework/esbuild/server-components';
import parcelTransformer from 'pulse-js-framework/parcel';
import swcPlugin from 'pulse-js-framework/swc';
import type { WebpackPitchResult } from 'pulse-js-framework/webpack';

const plugins: object[] = [vitePlugin({}), rollupPlugin(), esbuildPlugin()];
const swc = swcPlugin();
const notRaw: false = raw;
const pitchResult: WebpackPitchResult = new Uint8Array([1]);
const loaders = [
  viteServerComponents, pulseLoader, pitch, WebpackServerComponents,
  rollupServerComponents, esbuildServerComponents, parcelTransformer
];

// Shared option types stay importable from each entry point
import type { VitePluginOptions } from 'pulse-js-framework/vite';
import type { SwcPluginOptions } from 'pulse-js-framework/swc';
const viteOptions: VitePluginOptions = {};
const swcOptions: SwcPluginOptions = {};
