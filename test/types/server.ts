/**
 * Usage checks for pulse-js-framework/server and its framework adapters.
 * Framework objects are structural stand-ins: no Express/Hono/Fastify types.
 */

import serverDefault, {
  createPulseHandler,
  createRequestContext,
  injectIntoTemplate,
  resolveStaticAsset,
  getMimeType
} from 'pulse-js-framework/server';
import type { PulseHandlerResult, PulseMiddlewareOptions, PulseRequestContext } from 'pulse-js-framework/server';
import utils, { readTemplate, clearTemplateCache } from 'pulse-js-framework/server/utils';
import type { StaticAssetResult } from 'pulse-js-framework/server/utils';
import { createExpressMiddleware } from 'pulse-js-framework/server/express';
import type { ExpressLikeResponse } from 'pulse-js-framework/server/express';
import honoAdapter from 'pulse-js-framework/server/hono';
import type { HonoLikeContext } from 'pulse-js-framework/server/hono';
import { createFastifyPlugin } from 'pulse-js-framework/server/fastify';
import type { FastifyLikeInstance, FastifyLikeReply } from 'pulse-js-framework/server/fastify';

declare function App(props: { route: string }): Element;

const options: PulseMiddlewareOptions = {
  app: ({ route, query }) => App({ route: route + String(query.tab ?? '') }),
  templatePath: './dist/index.html',
  distDir: 'dist',
  timeout: 3000,
  onError: (error, ctx) => console.error(ctx.pathname, error),
  getPreloadHints: (pathname) => `<link rel="modulepreload" href="${pathname}.js">`
};

// Core handler
const handler = createPulseHandler(options);
const ctx: PulseRequestContext = createRequestContext({ url: '/about?tab=1', method: 'GET', headers: {} });
void handler(ctx).then((result: PulseHandlerResult) => {
  if (result.stream) {
    const reader = result.stream.getReader();
    void reader.read();
  } else {
    const html: string = result.body;
    void html;
  }
  return result.headers['Content-Type'];
});

// Request contexts for each framework shape
createRequestContext({ originalUrl: '/x?a=1', url: '/x', path: '/x', method: 'GET', query: { a: '1' }, headers: { host: 'h' } }, 'express');
createRequestContext(new Request('http://localhost/x?a=1'), 'hono');
createRequestContext({ url: '/x', method: 'GET', routeOptions: { url: '/x' }, query: {} }, 'fastify');

// Utilities
const page: string = injectIntoTemplate('<html><head></head><body><!--app-html--></body></html>', {
  html: '<p>hi</p>',
  head: '<meta name="x">',
  bodyAttrs: 'class="ssr"'
});
const asset: StaticAssetResult | null = resolveStaticAsset('assets/app.abc12345.js', './dist', { maxAge: 60 });
if (asset) {
  const length: string = asset.headers['Content-Length'];
  const bytes: Uint8Array = asset.content;
  void length;
  void bytes;
}
const mime: string = getMimeType('app.css');
const template: string = readTemplate('./dist/index.html');
clearTemplateCache();
void page;
void mime;
void template;
void serverDefault.createPulseHandler;
void utils.resolveStaticAsset;

// Express
declare const res: ExpressLikeResponse;
const expressMiddleware = createExpressMiddleware(options);
void expressMiddleware({ method: 'GET', url: '/', headers: {} }, res, (error) => { if (error) throw error; });

// Hono
declare const honoContext: HonoLikeContext;
const honoMiddleware = honoAdapter.createHonoMiddleware({ ...options, streaming: true });
void honoMiddleware(honoContext, async () => {}).then((response) => response?.status);

// Fastify
declare const reply: FastifyLikeReply;
const fastify: FastifyLikeInstance = {
  get: (_path, route) => route({ url: '/', method: 'GET' }, reply),
  log: { error: (obj, msg) => console.error(msg, obj) }
};
void createFastifyPlugin(options)(fastify, {});

// @ts-expect-error the app factory is required
createPulseHandler({ templatePath: './dist/index.html' });

// @ts-expect-error unknown framework strategy
createRequestContext({ url: '/' }, 'koa');
