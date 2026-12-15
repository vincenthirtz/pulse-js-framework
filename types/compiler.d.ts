/**
 * Pulse Framework - Compiler Type Definitions
 *
 * Compiles .pulse files to JavaScript ES modules:
 * source -> tokens (lexer) -> AST (parser) -> code (transformer).
 * @module pulse-js-framework/compiler
 */

import type { Token } from './compiler/lexer.js';
import type { ProgramNode } from './compiler/parser.js';
import type { TransformerOptions } from './compiler/transformer.js';
import type { SourceMapV3 } from './sourcemap.js';
import { tokenize } from './compiler/lexer.js';
import { parse } from './compiler/parser.js';
import { transform } from './compiler/transformer.js';
import { SourceMapGenerator, SourceMapConsumer } from './sourcemap.js';

export * from './compiler/lexer.js';
export * from './compiler/parser.js';
export * from './compiler/transformer.js';
export { SourceMapGenerator, SourceMapConsumer, encodeVLQ } from './sourcemap.js';
export type { Position, Mapping, SourceMapV3, OriginalPosition } from './sourcemap.js';

/** Options of {@link compile} */
export interface CompileOptions extends Omit<TransformerOptions, 'sourceContent'> {
  /**
   * Append the source map to the code as an inline
   * `//# sourceMappingURL=data:...` comment (requires `sourceMap: true`)
   */
  inlineSourceMap?: boolean;
  /**
   * Compile the style block's source (SCSS, LESS, Stylus) to CSS before it is
   * scoped. Return null, or `preprocessor: 'none'`, to keep the block as
   * written. Build tools pass a function built on `preprocessStylesSync`
   * (pulse-js-framework/compiler/preprocessor); the compiler itself does not
   * load preprocessors.
   */
  preprocessStyles?: (
    source: string,
    context: { filename: string | null }
  ) => { css: string; preprocessor: string } | null;
  /** Source file name, passed to preprocessStyles (sourceFileName is used first) */
  filename?: string;
}

/** Compilation error reported by {@link compile} */
export interface CompileErrorInfo {
  /** Error message (parser errors include a suggestion and a docs link) */
  message: string;
  /** 1-based line, when known */
  line: number | undefined;
  /** 1-based column, when known */
  column: number | undefined;
}

/** Successful compilation */
export interface CompileSuccess {
  success: true;
  /** Generated JavaScript module */
  code: string;
  /** Parsed AST */
  ast: ProgramNode;
  /** V3 source map, or null when source maps are disabled */
  sourceMap: SourceMapV3 | null;
  errors: [];
}

/** Failed compilation */
export interface CompileFailure {
  success: false;
  code: null;
  ast: null;
  sourceMap: null;
  /** The error that stopped compilation */
  errors: CompileErrorInfo[];
}

/** Result of {@link compile}; narrow on `success` */
export type CompileResult = CompileSuccess | CompileFailure;

/**
 * Compile .pulse source code to a JavaScript module. Never throws: syntax and
 * transform errors are returned in `errors` with `success: false`.
 *
 * @example
 * const result = compile(source, { sourceMap: true, sourceFileName: 'App.pulse' });
 * if (result.success) writeFile('App.js', result.code);
 */
export declare function compile(source: string, options?: CompileOptions): CompileResult;

/**
 * Parse source to an AST (same as {@link parse})
 * @throws ParserError on syntax errors
 */
export declare function parseOnly(source: string): ProgramNode;

/** Tokenize source (same as {@link tokenize}) */
export declare function tokenizeOnly(source: string): Token[];

declare const compiler: {
  compile: typeof compile;
  parseOnly: typeof parseOnly;
  tokenizeOnly: typeof tokenizeOnly;
  tokenize: typeof tokenize;
  parse: typeof parse;
  transform: typeof transform;
  SourceMapGenerator: typeof SourceMapGenerator;
  SourceMapConsumer: typeof SourceMapConsumer;
};

export default compiler;
