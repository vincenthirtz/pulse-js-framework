/**
 * Usage checks for pulse-js-framework/runtime/ssr-stream, ssr-mismatch and ssr-preload.
 */

import {
  renderToStream,
  renderToReadableStream,
  SSRStreamContext,
  createBoundaryMarker,
  createBoundaryStart,
  createBoundaryEnd,
  createReplacementScript
} from 'pulse-js-framework/runtime/ssr-stream';
import ssrStream from 'pulse-js-framework/runtime/ssr-stream';
import type { RenderToStreamOptions } from 'pulse-js-framework/runtime/ssr-stream';
import { MismatchType, diffNodes, getSuggestion, logMismatches } from 'pulse-js-framework/runtime/ssr-mismatch';
import type { MismatchReport, MismatchTypeValue } from 'pulse-js-framework/runtime/ssr-mismatch';
import {
  parseBuildManifest,
  getRoutePreloads,
  generatePreloadHints,
  hintsToHTML,
  createPreloadMiddleware
} from 'pulse-js-framework/runtime/ssr-preload';
import type { BuildManifest, PreloadHint } from 'pulse-js-framework/runtime/ssr-preload';

// --- Streaming ---------------------------------------------------------------

const App = () => document.createElement('main');

const options: RenderToStreamOptions = {
  shellStart: '<!DOCTYPE html><html><body><div id="app">',
  shellEnd: '</div></body></html>',
  timeout: 5000,
  bootstrapModules: ['/assets/client.js'],
  onShellError: (error) => console.error(error.message),
  onBoundaryError: (id, error) => console.warn(`boundary ${id}`, error.message)
};

const stream: ReadableStream<Uint8Array> = renderToStream(App, options);
const response = new Response(stream, { headers: { 'Content-Type': 'text/html' } });
void response;

const { stream: abortable, abort } = renderToReadableStream(() => App());
void abortable.getReader();
abort();

const ctx = new SSRStreamContext({ timeout: 1000 });
const id: number = ctx.createBoundary();
ctx.registerBoundary(id, Promise.resolve('<p>done</p>'), '<p>loading</p>');
const pending: number = ctx.pendingCount;
void pending;

const markup: string =
  createBoundaryStart(id) + createBoundaryMarker(id, '<p>loading</p>') + createBoundaryEnd(id) +
  createReplacementScript(id, '<p>done</p>');
void markup;

const runtimeScript: string = ssrStream.STREAMING_RUNTIME_SCRIPT;
void runtimeScript;

// @ts-expect-error the factory must be a function
renderToStream('<main></main>');

// --- Mismatch detection ------------------------------------------------------

const server = document.createElement('div');
const client = document.createElement('div');
const reports: MismatchReport[] = diffNodes(server, client);
for (const report of reports) {
  if (report.type === MismatchType.TEXT) {
    console.warn(report.path, report.expected, report.actual, report.suggestion);
  }
}
logMismatches(reports);

const kind: MismatchTypeValue = MismatchType.EXTRA_NODE;
const hint: string = getSuggestion(kind, { serverCount: 2, clientCount: 3 });
void hint;

// @ts-expect-error unknown mismatch type constant
void MismatchType.ORDER;

// --- Preload hints -----------------------------------------------------------

const manifest: BuildManifest = parseBuildManifest(JSON.stringify({
  routes: {
    '/': { entry: '/assets/home.js', css: ['/assets/home.css'] },
    '/dashboard': { entry: '/assets/dashboard.js', lazy: true, imports: ['vendor'] }
  },
  chunks: { vendor: '/assets/vendor.js' },
  base: 'https://cdn.example.com'
}));

const hints: PreloadHint[] = getRoutePreloads(manifest, '/', { adjacentRoutes: ['/dashboard'] });
const html: string = hintsToHTML([...hints, { href: '/fonts/inter.woff2', rel: 'preload', as: 'font', crossorigin: true }]);
const fromJson: string = generatePreloadHints('{"routes":{}}', '/');
const getPreloads = createPreloadMiddleware(manifest, { prefetchAdjacent: false });
const head: string = getPreloads('/dashboard');
void html;
void fromJson;
void head;

// @ts-expect-error a route entry needs its entry file
parseBuildManifest({ routes: { '/': { css: [] } } });
