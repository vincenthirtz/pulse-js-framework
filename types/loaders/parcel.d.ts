/**
 * Type definitions for 'pulse-js-framework/parcel'
 * @module pulse-js-framework/parcel
 */

import type { ParcelAsset, ParcelTransformContext } from '../loaders.js';

// Shared option and result types, importable from this entry point too
export * from '../loaders.js';

/**
 * Core Parcel transformer function.
 *
 * This is the function invoked by Parcel's `Transformer` API.
 * It reads the asset source, compiles it, optionally preprocesses styles,
 * and returns the transformed asset(s).
 *
 * Configuration is read from `.pulserc`, `.pulserc.json`, or the `pulse`
 * key in `package.json`.
 *
 * @param context - `{ asset, logger }` supplied by Parcel
 * @returns Array containing the (mutated) asset
 *
 * @example
 * // .parcelrc
 * {
 *   "extends": "@parcel/config-default",
 *   "transformers": {
 *     "*.pulse": ["pulse-js-framework/parcel"]
 *   }
 * }
 */
export function transformPulse(context: ParcelTransformContext): Promise<ParcelAsset[]>;

/**
 * Default export – Parcel `Transformer`-compatible object with a `transform`
 * method that delegates to `transformPulse`.
 *
 * @example
 * import parcelPlugin from 'pulse-js-framework/parcel';
 * // parcelPlugin.transform === transformPulse
 */
declare const _default: {
  transform: typeof transformPulse;
};
export default _default;
