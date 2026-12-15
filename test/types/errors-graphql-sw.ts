/**
 * Type tests: errors, GraphQL client and service worker declarations.
 * Compile-time only (npm run typecheck); never executed.
 */
import {
  CompileError, LexerError, RuntimeError, DOMError, ClientError, CLIError, ConfigError
} from 'pulse-js-framework/runtime/errors';
import { createGraphQLClient } from 'pulse-js-framework/runtime/graphql';
import { createCacheStrategy } from 'pulse-js-framework/sw';
import type { FetchEventLike } from 'pulse-js-framework/sw';

// --- errors: subclasses fit their base, names discriminate --------------------
const compileErrors: CompileError[] = [new LexerError('x')];
const lexerName: 'LexerError' = new LexerError('x').name;
for (const e of compileErrors) {
  if (e.name === 'LexerError') { /* narrowed */ }
}
const runtimeError: RuntimeError = new DOMError('d');
const clientName: string = new ClientError('c').name;
const cliError: CLIError = new ConfigError('bad config');
// @ts-expect-error not a CompileError name
const wrongName: CompileError['name'] = 'DOMError';

// --- graphql: variables are positional and may be undefined -------------------
const client = createGraphQLClient({ url: '/graphql' });
const stop1: () => void = client.subscribe('subscription { a }', undefined, { onData: (d) => d });
const stop2: () => void = client.subscribe('subscription { a }', { id: 1 }, {});
// @ts-expect-error handlers are required
client.subscribe('subscription { a }', {});

// --- sw: any FetchEvent-shaped object is accepted -----------------------------
const cache = createCacheStrategy('cache-first', { cacheName: 'static' });
const event: FetchEventLike = { request: new Request('/a'), respondWith() {} };
const handled: boolean = cache.handle(event);
