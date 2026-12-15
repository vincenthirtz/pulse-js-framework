/**
 * Pulse Framework - Transformer (code generator) Type Definitions
 * @module pulse-js-framework/compiler/transformer
 */

import type { ASTNode, FileDirective, ProgramNode } from './parser.js';
import type { Token } from './lexer.js';
import type { SourceMapGenerator, SourceMapV3 } from '../sourcemap.js';

/** Options of {@link Transformer} and {@link transform} */
export interface TransformerOptions {
  /** Import path of the Pulse runtime in the generated code (default 'pulse-js-framework/runtime') */
  runtime?: string;
  /** Minify the output: applied by compile(), ignored by the Transformer class (default false) */
  minify?: boolean;
  /** Scope CSS selectors with a unique class prefix (default true) */
  scopeStyles?: boolean;
  /** Generate a source map (default false; compile() never generates one when minifying) */
  sourceMap?: boolean;
  /** Original .pulse file name, recorded in the source map */
  sourceFileName?: string | null;
  /** Original source, embedded in the source map's sourcesContent */
  sourceContent?: string | null;
  /** Hoist static view subtrees into cloned templates (default true; false disables) */
  staticTemplates?: boolean;
}

/** Transformer options after defaults are applied */
export interface ResolvedTransformerOptions extends TransformerOptions {
  runtime: string;
  minify: boolean;
  scopeStyles: boolean;
  sourceMap: boolean;
  sourceFileName: string | null;
  sourceContent: string | null;
}

/** Component imported by the .pulse file, keyed by local name in {@link Transformer.importedComponents} */
export interface ImportedComponentInfo {
  /** Module specifier */
  source: string;
  /** Import kind */
  type: 'default' | 'named' | 'namespace';
  /** Imported name ('default' or '*' for default and namespace imports) */
  imported: string;
}

/** Result of {@link Transformer.transformWithSourceMap} */
export type TransformResult =
  | { code: string; sourceMap: null }
  | {
      code: string;
      /** V3 source map */
      sourceMap: SourceMapV3;
      /** `//# sourceMappingURL=data:...` comment with the inline source map */
      sourceMapComment: string;
    };

/**
 * Generates an ES module from a parsed .pulse AST.
 * Most methods delegate to the transformer sub-modules and return
 * JavaScript (or CSS) source text.
 */
export declare class Transformer {
  constructor(ast: ProgramNode, options?: TransformerOptions);

  /** Node type -> handler name, used to dispatch view nodes */
  static VIEW_NODE_HANDLERS: Record<string, string>;

  /** AST being transformed */
  ast: ProgramNode;
  /** Options with defaults applied */
  options: ResolvedTransformerOptions;
  /** State variable names */
  stateVars: Set<string>;
  /** Prop names */
  propVars: Set<string>;
  /** Prop name -> default value node */
  propDefaults: Map<string, unknown>;
  /** Action (function) names */
  actionNames: Set<string>;
  /** Local name -> imported component */
  importedComponents: Map<string, ImportedComponentInfo>;
  /** Hoisted static subtree declarations, filled by the view transform */
  staticTemplates: string[];
  /** Unique CSS scope class, or null when styles are not scoped */
  scopeId: string | null;
  /** File-level directive of the AST */
  directive: FileDirective | null;
  /** Component name (`@page` name, default 'Component') */
  componentId: string;
  /** Accessibility helpers needed by the generated code */
  usesA11y: { srOnly: boolean; trapFocus: boolean; announce: boolean };
  /** Set when the view uses `@island` */
  usesIslands?: boolean;
  /** Set when the view uses SSR directives (`@client`, `@server`) */
  usesSSR?: boolean;
  /** Source map generator, or null when source maps are disabled */
  sourceMap: SourceMapGenerator | null;

  /** Generate the JavaScript module */
  transform(): string;
  /** Generate the JavaScript module and, when enabled, its source map */
  transformWithSourceMap(): TransformResult;

  /** Record the components imported by the given ImportDeclaration nodes */
  extractImportedComponents(imports: ASTNode[]): void;
  /** Generate runtime and user import statements */
  generateImports(): string;
  /** Record prop names and defaults of a PropsBlock */
  extractPropVars(propsBlock: ASTNode): void;
  /** Record state variable names of a StateBlock */
  extractStateVars(stateBlock: ASTNode): void;
  /** Record action names of an ActionsBlock */
  extractActionNames(actionsBlock: ASTNode): void;
  /** Generate the state declarations */
  transformState(stateBlock: ASTNode): string;
  /** Generate the router setup */
  transformRouter(routerBlock: ASTNode): string;
  /** Generate the store setup */
  transformStore(storeBlock: ASTNode): string;
  /** Generate a JavaScript value from a value node (`'undefined'` for null) */
  transformValue(node: ASTNode | null | undefined): string;
  /** Generate the action functions */
  transformActions(actionsBlock: ASTNode): string;
  /** Rebuild a function body from its tokens, rewriting state access */
  transformFunctionBody(tokens: Token[]): string;
  /** Generate the render function */
  transformView(viewBlock: ASTNode): string;
  /** Generate code for a single view node */
  transformViewNode(node: ASTNode, indent?: number): string;
  /** Generate code for an expression node */
  transformExpression(node: ASTNode): string;
  /** Rewrite an expression string (state reads become `.get()` calls) */
  transformExpressionString(exprStr: string): string;
  /** Generate the style injection code */
  transformStyle(styleBlock: ASTNode): string;
  /**
   * Flatten a nested style rule into CSS rules appended to `output`
   * @param atRuleWrapper - Enclosing at-rules (e.g. `@media (min-width: 600px)`), default none
   * @param inKeyframes - Whether the rule is inside `@keyframes` (selectors are not scoped), default false
   */
  flattenStyleRule(
    rule: ASTNode,
    parentSelector: string,
    output: string[],
    atRuleWrapper?: string,
    inKeyframes?: boolean
  ): void;
  /** Scope a CSS selector with the component scope class */
  scopeStyleSelector(selector: string): string;
  /** Add the scope class to an element selector */
  addScopeToSelector(selector: string): string;
  /** Generate the component export */
  generateExport(): string;
}

/**
 * Transform a parsed .pulse AST into JavaScript module code
 * @returns The generated JavaScript
 */
export declare function transform(ast: ProgramNode, options?: TransformerOptions): string;

declare const transformer: {
  Transformer: typeof Transformer;
  transform: typeof transform;
};

export default transformer;
