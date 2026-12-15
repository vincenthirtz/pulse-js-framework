/**
 * Pulse Framework - CSS Preprocessor Type Definitions
 *
 * Optional SASS/SCSS, LESS and Stylus support: each preprocessor is used only
 * when its package (`sass`, `less`, `stylus`) is installed in the project.
 * @module pulse-js-framework/compiler/preprocessor
 */

/** A supported preprocessor */
export type PreprocessorName = 'sass' | 'less' | 'stylus';

/** Result of syntax detection ('none' for plain CSS) */
export type DetectedPreprocessor = PreprocessorName | 'none';

/**
 * Loaded preprocessor package (the `sass`, `less` or `stylus` module),
 * or `false` when it is not installed or failed to load.
 */
export type LoadedPreprocessor = object | false;

/** Options of the compileSass/compileLess/compileStylus functions */
export interface PreprocessorCompileOptions {
  /** Source file name, used in error messages */
  filename?: string;
  /** Directories searched by @use/@import/@require */
  loadPaths?: string[];
  /** Generate a source map */
  sourceMap?: boolean;
  /** Compressed output */
  compressed?: boolean;
}

/** Output of a preprocessor */
export interface PreprocessorCompileResult {
  /** Compiled CSS */
  css: string;
  /** Source map produced by the preprocessor (format depends on the package), or null */
  sourceMap: unknown;
}

/** Options of preprocessStyles / preprocessStylesSync */
export interface PreprocessStylesOptions extends PreprocessorCompileOptions {
  /** Preprocessor to use; 'auto' (default) detects it from the syntax */
  preprocessor?: 'auto' | PreprocessorName;
  /** Documented as "compile even if no syntax is detected"; currently has no effect */
  forceCompile?: boolean;
}

/** Output of preprocessStyles / preprocessStylesSync */
export interface PreprocessStylesResult {
  /** Compiled CSS, or the input unchanged when nothing was compiled */
  css: string;
  /** Preprocessor that compiled the styles ('none' when the input was returned as-is) */
  preprocessor: DetectedPreprocessor;
  /** Source map from the preprocessor, when one compiled the styles */
  sourceMap?: unknown;
}

/**
 * Error thrown when a preprocessor fails to compile
 * (message prefixed with "SASS compilation error:", "LESS ..." or "Stylus ...").
 */
export interface PreprocessorError extends Error {
  /** Line reported by the preprocessor */
  line?: number;
  /** Column reported by the preprocessor */
  column?: number;
  /** Source file name */
  file?: string;
  /** Original error from the preprocessor */
  cause?: unknown;
}

// ----- Detection -----

/** Whether the CSS uses SASS/SCSS-specific syntax ($vars, @mixin, @include...) */
export declare function hasSassSyntax(css: string): boolean;

/** Whether the CSS uses LESS-specific syntax (@vars, .mixin(), guards...) */
export declare function hasLessSyntax(css: string): boolean;

/** Whether the CSS uses Stylus-specific syntax (`var = value`, +mixin...) */
export declare function hasStylusSyntax(css: string): boolean;

/** Detect the preprocessor a style source needs (priority: sass, less, stylus) */
export declare function detectPreprocessor(css: string): DetectedPreprocessor;

// ----- SASS -----

/** Load the `sass` package asynchronously (cached) */
export declare function tryLoadSass(): Promise<LoadedPreprocessor>;
/** Load the `sass` package synchronously (cached) */
export declare function tryLoadSassSync(): LoadedPreprocessor;

/**
 * Compile SCSS to CSS
 * @returns The result, or null when sass is not installed
 * @throws PreprocessorError on compilation errors
 */
export declare function compileSass(
  scss: string,
  options?: PreprocessorCompileOptions
): Promise<PreprocessorCompileResult | null>;

/**
 * Compile SCSS to CSS synchronously
 * @returns The result, or null when sass is not installed
 * @throws PreprocessorError on compilation errors
 */
export declare function compileSassSync(
  scss: string,
  options?: PreprocessorCompileOptions
): PreprocessorCompileResult | null;

/** Whether `sass` can be loaded (sync check) */
export declare function isSassAvailable(): boolean;
/** Whether `sass` can be loaded (async check) */
export declare function isSassAvailableAsync(): Promise<boolean>;
/** Installed sass version (`'1.69.5'`), or null */
export declare function getSassVersion(): string | null;
/** Forget the cached sass module */
export declare function resetSassCache(): void;

// ----- LESS -----

/** Load the `less` package asynchronously (cached) */
export declare function tryLoadLess(): Promise<LoadedPreprocessor>;
/** Load the `less` package synchronously (cached) */
export declare function tryLoadLessSync(): LoadedPreprocessor;

/**
 * Compile LESS to CSS
 * @returns The result, or null when less is not installed
 * @throws PreprocessorError on compilation errors
 */
export declare function compileLess(
  less: string,
  options?: PreprocessorCompileOptions
): Promise<PreprocessorCompileResult | null>;

/**
 * LESS has no synchronous API: always returns null (with a warning when less
 * is installed). Use {@link compileLess}.
 */
export declare function compileLessSync(less: string, options?: PreprocessorCompileOptions): null;

/** Whether `less` can be loaded (sync check) */
export declare function isLessAvailable(): boolean;
/** Whether `less` can be loaded (async check) */
export declare function isLessAvailableAsync(): Promise<boolean>;
/** Installed less version (`'4.2.0'`), or null */
export declare function getLessVersion(): string | null;
/** Forget the cached less module */
export declare function resetLessCache(): void;

// ----- Stylus -----

/** Load the `stylus` package asynchronously (cached) */
export declare function tryLoadStylus(): Promise<LoadedPreprocessor>;
/** Load the `stylus` package synchronously (cached) */
export declare function tryLoadStylusSync(): LoadedPreprocessor;

/**
 * Compile Stylus to CSS
 * @returns The result, or null when stylus is not installed
 * @throws PreprocessorError on compilation errors (the promise rejects)
 */
export declare function compileStylus(
  stylus: string,
  options?: PreprocessorCompileOptions
): Promise<PreprocessorCompileResult | null>;

/**
 * Compile Stylus to CSS synchronously
 * @returns The result, or null when stylus is not installed
 * @throws PreprocessorError on compilation errors
 */
export declare function compileStylusSync(
  stylus: string,
  options?: PreprocessorCompileOptions
): PreprocessorCompileResult | null;

/** Whether `stylus` can be loaded (sync check) */
export declare function isStylusAvailable(): boolean;
/** Whether `stylus` can be loaded (async check) */
export declare function isStylusAvailableAsync(): Promise<boolean>;
/** Installed stylus version, or null */
export declare function getStylusVersion(): string | null;
/** Forget the cached stylus module */
export declare function resetStylusCache(): void;

// ----- Auto-detection -----

/**
 * Detect and compile SASS, LESS or Stylus syntax. Returns the input unchanged
 * (`preprocessor: 'none'`) when no syntax is detected or the package is missing.
 * @throws PreprocessorError on compilation errors
 */
export declare function preprocessStyles(
  css: string,
  options?: PreprocessStylesOptions
): Promise<PreprocessStylesResult>;

/**
 * Synchronous {@link preprocessStyles}. LESS cannot compile synchronously:
 * LESS input is returned unchanged.
 * @throws PreprocessorError on compilation errors
 */
export declare function preprocessStylesSync(
  css: string,
  options?: PreprocessStylesOptions
): PreprocessStylesResult;

/** Forget all cached preprocessor modules (for tests) */
export declare function resetPreprocessorCaches(): void;

declare const preprocessor: {
  hasSassSyntax: typeof hasSassSyntax;
  tryLoadSass: typeof tryLoadSass;
  tryLoadSassSync: typeof tryLoadSassSync;
  compileSass: typeof compileSass;
  compileSassSync: typeof compileSassSync;
  isSassAvailable: typeof isSassAvailable;
  isSassAvailableAsync: typeof isSassAvailableAsync;
  getSassVersion: typeof getSassVersion;
  resetSassCache: typeof resetSassCache;
  hasLessSyntax: typeof hasLessSyntax;
  tryLoadLess: typeof tryLoadLess;
  tryLoadLessSync: typeof tryLoadLessSync;
  compileLess: typeof compileLess;
  compileLessSync: typeof compileLessSync;
  isLessAvailable: typeof isLessAvailable;
  isLessAvailableAsync: typeof isLessAvailableAsync;
  getLessVersion: typeof getLessVersion;
  resetLessCache: typeof resetLessCache;
  hasStylusSyntax: typeof hasStylusSyntax;
  tryLoadStylus: typeof tryLoadStylus;
  tryLoadStylusSync: typeof tryLoadStylusSync;
  compileStylus: typeof compileStylus;
  compileStylusSync: typeof compileStylusSync;
  isStylusAvailable: typeof isStylusAvailable;
  isStylusAvailableAsync: typeof isStylusAvailableAsync;
  getStylusVersion: typeof getStylusVersion;
  resetStylusCache: typeof resetStylusCache;
  detectPreprocessor: typeof detectPreprocessor;
  preprocessStyles: typeof preprocessStyles;
  preprocessStylesSync: typeof preprocessStylesSync;
  resetPreprocessorCaches: typeof resetPreprocessorCaches;
};

export default preprocessor;
