/**
 * Pulse Compiler - Main entry point
 */

export * from './lexer.js';
export * from './parser.js';
export * from './transformer.js';
export * from './sourcemap.js';

import { tokenize } from './lexer.js';
import { parse, Parser } from './parser.js';
import { transform, Transformer } from './transformer.js';
import { minifyJS } from './minify.js';

/**
 * Compile Pulse source code to JavaScript
 *
 * @param {string} source - Pulse source code
 * @param {Object} options - Compiler options
 * @param {string} options.runtime - Runtime import path
 * @param {boolean} options.minify - Minify output (no source map: positions would not match)
 * @param {boolean} options.scopeStyles - Scope CSS with unique prefixes
 * @param {boolean} options.sourceMap - Generate source map (default false)
 * @param {string} options.sourceFileName - Original file name (for source maps)
 * @param {boolean} options.inlineSourceMap - Include source map as inline comment
 * @param {function(string, {filename: string|null}): ({css: string, preprocessor: string}|null)} [options.preprocessStyles]
 *   Compiles the style block's source (SCSS, LESS, Stylus) to CSS before it is
 *   scoped. The compiler itself has no Node.js dependency: build tools pass
 *   preprocessStylesSync from compiler/preprocessor.js (see loader/shared.js).
 *   Return null or preprocessor 'none' to keep the block as written.
 * @returns {Object} Compilation result
 */
export function compile(source, options = {}) {
  try {
    // Parse source to AST
    const ast = parse(source);

    // Preprocessor syntax is compiled to CSS before scoping
    if (ast.style && typeof options.preprocessStyles === 'function') {
      const processed = options.preprocessStyles(ast.style.raw, {
        filename: options.sourceFileName || options.filename || null
      });
      if (processed && processed.preprocessor && processed.preprocessor !== 'none') {
        ast.style = parseStyleSource(processed.css, processed.preprocessor);
      }
    }

    // Source maps describe the unminified output
    const sourceMap = Boolean(options.sourceMap) && !options.minify;

    // Prepare transformer options
    const transformerOptions = {
      ...options,
      sourceMap,
      sourceContent: sourceMap ? source : null
    };

    // Transform AST to JavaScript
    const transformer = new Transformer(ast, transformerOptions);
    const result = transformer.transformWithSourceMap();

    // Add inline source map if requested
    let code = options.minify ? minifyJS(result.code) : result.code;
    if (sourceMap && options.inlineSourceMap && result.sourceMapComment) {
      code = code + '\n' + result.sourceMapComment;
    }

    return {
      success: true,
      code,
      ast,
      sourceMap: result.sourceMap,
      errors: []
    };
  } catch (error) {
    return {
      success: false,
      code: null,
      ast: null,
      sourceMap: null,
      errors: [{
        message: error.message,
        line: error.line,
        column: error.column
      }]
    };
  }
}

/**
 * Parse plain CSS into a style block node
 * @param {string} css - CSS
 * @param {string} preprocessor - Preprocessor that produced it
 * @returns {ASTNode} StyleBlock node
 */
function parseStyleSource(css, preprocessor) {
  const source = `style {\n${css}\n}`;
  const block = new Parser(tokenize(source), source).parseStyleBlock();
  block.preprocessor = preprocessor;
  return block;
}

/**
 * Parse source to AST only
 */
export function parseOnly(source) {
  return parse(source);
}

/**
 * Tokenize source only
 */
export function tokenizeOnly(source) {
  return tokenize(source);
}

import { SourceMapGenerator, SourceMapConsumer } from './sourcemap.js';

export default {
  compile,
  parseOnly,
  tokenizeOnly,
  tokenize,
  parse,
  transform,
  SourceMapGenerator,
  SourceMapConsumer
};
