/**
 * Pulse Framework - Server Components (PSC) Type Definitions
 *
 * Server Components rendered and serialized on the server (PSC wire format),
 * reconstructed on the client with lazy-loaded Client Components; Server
 * Actions (RPC) with CSRF protection, rate limiting and error sanitization.
 *
 * @module pulse-js-framework/runtime/server-components
 */

export * from './server-components/types.js';
export * from './server-components/serializer.js';
export * from './server-components/client.js';
export * from './server-components/server.js';
export * from './server-components/actions.js';
export * from './server-components/actions-server.js';
export * from './server-components/security.js';
export * from './server-components/security-validation.js';
export * from './server-components/security-errors.js';
export * from './server-components/error-sanitizer.js';
export * from './server-components/security-csrf.js';
export * from './server-components/security-ratelimit.js';

import type { PSCNodeType, PSC_VERSION } from './server-components/types.js';
import type {
  serializeNode,
  serializeToPSC,
  isClientBoundary,
  markClientBoundary
} from './server-components/serializer.js';
import type {
  reconstructNode,
  reconstructPSCTree,
  loadClientComponent,
  preloadClientComponent,
  hydrateClientComponents
} from './server-components/client.js';
import type {
  renderServerComponent,
  executeAsyncComponent,
  markClientBoundaries,
  renderServerComponentToHTML,
  componentRegistry,
  createComponentRegistry
} from './server-components/server.js';
import type {
  registerAction,
  createActionInvoker,
  useServerAction,
  bindFormAction
} from './server-components/actions.js';
import type {
  registerServerAction,
  executeServerAction,
  createServerActionMiddleware,
  generateCSRFTokenForResponse,
  getGlobalCSRFStore,
  setCSRFStore
} from './server-components/actions-server.js';
import type { validatePropSecurity, detectSecrets, sanitizePropsForXSS } from './server-components/security.js';
import type {
  detectNonSerializable,
  detectEnvironmentVariables,
  validatePropSerialization
} from './server-components/security-validation.js';
import type {
  PSCSecurityError,
  PSCSerializationError,
  PSCEnvVarError,
  PSCCSRFError,
  PSCRateLimitError
} from './server-components/security-errors.js';
import type {
  CSRFTokenStore,
  generateCSRFToken,
  validateCSRFToken,
  createCSRFMiddleware
} from './server-components/security-csrf.js';
import type {
  RateLimiter,
  RateLimitStore,
  MemoryRateLimitStore,
  RedisRateLimitStore,
  createRateLimitMiddleware
} from './server-components/security-ratelimit.js';
import type {
  sanitizeError,
  sanitizeStackTrace,
  sanitizeErrorMessage
} from './server-components/error-sanitizer.js';

declare const _default: {
  // Types
  PSCNodeType: typeof PSCNodeType;
  PSC_VERSION: typeof PSC_VERSION;
  // Serialization
  serializeNode: typeof serializeNode;
  serializeToPSC: typeof serializeToPSC;
  isClientBoundary: typeof isClientBoundary;
  markClientBoundary: typeof markClientBoundary;
  // Reconstruction
  reconstructNode: typeof reconstructNode;
  reconstructPSCTree: typeof reconstructPSCTree;
  loadClientComponent: typeof loadClientComponent;
  preloadClientComponent: typeof preloadClientComponent;
  hydrateClientComponents: typeof hydrateClientComponents;
  // Server
  renderServerComponent: typeof renderServerComponent;
  executeAsyncComponent: typeof executeAsyncComponent;
  markClientBoundaries: typeof markClientBoundaries;
  renderServerComponentToHTML: typeof renderServerComponentToHTML;
  componentRegistry: typeof componentRegistry;
  createComponentRegistry: typeof createComponentRegistry;
  // Actions (client)
  registerAction: typeof registerAction;
  createActionInvoker: typeof createActionInvoker;
  useServerAction: typeof useServerAction;
  bindFormAction: typeof bindFormAction;
  // Actions (server)
  registerServerAction: typeof registerServerAction;
  executeServerAction: typeof executeServerAction;
  createServerActionMiddleware: typeof createServerActionMiddleware;
  generateCSRFTokenForResponse: typeof generateCSRFTokenForResponse;
  getGlobalCSRFStore: typeof getGlobalCSRFStore;
  setCSRFStore: typeof setCSRFStore;
  // Security
  validatePropSecurity: typeof validatePropSecurity;
  detectSecrets: typeof detectSecrets;
  sanitizePropsForXSS: typeof sanitizePropsForXSS;
  // Serialization validation
  detectNonSerializable: typeof detectNonSerializable;
  detectEnvironmentVariables: typeof detectEnvironmentVariables;
  validatePropSerialization: typeof validatePropSerialization;
  // Security errors
  PSCSecurityError: typeof PSCSecurityError;
  PSCSerializationError: typeof PSCSerializationError;
  PSCEnvVarError: typeof PSCEnvVarError;
  PSCCSRFError: typeof PSCCSRFError;
  PSCRateLimitError: typeof PSCRateLimitError;
  // CSRF protection
  CSRFTokenStore: typeof CSRFTokenStore;
  generateCSRFToken: typeof generateCSRFToken;
  validateCSRFToken: typeof validateCSRFToken;
  createCSRFMiddleware: typeof createCSRFMiddleware;
  // Rate limiting
  RateLimiter: typeof RateLimiter;
  RateLimitStore: typeof RateLimitStore;
  MemoryRateLimitStore: typeof MemoryRateLimitStore;
  RedisRateLimitStore: typeof RedisRateLimitStore;
  createRateLimitMiddleware: typeof createRateLimitMiddleware;
  // Error sanitization
  sanitizeError: typeof sanitizeError;
  sanitizeStackTrace: typeof sanitizeStackTrace;
  sanitizeErrorMessage: typeof sanitizeErrorMessage;
};

export default _default;
