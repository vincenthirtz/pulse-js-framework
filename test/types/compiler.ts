/**
 * Usage checks for pulse-js-framework/compiler and its sub-entry points.
 */

import compiler, {
  compile,
  parseOnly,
  tokenizeOnly,
  SourceMapConsumer,
  NodeType as NodeTypeFromCompiler
} from 'pulse-js-framework/compiler';
import type { CompileOptions, CompileResult, CompileErrorInfo, SourceMapV3 } from 'pulse-js-framework/compiler';
import { Lexer, Token, TokenType, tokenize } from 'pulse-js-framework/compiler/lexer';
import type { TokenTypeName } from 'pulse-js-framework/compiler/lexer';
import parserModule, { ASTNode, NodeType, Parser, parse } from 'pulse-js-framework/compiler/parser';
import type { ProgramNode, NodeTypeName } from 'pulse-js-framework/compiler/parser';
import { Transformer, transform } from 'pulse-js-framework/compiler/transformer';
import type { TransformerOptions } from 'pulse-js-framework/compiler/transformer';
import {
  detectPreprocessor,
  preprocessStyles,
  preprocessStylesSync,
  compileSass,
  compileSassSync,
  compileLessSync,
  isSassAvailable,
  isLessAvailableAsync,
  getStylusVersion,
  resetPreprocessorCaches
} from 'pulse-js-framework/compiler/preprocessor';
import type { DetectedPreprocessor, PreprocessorError } from 'pulse-js-framework/compiler/preprocessor';

const source = `@page Counter\nstate { count: 0 }\nview { button @click(count++) "Count: {count}" }`;

// compile(): discriminated result
const options: CompileOptions = {
  runtime: 'pulse-js-framework/runtime',
  sourceMap: true,
  sourceFileName: 'Counter.pulse',
  inlineSourceMap: true,
  scopeStyles: false,
  staticTemplates: false
};
const result: CompileResult = compile(source, options);
if (result.success) {
  const code: string = result.code;
  const program: ProgramNode = result.ast;
  const map: SourceMapV3 | null = result.sourceMap;
  void code;
  void program.page?.name;
  if (map) {
    const consumer = new SourceMapConsumer(map);
    void consumer.originalPositionFor({ line: 1, column: 0 })?.line;
  }
} else {
  const nullCode: null = result.code;
  const first: CompileErrorInfo | undefined = result.errors[0];
  void nullCode;
  void `${first?.message} at ${first?.line ?? '?'}:${first?.column ?? '?'}`;
}
void compiler.compile(source).success;

// Lexer
const tokens: Token[] = tokenize(source);
const ident: 'IDENT' = TokenType.IDENT;
const kinds: TokenTypeName[] = tokens.map((t) => t.type);
const firstValue: string | number | undefined = tokens[0]?.value;
void ident;
void kinds;
void firstValue;
const lexer = new Lexer('view { .a "hi" }');
const lexed: Token[] = lexer.tokenize();
void lexed.filter((t) => t.type === TokenType.SELECTOR).map((t) => `${t.line}:${t.column} ${t.toString()}`);
void tokenizeOnly(source).length;

// Parser
const ast: ProgramNode = parse(source);
const parser = new Parser(tokenize(source));
const fromParser: ProgramNode = parser.parse();
void fromParser.view?.children;
const element: NodeTypeName = NodeType.Element;
void element;
void (NodeTypeFromCompiler.Program === ast.type);
void parseOnly(source).imports.map((imp) => imp.source);
const custom = new ASTNode(NodeType.Identifier, { name: 'count' });
void custom.name;
void parserModule.parse(source).directive;

// Transformer
const transformOptions: TransformerOptions = { runtime: '/runtime/index.js', sourceMap: false };
const js: string = transform(ast, transformOptions);
void js;
const transformer = new Transformer(ast, { sourceMap: true, sourceFileName: 'Counter.pulse', sourceContent: source });
const output = transformer.transformWithSourceMap();
if (output.sourceMap) {
  void output.sourceMapComment.length;
}
void transformer.options.runtime.length;
void transformer.stateVars.has('count');
void transformer.scopeId?.length;

// Preprocessor
const scss = '$primary: #646cff;\n.btn { color: $primary; }';
const detected: DetectedPreprocessor = detectPreprocessor(scss);
void detected;
const sync = preprocessStylesSync(scss, { filename: 'App.pulse', loadPaths: ['src/styles'] });
void sync.css;
void preprocessStyles('.a { color: red; }', { preprocessor: 'auto' }).then((r) => r.preprocessor === 'none');
if (isSassAvailable()) {
  const compiled = compileSassSync(scss, { compressed: true });
  void compiled?.css;
}
void compileSass(scss).catch((error: PreprocessorError) => error.line);
const lessSync: null = compileLessSync('@a: 1px;');
void lessSync;
void isLessAvailableAsync().then((available: boolean) => available);
const stylusVersion: string | null = getStylusVersion();
void stylusVersion;
resetPreprocessorCaches();

// @ts-expect-error compile() takes the source string, not an AST
compile(ast);

// Style preprocessor hook
const withStyles = compile('@page A\nview { p "x" }\nstyle { $c: red; p { color: $c } }', {
  filename: 'A.pulse',
  preprocessStyles: (source, { filename }) => preprocessStylesSync(source, { filename: filename ?? undefined })
});
withStyles.success;
// @ts-expect-error the hook returns CSS and the preprocessor name
compile('', { preprocessStyles: () => 'css' });
