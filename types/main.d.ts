/**
 * Pulse Framework - Type Definitions for the package root
 * @module pulse-js-framework
 *
 * The root re-exports the runtime (pulse-js-framework/runtime) and the
 * compiler entry points used most (compile, parse, tokenize).
 */

export * from './index.js';
export { compile, parse, tokenize } from './compiler.js';

/** Installed version of pulse-js-framework */
export declare const VERSION: string;

declare const _default: {
  VERSION: string;
};
export default _default;
