/**
 * Pulse Server Components - HTTP helpers shared by the server middlewares
 *
 * Runtime agnostic: Node.js, Deno, Bun and edge runtimes (where `process`
 * may not exist).
 *
 * @module pulse-js-framework/runtime/server-components/utils/http
 */

/**
 * Read an environment variable, undefined where there is no `process`
 * (browsers, Cloudflare Workers without nodejs_compat).
 * @param {string} name - Variable name
 * @returns {string|undefined}
 */
export function readEnv(name) {
  return typeof process !== 'undefined' ? process.env?.[name] : undefined;
}

/**
 * Whether NODE_ENV is 'production'
 * @returns {boolean}
 */
export function isProductionEnv() {
  return readEnv('NODE_ENV') === 'production';
}

/**
 * Serialize a Set-Cookie header value.
 * @param {string} name - Cookie name
 * @param {string} value - Cookie value (URI-encoded here)
 * @param {Object} [options]
 * @param {number} [options.maxAge] - Lifetime in milliseconds
 * @param {boolean} [options.secure=false] - Secure attribute
 * @param {boolean} [options.httpOnly=false] - HttpOnly attribute
 * @param {'Strict'|'Lax'|'None'} [options.sameSite='Strict'] - SameSite attribute
 * @param {string} [options.path='/'] - Path attribute
 * @returns {string}
 */
export function serializeCookie(name, value, options = {}) {
  const { maxAge, secure = false, httpOnly = false, sameSite = 'Strict', path = '/' } = options;
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`];
  if (typeof maxAge === 'number') parts.push(`Max-Age=${Math.floor(maxAge / 1000)}`);
  if (sameSite) parts.push(`SameSite=${sameSite}`);
  if (secure) parts.push('Secure');
  if (httpOnly) parts.push('HttpOnly');
  return parts.join('; ');
}

/**
 * Set a cookie on a response, whatever the server:
 * - Express, Fastify with @fastify/cookie: `res.cookie(name, value, options)`
 * - objects with `setCookie(name, value, options)`
 * - Hono context: `c.header('Set-Cookie', value, { append: true })`
 * - Node.js ServerResponse, Fastify reply: `res.setHeader` / `reply.header('Set-Cookie', [...])`
 * - Web Response / Headers: `headers.append('Set-Cookie', value)`
 *
 * @param {Object} res - Response (or Hono context)
 * @param {string} name - Cookie name
 * @param {string} value - Cookie value
 * @param {Object} [options] - See serializeCookie (maxAge in milliseconds)
 * @returns {boolean} Whether the cookie could be set
 */
export function setResponseCookie(res, name, value, options = {}) {
  if (!res) return false;
  const { maxAge, secure = false, httpOnly = false, sameSite = 'Strict', path = '/' } = options;

  if (typeof res.cookie === 'function') {
    res.cookie(name, value, { maxAge, secure, httpOnly, sameSite: sameSite.toLowerCase(), path });
    return true;
  }
  if (typeof res.setCookie === 'function') {
    res.setCookie(name, value, { maxAge: typeof maxAge === 'number' ? Math.floor(maxAge / 1000) : undefined, secure, httpOnly, sameSite, path });
    return true;
  }

  const header = serializeCookie(name, value, { maxAge, secure, httpOnly, sameSite, path });

  // Hono context (c.header and c.req)
  if (typeof res.header === 'function' && res.req) {
    res.header('Set-Cookie', header, { append: true });
    return true;
  }
  // Node.js ServerResponse, Fastify reply without @fastify/cookie
  const setHeader = typeof res.setHeader === 'function' ? 'setHeader' : typeof res.header === 'function' ? 'header' : null;
  if (setHeader) {
    const existing = typeof res.getHeader === 'function' ? res.getHeader('Set-Cookie') : undefined;
    const values = existing == null ? [] : Array.isArray(existing) ? existing : [String(existing)];
    res[setHeader]('Set-Cookie', [...values, header]);
    return true;
  }
  // Web Response or Headers
  const headers = typeof res.append === 'function' ? res : res.headers;
  if (headers && typeof headers.append === 'function') {
    headers.append('Set-Cookie', header);
    return true;
  }
  return false;
}
