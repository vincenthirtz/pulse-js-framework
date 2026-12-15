/**
 * Pulse Framework - Parser (AST builder) Type Definitions
 * @module pulse-js-framework/compiler/parser
 */

import type { Token, TokenTypeName } from './lexer.js';
import type { ParserError, ParserErrorOptions } from '../errors.js';

/**
 * AST node type constants. Each key maps to the identical string
 * (`NodeType.Element === 'Element'`).
 */
export declare const NodeType: {
  readonly Program: 'Program';
  readonly ImportDeclaration: 'ImportDeclaration';
  readonly ImportSpecifier: 'ImportSpecifier';
  readonly PageDeclaration: 'PageDeclaration';
  readonly RouteDeclaration: 'RouteDeclaration';
  readonly ElementDeclaration: 'ElementDeclaration';
  readonly PropsBlock: 'PropsBlock';
  readonly StateBlock: 'StateBlock';
  readonly ViewBlock: 'ViewBlock';
  readonly ActionsBlock: 'ActionsBlock';
  readonly StyleBlock: 'StyleBlock';
  readonly SlotElement: 'SlotElement';
  readonly Element: 'Element';
  readonly TextNode: 'TextNode';
  readonly Interpolation: 'Interpolation';
  readonly Directive: 'Directive';
  readonly IfDirective: 'IfDirective';
  readonly EachDirective: 'EachDirective';
  readonly EventDirective: 'EventDirective';
  readonly ModelDirective: 'ModelDirective';
  readonly A11yDirective: 'A11yDirective';
  readonly LiveDirective: 'LiveDirective';
  readonly FocusTrapDirective: 'FocusTrapDirective';
  readonly SrOnlyDirective: 'SrOnlyDirective';
  readonly ClientDirective: 'ClientDirective';
  readonly ServerDirective: 'ServerDirective';
  readonly IslandDirective: 'IslandDirective';
  readonly Property: 'Property';
  readonly ObjectLiteral: 'ObjectLiteral';
  readonly ArrayLiteral: 'ArrayLiteral';
  readonly Identifier: 'Identifier';
  readonly MemberExpression: 'MemberExpression';
  readonly CallExpression: 'CallExpression';
  readonly BinaryExpression: 'BinaryExpression';
  readonly UnaryExpression: 'UnaryExpression';
  readonly UpdateExpression: 'UpdateExpression';
  readonly Literal: 'Literal';
  readonly TemplateLiteral: 'TemplateLiteral';
  readonly ConditionalExpression: 'ConditionalExpression';
  readonly ArrowFunction: 'ArrowFunction';
  readonly SpreadElement: 'SpreadElement';
  readonly AssignmentExpression: 'AssignmentExpression';
  readonly FunctionDeclaration: 'FunctionDeclaration';
  readonly StyleRule: 'StyleRule';
  readonly StyleProperty: 'StyleProperty';
  readonly RouterBlock: 'RouterBlock';
  readonly RoutesBlock: 'RoutesBlock';
  readonly RouteDefinition: 'RouteDefinition';
  readonly GuardHook: 'GuardHook';
  readonly StoreBlock: 'StoreBlock';
  readonly GettersBlock: 'GettersBlock';
  readonly GetterDeclaration: 'GetterDeclaration';
  readonly LinkDirective: 'LinkDirective';
  readonly OutletDirective: 'OutletDirective';
  readonly NavigateDirective: 'NavigateDirective';
};

/** Name of an AST node type (`'Program'`, `'Element'`...) */
export type NodeTypeName = (typeof NodeType)[keyof typeof NodeType];

/**
 * AST node: a `type` plus node-specific fields copied from `props`.
 *
 * The node type always wins over a `type` key in `props`. ImportSpecifier
 * nodes keep `type: 'ImportSpecifier'` and carry the import kind in `kind`
 * (`'default' | 'named' | 'namespace'`); before 3.0 it was in `type`.
 */
export declare class ASTNode {
  constructor(type: string, props?: Record<string, unknown>);

  /** Node type, usually one of {@link NodeType} */
  type: string;
  /** Node-specific fields (name, value, children, directives, line...) */
  [key: string]: unknown;
}

/** File-level directive at the top of a .pulse file */
export type FileDirective = 'use client' | 'use server';

/** Root node returned by {@link parse} */
export interface ProgramNode extends ASTNode {
  type: 'Program';
  /** `'use client'` / `'use server'` directive, if any */
  directive: FileDirective | null;
  /** ImportDeclaration nodes */
  imports: ASTNode[];
  /** `@page Name` declaration (`{ name }`) */
  page: ASTNode | null;
  /** `@route "/path"` declaration (`{ path }`) */
  route: ASTNode | null;
  /** `@element "x-name"` declaration (`{ tag }`) */
  element: ASTNode | null;
  props: ASTNode | null;
  state: ASTNode | null;
  view: ASTNode | null;
  actions: ASTNode | null;
  style: ASTNode | null;
  router: ASTNode | null;
  store: ASTNode | null;
}

/** Part of an interpolated string: literal text or an Interpolation node (`{ expression }`) */
export type InterpolatedPart = string | ASTNode;

/**
 * Recursive-descent parser turning lexer tokens into an AST.
 * Parse errors are thrown as {@link ParserError} with line and column.
 */
export declare class Parser {
  /**
   * @param source - The source, when known: style blocks keep their exact
   *   text in `raw` (preprocessors such as Stylus depend on whitespace)
   */
  constructor(tokens: Token[], source?: string | null);

  /** Tokens being parsed */
  tokens: Token[];
  /** Index of the current token */
  pos: number;
  /** Source text, or null */
  source: string | null;
  /** Offset of a token in the source, -1 when unknown */
  offsetOf(token: Token): number;

  /** Current token (undefined past the end) */
  current(): Token | undefined;
  /** Token at `offset` from the current one (default 1) */
  peek(offset?: number): Token | undefined;
  /** Whether the current token has the given type */
  is(type: TokenTypeName): boolean;
  /** Whether the current token has one of the given types */
  isAny(...types: TokenTypeName[]): boolean;
  /** Consume and return the current token */
  advance(): Token | undefined;
  /**
   * Consume a token of the given type
   * @throws ParserError when the current token has another type
   */
  expect(type: TokenTypeName, message?: string | null): Token;
  /** Build a ParserError (with docs link and optional suggestion) at a token */
  createError(message: string, token?: Token | null, options?: ParserErrorOptions): ParserError;

  /**
   * Parse the whole program
   * @throws ParserError on syntax errors or duplicate blocks
   */
  parse(): ProgramNode;

  /** Parse `import ... from '...'` */
  parseImportDeclaration(): ASTNode;
  /** Parse `@page Name` (after the `@`) */
  parsePageDeclaration(): ASTNode;
  /** Parse `@route "/path"` (after the `@`) */
  parseRouteDeclaration(): ASTNode;
  /** Parse `@element "x-name"` (after the `@`) */
  parseElementDeclaration(): ASTNode;
  /** Parse a `props { ... }` block */
  parsePropsBlock(): ASTNode;
  /** Parse a `state { ... }` block */
  parseStateBlock(): ASTNode;
  /** Parse a `view { ... }` block */
  parseViewBlock(): ASTNode;
  /** Parse an `actions { ... }` block */
  parseActionsBlock(): ASTNode;
  /** Parse a `style { ... }` block */
  parseStyleBlock(): ASTNode;
  /** Parse a `router { ... }` block */
  parseRouterBlock(): ASTNode;
  /** Parse a `store { ... }` block */
  parseStoreBlock(): ASTNode;
  /** Parse a state/props value (literal, object, array or expression) */
  parseValue(): ASTNode;
  /** Parse an expression */
  parseExpression(): ASTNode;
  /** Split `"Hello {name}"` into text parts and Interpolation nodes */
  parseInterpolatedString(str: string): InterpolatedPart[];
}

/**
 * Parse .pulse source code into an AST
 * @throws ParserError on syntax errors
 */
export declare function parse(source: string): ProgramNode;

declare const parser: {
  NodeType: typeof NodeType;
  ASTNode: typeof ASTNode;
  Parser: typeof Parser;
  parse: typeof parse;
};

export default parser;
