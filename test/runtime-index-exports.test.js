/**
 * The runtime entry point re-exports every module with `export *`. A name
 * exported by two of those modules is ambiguous: it is silently left out, and
 * importing it throws "conflicting star exports". Every name must survive.
 */

import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const indexUrl = new URL('../runtime/index.js', import.meta.url);

test('every name of the re-exported runtime modules is exported by the runtime entry', async () => {
  const source = readFileSync(fileURLToPath(indexUrl), 'utf8');
  const modules = [...source.matchAll(/^export \* from '(\.\/[\w-]+\.js)';/gm)].map(m => m[1]);
  assert.ok(modules.length > 20, 'the runtime index re-exports its modules');

  const runtime = await import(indexUrl.href);
  const missing = [];
  for (const path of modules) {
    const module = await import(new URL(path, indexUrl).href);
    for (const name of Object.keys(module)) {
      if (name !== 'default' && !(name in runtime)) missing.push(`${name} (${path})`);
    }
  }
  assert.deepStrictEqual(missing, []);
});

test('ambiguous names resolve to the public API', async () => {
  const runtime = await import(indexUrl.href);
  const context = await import('../runtime/context.js');
  const pulse = await import('../runtime/pulse.js');
  assert.strictEqual(runtime.createContext, context.createContext);
  assert.strictEqual(runtime.setSSRMode, pulse.setSSRMode);

  const root = await import('../index.js');
  assert.strictEqual(root.createContext, context.createContext);
});
