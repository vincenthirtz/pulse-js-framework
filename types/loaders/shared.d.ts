/**
 * Type definitions for 'pulse-js-framework/loader/shared'
 * @module pulse-js-framework/loader/shared
 */

import type { ClientManifest } from '../loaders.js';

// Shared option and result types, importable from this entry point too
export * from '../loaders.js';

/** Regex matching `__directive: "use client"` in compiled output */
export const DIRECTIVE_REGEX: RegExp;

/** Regex extracting component ID from `__componentId: "Name"` */
export const COMPONENT_ID_REGEX: RegExp;

/** Regex extracting component name from `export const Name = {` */
export const EXPORT_CONST_REGEX: RegExp;

/** Chunk name prefix for Client Components (`"client-"`) */
export const CLIENT_CHUNK_PREFIX: string;

/** Default manifest output path (`"dist/.pulse-manifest.json"`) */
export const DEFAULT_MANIFEST_PATH: string;

/** Default manifest filename (`".pulse-manifest.json"`) */
export const DEFAULT_MANIFEST_FILENAME: string;

/** Load client manifest from disk */
export function loadClientManifest(manifestPath: string): ClientManifest;

/** Get chunk URL for a Client Component */
export function getComponentChunk(
  manifest: ClientManifest,
  componentId: string
): string | null;

/** Get all Client Component IDs from manifest */
export function getClientComponentIds(manifest: ClientManifest): Set<string>;
