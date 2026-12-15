/**
 * Usage checks for pulse-js-framework/runtime/server-components.
 */

import {
  PSCNodeType,
  PSC_VERSION,
  CLIENT_BOUNDARY_ATTR,
  isPSCElement,
  isPSCClientBoundary,
  validatePSCPayload,
  serializeToPSC,
  markClientBoundary,
  reconstructPSCTree,
  loadClientComponent,
  getComponentCacheStats,
  renderServerComponent,
  renderServerComponentToHTML,
  createComponentRegistry,
  registerAction,
  createActionInvoker,
  useServerAction,
  bindFormAction,
  registerServerAction,
  executeServerAction,
  createServerActionMiddleware,
  createHonoActionMiddleware,
  generateCSRFTokenForResponse,
  setCSRFStore,
  validatePropSecurity,
  validatePropSerialization,
  PROP_SIZE_LIMITS,
  PSCRateLimitError,
  PSCCSRFError,
  PSCSerializationError,
  sanitizeError,
  sanitizeValidationErrors,
  CSRFTokenStore,
  createCSRFMiddleware,
  RateLimiter,
  MemoryRateLimitStore,
  RedisRateLimitStore,
  createRateLimitMiddleware
} from 'pulse-js-framework/runtime/server-components';
import psc from 'pulse-js-framework/runtime/server-components';
import type {
  PSCNode,
  PSCPayload,
  ServerActionContext,
  ActionHttpRequest,
  ActionHttpResponse,
  RateLimitResult,
  CSRFValidationResult
} from 'pulse-js-framework/runtime/server-components';
import { RuntimeError } from 'pulse-js-framework/runtime/errors';

// --- Wire format -------------------------------------------------------------

const version: '1.0' = PSC_VERSION;
const attr: 'data-pulse-client-id' = CLIENT_BOUNDARY_ATTR;
void version;
void attr;

const tree: PSCNode = {
  type: PSCNodeType.ELEMENT,
  tag: 'div',
  props: { class: 'app' },
  children: [
    { type: 'text', value: 'Hello' },
    { type: 'client', id: 'Button', props: { label: 'Buy' }, fallback: null }
  ]
};

function countBoundaries(node: PSCNode): number {
  if (isPSCClientBoundary(node)) return 1;
  if (isPSCElement(node)) return node.children.reduce((sum, child) => sum + countBoundaries(child), 0);
  return 0;
}
void countBoundaries(tree);

const raw: unknown = JSON.parse('{}');
if (validatePSCPayload(raw)) {
  const manifestIds: string[] = Object.keys(raw.clientManifest);
  void manifestIds;
}

// @ts-expect-error unknown node type
const badNode: PSCNode = { type: 'widget', value: 'x' };
void badNode;

// --- Server rendering --------------------------------------------------------

async function ProductPage({ id }: { id: number }): Promise<HTMLElement> {
  const element = document.createElement('section');
  element.textContent = `Product ${id}`;
  markClientBoundary(element, 'AddToCart', { productId: id });
  return element;
}

const rendered: HTMLElement = await renderServerComponent(ProductPage, { id: 1 }, {
  clientComponents: new Set(['AddToCart']),
  timeout: 2000
});
const payload: PSCPayload = serializeToPSC(rendered, {
  clientManifest: { AddToCart: { id: 'AddToCart', chunk: '/assets/AddToCart.js', exports: ['default'] } },
  state: { cart: [] }
});
const pageHtml: string = await renderServerComponentToHTML(ProductPage, { id: 2 });
void pageHtml;

// @ts-expect-error props do not match the component
await renderServerComponent(ProductPage, { id: 'one' });

const registry = createComponentRegistry();
registry.registerServer('ProductPage', ProductPage);
registry.registerClient('AddToCart', (props: { productId: number }) => document.createTextNode(String(props.productId)));
const clientIds: Set<string> = registry.getClientComponents();
void clientIds;

// --- Client reconstruction ---------------------------------------------------

const reconstructed = await reconstructPSCTree(payload);
if (reconstructed && !Array.isArray(reconstructed)) {
  document.body.append(reconstructed);
}
const AddToCart = await loadClientComponent('AddToCart', '/assets/AddToCart.js');
void AddToCart({ productId: 1 });
const loaded: string[] = getComponentCacheStats().components;
void loaded;

// --- Server Actions (client) -------------------------------------------------

registerAction('Cart$add', { endpoint: '/_actions' });
const addToCart = createActionInvoker<[{ productId: number }], { count: number }>('Cart$add', { maxRetries: 1 });
const { count } = await addToCart({ productId: 1 });
void count;

const action = useServerAction(addToCart);
const result: { count: number } = await action.invoke({ productId: 2 });
void result;
const isLoading: boolean = action.loading.get();
const lastCount: number | undefined = action.data.get()?.count;
const lastError: string | undefined = action.error.get()?.message;
void isLoading;
void lastCount;
void lastError;

const byId = useServerAction<[string], boolean>('Wishlist$toggle');
void byId.invoke('sku-1');

const form = document.createElement('form');
const unbind = bindFormAction(form, (data) => ({ name: String(data.name) }), {
  onSuccess: (user) => console.log(user.name),
  onError: (error) => console.error(error.message)
});
unbind();

// @ts-expect-error invoke arguments are checked
void action.invoke('not-an-object');

// --- Server Actions (server) -------------------------------------------------

registerServerAction('Cart$add', async (item: { productId: number }, context: ServerActionContext) => {
  void context.timeout;
  return { count: item.productId };
});
const executed = await executeServerAction<{ count: number }>('Cart$add', [{ productId: 3 }], { timeout: 1000 });
void executed.count;

const middleware = createServerActionMiddleware({
  csrfSecret: 'secret',
  rotateOnUse: true,
  rateLimitPerAction: { 'Cart$add': { maxRequests: 5, windowMs: 60000 }, default: { maxRequests: 20, windowMs: 60000 } },
  rateLimitPerUser: { maxRequests: 100, windowMs: 60000 },
  rateLimitTrustedIPs: ['127.0.0.1'],
  onError: (error, _req, res) => res.status(500).json({ error: error.message })
});
declare const req: ActionHttpRequest;
declare const res: ActionHttpResponse;
await middleware(req, res, () => {});

const hono = createHonoActionMiddleware({ csrfValidation: false });
void hono;

const token: string = await generateCSRFTokenForResponse(res, { cookieName: 'xsrf' });
void token;

// --- CSRF and rate limiting --------------------------------------------------

const store = new CSRFTokenStore({ secret: 'a'.repeat(32), expiresIn: 60000 });
setCSRFStore(store);
const csrfToken = await store.generate();
const validation: CSRFValidationResult = await store.validate(csrfToken, { rotateOnUse: true });
if (!validation.valid && validation.reason === 'EXPIRED') {
  throw new PSCCSRFError(validation.reason, { expired: validation.expired });
}
store.dispose();

const check = createCSRFMiddleware({ store, headerName: 'x-xsrf' });
const checked = await check({ headers: { 'x-xsrf': csrfToken } });
if (!checked.valid) console.warn(checked.reason);

const limiter = new RateLimiter({
  global: { maxRequests: 1000, windowMs: 60000 },
  store: new MemoryRateLimitStore({ cleanupInterval: 30000 }),
  identify: (context) => String(context.userId ?? context.ip ?? 'anonymous')
});
const limit: RateLimitResult = await limiter.check({ actionId: 'Cart$add', ip: '10.0.0.1' });
if (!limit.allowed) {
  throw new PSCRateLimitError('Too many requests', { retryAfter: limit.retryAfter, limit: limit.limit });
}
limiter.dispose();

declare const redis: {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<string>;
  setEx(key: string, seconds: number, value: string): Promise<string>;
  del(...keys: string[]): Promise<number>;
  keys(pattern: string): Promise<string[]>;
};
const shared = createRateLimitMiddleware({ store: new RedisRateLimitStore(redis, { prefix: 'app:rl:' }) });
void shared({ userId: 42 });

// @ts-expect-error a rate limit needs its window
new RateLimiter({ perUser: { maxRequests: 10 } });

// --- Prop security and errors ------------------------------------------------

const props = { title: '<script>alert(1)</script>', apiKey: 'secret' };
const security = validatePropSecurity(props, 'Card', { throwOnSecrets: false });
const safeTitle: string = security.sanitized.title;
void safeTitle;
for (const warning of security.warnings) {
  if (warning.type === 'env-var') console.warn(warning.variable, warning.platform);
  else console.warn(warning.path, warning.pattern);
}

const serialization = validatePropSerialization({ onClick: () => {} }, 'Card');
if (!serialization.valid) {
  const first = serialization.errors[0];
  const error = new PSCSerializationError('Cannot serialize props', { path: first.path, type: first.type, errors: serialization.errors });
  const isRuntimeError: boolean = error instanceof RuntimeError;
  void isRuntimeError;
}

const maxDepth: 20 = PROP_SIZE_LIMITS.MAX_DEPTH;
void maxDepth;

try {
  await executeServerAction('missing', []);
} catch (error) {
  if (PSCRateLimitError.isRateLimitError(error)) {
    void error.retryAfter;
  } else {
    const safe = sanitizeError(error as Error, { mode: 'production', includeStack: false });
    const message: string = safe.message;
    void message;
  }
}
const fieldErrors: Record<string, string> = sanitizeValidationErrors({ email: 'Invalid <b>email</b>' });
void fieldErrors;

// --- Default export ----------------------------------------------------------

const node = await psc.reconstructNode(tree, { clientComponents: { Button: () => document.createElement('button') } });
void node;
psc.componentRegistry.clear();
