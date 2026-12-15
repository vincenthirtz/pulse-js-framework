/**
 * Pulse Framework - Lexer (tokenizer) Type Definitions
 * @module pulse-js-framework/compiler/lexer
 */

/**
 * Token type constants. Each key maps to the identical string
 * (`TokenType.IDENT === 'IDENT'`).
 */
export declare const TokenType: {
readonly STATE: 'STATE';
  readonly PROPS: 'PROPS';
  readonly VIEW: 'VIEW';
  readonly ACTIONS: 'ACTIONS';
  readonly STYLE: 'STYLE';
  readonly IMPORT: 'IMPORT';
  readonly FROM: 'FROM';
  readonly AS: 'AS';
  readonly EXPORT: 'EXPORT';
  readonly SLOT: 'SLOT';
  readonly ROUTER: 'ROUTER';
  readonly STORE: 'STORE';
  readonly ROUTES: 'ROUTES';
  readonly GETTERS: 'GETTERS';
  readonly BEFORE_EACH: 'BEFORE_EACH';
  readonly AFTER_EACH: 'AFTER_EACH';
  readonly PERSIST: 'PERSIST';
  readonly STORAGE_KEY: 'STORAGE_KEY';
  readonly PLUGINS: 'PLUGINS';
  readonly MODE: 'MODE';
  readonly BASE: 'BASE';
  readonly AT: 'AT';
  readonly DIRECTIVE_MOD: 'DIRECTIVE_MOD';
  readonly PAGE: 'PAGE';
  readonly ROUTE: 'ROUTE';
  readonly IF: 'IF';
  readonly ELSE: 'ELSE';
  readonly EACH: 'EACH';
  readonly FOR: 'FOR';
  readonly IN: 'IN';
  readonly OF: 'OF';
  readonly LINK: 'LINK';
  readonly OUTLET: 'OUTLET';
  readonly NAVIGATE: 'NAVIGATE';
  readonly BACK: 'BACK';
  readonly FORWARD: 'FORWARD';
  readonly LBRACE: 'LBRACE';
  readonly RBRACE: 'RBRACE';
  readonly LPAREN: 'LPAREN';
  readonly RPAREN: 'RPAREN';
  readonly LBRACKET: 'LBRACKET';
  readonly RBRACKET: 'RBRACKET';
  readonly COLON: 'COLON';
  readonly COMMA: 'COMMA';
  readonly DOT: 'DOT';
  readonly HASH: 'HASH';
  readonly AMPERSAND: 'AMPERSAND';
  readonly SEMICOLON: 'SEMICOLON';
  readonly PLUS: 'PLUS';
  readonly MINUS: 'MINUS';
  readonly STAR: 'STAR';
  readonly SLASH: 'SLASH';
  readonly PERCENT: 'PERCENT';
  readonly EQ: 'EQ';
  readonly EQEQ: 'EQEQ';
  readonly EQEQEQ: 'EQEQEQ';
  readonly NEQ: 'NEQ';
  readonly NEQEQ: 'NEQEQ';
  readonly LT: 'LT';
  readonly GT: 'GT';
  readonly LTE: 'LTE';
  readonly GTE: 'GTE';
  readonly AND: 'AND';
  readonly OR: 'OR';
  readonly NOT: 'NOT';
  readonly PLUSPLUS: 'PLUSPLUS';
  readonly MINUSMINUS: 'MINUSMINUS';
  readonly QUESTION: 'QUESTION';
  readonly NULLISH: 'NULLISH';
  readonly OPTIONAL_CHAIN: 'OPTIONAL_CHAIN';
  readonly ARROW: 'ARROW';
  readonly SPREAD: 'SPREAD';
  readonly OR_ASSIGN: 'OR_ASSIGN';
  readonly AND_ASSIGN: 'AND_ASSIGN';
  readonly NULLISH_ASSIGN: 'NULLISH_ASSIGN';
  readonly PLUS_ASSIGN: 'PLUS_ASSIGN';
  readonly MINUS_ASSIGN: 'MINUS_ASSIGN';
  readonly STAR_ASSIGN: 'STAR_ASSIGN';
  readonly SLASH_ASSIGN: 'SLASH_ASSIGN';
  readonly PIPE: 'PIPE';
  readonly STRING: 'STRING';
  readonly TEMPLATE: 'TEMPLATE';
  readonly NUMBER: 'NUMBER';
  readonly BIGINT: 'BIGINT';
  readonly TRUE: 'TRUE';
  readonly FALSE: 'FALSE';
  readonly NULL: 'NULL';
  readonly IDENT: 'IDENT';
  readonly SELECTOR: 'SELECTOR';
  readonly HEX_COLOR: 'HEX_COLOR';
  readonly INTERPOLATION_START: 'INTERPOLATION_START';
  readonly INTERPOLATION_END: 'INTERPOLATION_END';
  readonly TEXT: 'TEXT';
  readonly NEWLINE: 'NEWLINE';
  readonly EOF: 'EOF';
  readonly ERROR: 'ERROR';
};

/** Name of a token type (`'IDENT'`, `'LBRACE'`...) */
export type TokenTypeName = (typeof TokenType)[keyof typeof TokenType];

/**
 * Token value: a string for most tokens, a number for NUMBER tokens.
 * BIGINT tokens keep their source text with the `n` suffix (`'123n'`).
 */
export type TokenValue = string | number;

/** A token produced by the lexer */
export declare class Token {
  constructor(
    type: TokenTypeName,
    value: TokenValue,
    line: number,
    column: number,
    raw?: TokenValue | null,
    startPos?: number | null,
    endPos?: number | null
  );

  /** Token type */
  type: TokenTypeName;
  /** Parsed value (string contents without quotes, numeric value...) */
  value: TokenValue;
  /** 1-based line of the token start */
  line: number;
  /** 1-based column of the token start */
  column: number;
  /** Source text of the token (falls back to `value`) */
  raw: TokenValue;
  /** Start offset in the source, when tracked */
  startPos: number | null;
  /** End offset in the source, when tracked */
  endPos: number | null;

  /** Debug representation: `Token(TYPE, "value", line:column)` */
  toString(): string;
}

/**
 * Tokenizer for .pulse source code. Tracks the enclosing block (view,
 * style...) to tell CSS selectors apart from identifiers and expressions.
 */
export declare class Lexer {
  /**
   * @param source - .pulse source code
   * @throws Error when `source` is null or undefined
   */
  constructor(source: string);

  /** Block keywords that open a lexing context (view, style, state, actions, router, store) */
  static BLOCK_KEYWORDS: Set<TokenTypeName>;

  /** Source being tokenized */
  source: string;
  /** Current offset in the source */
  pos: number;
  /** Current 1-based line */
  line: number;
  /** Current 1-based column */
  column: number;
  /** Tokens produced so far */
  tokens: Token[];

  /** Character at the current position (undefined at the end) */
  current(): string | undefined;
  /** Character at `offset` from the current position (default 1) */
  peek(offset?: number): string | undefined;
  /** Whether the end of the source is reached */
  isEOF(): boolean;
  /** Consume and return the current character, updating line/column */
  advance(): string | undefined;
  /** Create a token at the current position */
  token(type: TokenTypeName, value: TokenValue, raw?: TokenValue | null): Token;
  /** Skip whitespace and comments (newlines too unless `includeNewlines` is false) */
  skipWhitespace(includeNewlines?: boolean): void;
  /** Identifier characters at the current position, without consuming them */
  peekWord(): string;
  /** Read a single- or double-quoted string literal */
  readString(): Token;
  /** Read a template literal (backticks) */
  readTemplateLiteral(): Token;
  /** Read a number (decimal, hex, binary, octal, exponent, separators) or BigInt literal */
  readNumber(): Token;
  /** Read an identifier or keyword (`forceIdent` ignores keywords) */
  readIdentifier(forceIdent?: boolean): Token;
  /** Read a CSS selector such as `button.primary#id[type=submit]` */
  readSelector(): Token;
  /** Read a CSS hex color such as `#667eea` */
  readHexColor(): Token;
  /** Tokenize the whole source; the last token is EOF */
  tokenize(): Token[];
  /** Whether the lexer is inside a style block */
  isStyleContext(): boolean;
  /** Whether the lexer is inside a view block, outside parentheses */
  isViewContext(): boolean;
  /** Whether the current position could start a CSS selector */
  couldBeSelector(): boolean;
}

/**
 * Tokenize .pulse source code.
 * Lexical problems produce ERROR tokens rather than exceptions.
 * @returns The tokens, ending with an EOF token
 */
export declare function tokenize(source: string): Token[];

declare const lexer: {
  TokenType: typeof TokenType;
  Token: typeof Token;
  Lexer: typeof Lexer;
  tokenize: typeof tokenize;
};

export default lexer;
