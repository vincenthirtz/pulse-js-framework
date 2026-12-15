/**
 * Pulse Framework - Build Tool Loader / Plugin Type Definitions
 * @module pulse-js-framework/loaders
 */

// ============================================================================
// Shared Option Types
// ============================================================================

/**
 * Options for SASS/SCSS compilation within style blocks.
 * Requires `sass` to be installed as a dev dependency.
 */
export interface SassOptions {
  /** Additional directories to search when resolving @use / @import (default: []) */
  loadPaths?: string[];

  /** Produce compressed (minified) CSS output (default: false) */
  compressed?: boolean;

  /** Log a message each time SASS compiles a file (default: false) */
  verbose?: boolean;
}

/**
 * Options for LESS compilation within style blocks.
 * Requires `less` to be installed as a dev dependency.
 */
export interface LessOptions {
  /** Additional directories to search when resolving @import (default: []) */
  paths?: string[];

  /** Produce compressed (minified) CSS output (default: false) */
  compress?: boolean;

  /** Log a message each time LESS compiles a file (default: false) */
  verbose?: boolean;
}

/**
 * Options for Stylus compilation within style blocks.
 * Requires `stylus` to be installed as a dev dependency.
 */
export interface StylusOptions {
  /** Additional directories to search when resolving @import (default: []) */
  paths?: string[];

  /** Produce compressed (minified) CSS output (default: false) */
  compress?: boolean;

  /** Log a message each time Stylus compiles a file (default: false) */
  verbose?: boolean;
}

/**
 * CSS preprocessor options shared by most loader plugins.
 */
export interface PreprocessorOptions {
  /** Options forwarded to the SASS/SCSS compiler (optional, requires `sass`) */
  sass?: SassOptions;

  /** Options forwarded to the LESS compiler (optional, requires `less`) */
  less?: LessOptions;

  /** Options forwarded to the Stylus compiler (optional, requires `stylus`) */
  stylus?: StylusOptions;
}

/**
 * Shared options accepted by every Pulse build-tool plugin.
 */
export interface BasePulsePluginOptions extends PreprocessorOptions {
  /**
   * Whether to emit a V3 source map alongside the compiled JavaScript.
   * @default true
   */
  sourceMap?: boolean;

  /**
   * Suppress all informational log output (errors and warnings are still shown).
   * Useful for CI environments and test runs.
   * @default false
   */
  quiet?: boolean;
}

// ============================================================================
// Vite – 'pulse-js-framework/vite'
// ============================================================================

/**
 * Options for the Pulse Vite plugin.
 */
export interface VitePluginOptions extends BasePulsePluginOptions {
  /**
   * Pattern of module IDs to exclude from transformation.
   * @default /node_modules/
   */
  exclude?: RegExp;
}

/**
 * Additional utility helpers exported alongside the Vite plugin.
 */
export interface VitePluginUtils {
  /**
   * Return true when `id` is a `.pulse` file path.
   * @param id - Module ID / file path to test
   */
  isPulseFile(id: string): boolean;

  /**
   * Derive the output `.js` filename from a `.pulse` file path.
   * @param id - `.pulse` file path
   */
  getOutputFilename(id: string): string;

  /**
   * Return the virtual CSS module ID that Vite uses for the styles extracted
   * from a given `.pulse` file.
   * @param id - `.pulse` file path
   */
  getVirtualCssId(id: string): string;
}

// Declarations of 'pulse-js-framework/vite': see ./loaders/vite.d.ts

// ============================================================================
// Webpack – 'pulse-js-framework/webpack'
// ============================================================================

/**
 * Options recognised by the Pulse Webpack loader (passed via `options:` in
 * the rule or `getOptions()`).
 */
export interface WebpackLoaderOptions extends BasePulsePluginOptions {
  /**
   * When `true` (default), emit the extracted CSS as a sidecar `.pulse.css`
   * file for downstream loaders (e.g. `css-loader` + `style-loader`).
   * When `false`, CSS injection is kept inline in the JS output.
   * @default true
   */
  extractCss?: boolean;

  /**
   * Enable Webpack Hot Module Replacement support.
   * @default true
   */
  hmr?: boolean;

  /**
   * Print preprocessor version info at startup.
   * @default true
   */
  verbose?: boolean;
}

/**
 * Result object returned to Webpack after the pitch phase.
 * The pitch loader has no meaningful return value but is typed for
 * compatibility with Webpack's loader interface.
 */
export type WebpackPitchResult = string | Uint8Array | undefined; // Buffer is a Uint8Array

// Declarations of 'pulse-js-framework/webpack': see ./loaders/webpack.d.ts

// ============================================================================
// Rollup – 'pulse-js-framework/rollup'
// ============================================================================

/**
 * Options for the Pulse Rollup plugin.
 */
export interface RollupPluginOptions extends BasePulsePluginOptions {
  /**
   * Glob / RegExp / string[] pattern of files to include.
   * @default /\.pulse$/
   */
  include?: RegExp | string | string[];

  /**
   * Glob / RegExp / string[] pattern of files to exclude.
   * @default /node_modules/
   */
  exclude?: RegExp | string | string[];

  /**
   * File path for the emitted CSS bundle, relative to Rollup's `output.dir`.
   * When `null`, style injection remains inline in the compiled JS.
   * @default null
   */
  extractCss?: string | null;
}

// Declarations of 'pulse-js-framework/rollup': see ./loaders/rollup.d.ts

// ============================================================================
// ESBuild – 'pulse-js-framework/esbuild'
// ============================================================================

/**
 * Options for the Pulse ESBuild plugin.
 */
export interface EsbuildPluginOptions extends BasePulsePluginOptions {
  /**
   * File path for the emitted CSS bundle.
   * When `null`, style injection remains inline in the compiled JS.
   * @default null
   */
  extractCss?: string | null;
}

// Declarations of 'pulse-js-framework/esbuild': see ./loaders/esbuild.d.ts

// ============================================================================
// Parcel – 'pulse-js-framework/parcel'
// ============================================================================

/**
 * Logger object supplied by Parcel to transformer functions.
 */
export interface ParcelLogger {
  info(opts: { message: string }): void;
  warn(opts: { message: string; filePath?: string }): void;
  verbose(opts: { message: string }): void;
}

/**
 * Asset object supplied by Parcel to transformer functions.
 * Only the properties used by the Pulse transformer are typed here.
 */
export interface ParcelAsset {
  /** Absolute path to the source file */
  filePath: string;

  /** The current asset MIME type (e.g. `'js'`, `'css'`) */
  type: string;

  /** Read the asset's source code */
  getCode(): Promise<string>;

  /** Write compiled code back into the asset */
  setCode(code: string): void;

  /** Attach a source map to the asset */
  setMap(map: object): void;

  /**
   * Load a config file for this asset (searches for `.pulserc`, `.pulserc.json`,
   * or the `pulse` key in `package.json`).
   */
  getConfig(
    filenames: string[],
    opts?: { packageKey?: string }
  ): Promise<ParcelTransformerConfig | null>;

  /** Add a URL dependency (e.g. the sidecar CSS asset) */
  addDependency(opts: { specifier: string; specifierType: string }): void;

  /** Emit a child asset (e.g. extracted CSS) */
  addAsset(opts: { type: string; content: string; uniqueKey: string }): Promise<void>;
}

/**
 * Configuration object read from `.pulserc` / `.pulserc.json` / `package.json#pulse`.
 */
export interface ParcelTransformerConfig extends BasePulsePluginOptions {
  /**
   * Whether to route extracted CSS through Parcel's CSS pipeline.
   * @default true
   */
  extractCss?: boolean;

  /**
   * Print preprocessor version info at startup.
   * @default false
   */
  verbose?: boolean;
}

/**
 * The context object passed to `transformPulse`.
 */
export interface ParcelTransformContext {
  /** The Parcel asset being processed */
  asset: ParcelAsset;

  /** Parcel's structured logger */
  logger: ParcelLogger;
}

// Declarations of 'pulse-js-framework/parcel': see ./loaders/parcel.d.ts

// ============================================================================
// SWC – 'pulse-js-framework/swc'
// ============================================================================

/**
 * Options for the Pulse SWC plugin and standalone transform functions.
 */
export interface SwcPluginOptions extends BasePulsePluginOptions {
  /**
   * File path for the emitted CSS bundle.
   * When `null`, style injection remains inline in the compiled JS.
   * @default null
   */
  extractCss?: string | null;
}

/**
 * Result returned by the SWC plugin's `transform` method and the standalone
 * `transformPulseFile` / `transformPulseCode` functions.
 */
export interface SwcTransformResult {
  /**
   * Compiled JavaScript source, or `null` if compilation failed.
   */
  code: string | null;

  /**
   * V3 source map object, or `null` if source maps are disabled or unavailable.
   */
  map: object | null;

  /**
   * Extracted (and optionally preprocessed) CSS, or `null` when no `style`
   * block was present in the source.
   */
  css: string | null;

  /**
   * Error message string if compilation failed, otherwise `null`.
   */
  error: string | null;
}

/**
 * Result item returned by `buildPulseFiles` for each processed file.
 */
export interface SwcBatchResult extends SwcTransformResult {
  /** The original file path that was processed */
  file: string;
}

/**
 * The plugin instance returned by `pulsePlugin` (default export from swc).
 */
export interface SwcPluginInstance {
  /** Plugin name */
  name: 'pulse';

  /**
   * Prepare the plugin for a new build: reset the accumulated CSS buffer and
   * (on first call) log preprocessor availability.
   */
  buildStart(): void;

  /**
   * Compile a single `.pulse` source string.
   *
   * @param source - `.pulse` source code
   * @param filePath - File path used in error messages and preprocessor resolution
   * @returns Transform result
   */
  transform(source: string, filePath: string): SwcTransformResult;

  /**
   * Flush any accumulated CSS to disk.
   * Call after all `transform` calls are complete.
   */
  buildEnd(): void;
}

// Declarations of 'pulse-js-framework/swc': see ./loaders/swc.d.ts

// ============================================================================
// Server Components shared types
// ============================================================================

/**
 * A single entry in the client manifest produced by a Server Components plugin.
 */
export interface ClientComponentManifestEntry {
  /** URL / path to the chunk file that contains this component */
  chunk: string | null;

  /** Source file that defines this component */
  file?: string;
}

/**
 * The client manifest JSON written to disk by Server Components plugins.
 */
export interface ClientManifest {
  /** Manifest format version */
  version: string;

  /**
   * Map of component IDs to their manifest entries.
   * Keys are component IDs derived from export names / `__componentId`.
   */
  components: Record<string, ClientComponentManifestEntry>;
}

/**
 * Options accepted by all three Server Components plugins (Vite / Webpack /
 * Rollup).
 */
export interface ServerComponentsPluginOptions {
  /**
   * File-system path where the JSON client manifest is written.
   * @default 'dist/.pulse-manifest.json'
   */
  manifestPath?: string;

  /**
   * Public base URL prepended to chunk URLs inside the manifest.
   * @default ''
   */
  base?: string;

  /**
   * Filename used when emitting the manifest as a bundle asset.
   * @default '.pulse-manifest.json'
   */
  manifestFilename?: string;

  /**
   * Suppress all informational log output (errors and warnings are still shown).
   * @default false
   */
  quiet?: boolean;
}

// ============================================================================
// Vite Server Components – 'pulse-js-framework/vite/server-components'
// ============================================================================

/**
 * Options for the Vite Server Components plugin (extends the shared options).
 */
export interface ViteServerComponentsPluginOptions extends ServerComponentsPluginOptions {
  /**
   * Whether to inject the client manifest into SSR HTML builds.
   * @default true
   */
  injectManifest?: boolean;
}

// Declarations of 'pulse-js-framework/vite/server-components': see ./loaders/vite-server-components.d.ts

// ============================================================================
// Webpack Server Components – 'pulse-js-framework/webpack/server-components'
// ============================================================================

// Declarations of 'pulse-js-framework/webpack/server-components': see ./loaders/webpack-server-components.d.ts

// ============================================================================
// Rollup Server Components – 'pulse-js-framework/rollup/server-components'
// ============================================================================

// Declarations of 'pulse-js-framework/rollup/server-components': see ./loaders/rollup-server-components.d.ts

// ============================================================================
// ESBuild Server Components – 'pulse-js-framework/esbuild/server-components'
// ============================================================================

// Declarations of 'pulse-js-framework/esbuild/server-components': see ./loaders/esbuild-server-components.d.ts

// ============================================================================
// Shared Constants – 'pulse-js-framework/loader/shared'
// ============================================================================

// Declarations of 'pulse-js-framework/loader/shared': see ./loaders/shared.d.ts
