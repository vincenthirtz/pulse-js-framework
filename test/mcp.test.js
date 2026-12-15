/**
 * AI-native tooling: `pulse mcp` server and generated llms.txt files.
 */

import { describe, test, after } from 'node:test';
import assert from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { PassThrough } from 'node:stream';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '../compiler/index.js';
import { createMcpServer, serveMcp, parseDocs, searchDocs, MCP_PROTOCOL_VERSIONS } from '../cli/mcp.js';
import { buildLlms, staleLlmsFiles, LLMS_TOPICS } from '../scripts/gen-llms.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const DOCS_FIXTURE = `# Pulse - full documentation

> Summary

<!-- topic: api-core | Core API -->

# API Reference: Core

## pulse

\`pulse(value)\` creates a reactive value. Read it with get().

\`\`\`js
# not a heading inside a code fence
const count = pulse(0);
\`\`\`

## effect

\`effect(fn)\` runs fn again when the pulses it read change.

<!-- topic: router | Router -->

# Router

## Guards

Navigation guards run before each route change: beforeEach, router guards.
`;

let nextId = 1;
async function call(server, method, params) {
  return server.handle({ jsonrpc: '2.0', id: nextId++, method, params });
}
async function callTool(server, name, args) {
  const response = await call(server, 'tools/call', { name, arguments: args });
  assert.ok(response.result, JSON.stringify(response));
  return response.result;
}

describe('documentation index', () => {
  test('parseDocs splits topics and heading sections, ignoring fenced code', () => {
    const { topics, sections } = parseDocs(DOCS_FIXTURE.replace(/\n/g, '\r\n'));
    assert.deepStrictEqual(topics.map(t => [t.id, t.title]), [['api-core', 'Core API'], ['router', 'Router']]);
    assert.ok(topics[0].content.startsWith('# API Reference: Core'));
    assert.deepStrictEqual(sections.map(s => `${s.topic}/${s.heading}`), [
      'api-core/API Reference: Core', 'api-core/pulse', 'api-core/effect', 'router/Router', 'router/Guards'
    ]);
    assert.ok(sections[1].text.includes('# not a heading inside a code fence'));
  });

  test('searchDocs ranks heading matches and sections matching every term', () => {
    const { sections } = parseDocs(DOCS_FIXTURE);
    assert.strictEqual(searchDocs(sections, 'effect')[0].heading, 'effect');
    assert.strictEqual(searchDocs(sections, 'router guards')[0].heading, 'Guards');
    assert.deepStrictEqual(searchDocs(sections, '  ? '), []);
    assert.deepStrictEqual(searchDocs(sections, 'zzzz'), []);
    assert.strictEqual(searchDocs(sections, 'pulse', 1).length, 1);
  });
});

describe('MCP server', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pulse-mcp-'));
  const docsPath = join(dir, 'llms-full.txt');
  writeFileSync(docsPath, DOCS_FIXTURE);
  after(() => rmSync(dir, { recursive: true, force: true }));

  test('negotiates the protocol version and describes itself', async () => {
    const server = createMcpServer({ docsPath });
    const { result } = await call(server, 'initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
    assert.strictEqual(result.protocolVersion, '2025-03-26');
    assert.strictEqual(result.serverInfo.name, 'pulse');
    assert.strictEqual(result.serverInfo.version, JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version);
    assert.deepStrictEqual(Object.keys(result.capabilities).sort(), ['prompts', 'resources', 'tools']);
    assert.match(result.instructions, /pulse_docs_search/);

    const future = await call(createMcpServer({ docsPath }), 'initialize', { protocolVersion: '2099-01-01' });
    assert.strictEqual(future.result.protocolVersion, MCP_PROTOCOL_VERSIONS[0]);
    assert.deepStrictEqual((await call(server, 'ping')).result, {});
  });

  test('lists read-only tools with JSON Schema inputs', async () => {
    const { result } = await call(createMcpServer({ docsPath }), 'tools/list');
    assert.deepStrictEqual(result.tools.map(t => t.name), [
      'pulse_compile', 'pulse_lint', 'pulse_format', 'pulse_scaffold', 'pulse_docs_search', 'pulse_docs_topic', 'pulse_api'
    ]);
    for (const tool of result.tools) {
      assert.strictEqual(tool.inputSchema.type, 'object', tool.name);
      assert.strictEqual(tool.annotations.readOnlyHint, true, tool.name);
      assert.ok(tool.description.length > 20, tool.name);
      assert.strictEqual('run' in tool, false);
    }
  });

  test('pulse_compile returns code, or errors with positions', async () => {
    const server = createMcpServer({ docsPath });
    const ok = await callTool(server, 'pulse_compile', { source: '@page Hello\nstate {\n  n: 1\n}\nview {\n  button @click(n++) "n = {n}"\n}' });
    assert.strictEqual(ok.isError, undefined);
    assert.strictEqual(ok.structuredContent.success, true);
    assert.match(ok.content[0].text, /export const Hello/);

    const failed = await callTool(server, 'pulse_compile', { source: '@page Broken\nview {\n  div {\n', filename: 'Broken.pulse' });
    assert.strictEqual(failed.isError, true);
    assert.strictEqual(failed.structuredContent.success, false);
    assert.ok(failed.structuredContent.errors[0].line >= 1);
    assert.match(failed.content[0].text, /^Compilation failed:\nBroken\.pulse:\d+:\d+ /);
  });

  test('pulse_lint reports diagnostics', async () => {
    const server = createMcpServer({ docsPath });
    const bad = await callTool(server, 'pulse_lint', { source: '@page Bad\nview {\n  button @click(missing()) "Go"\n}' });
    assert.ok(bad.structuredContent.errorCount >= 1, JSON.stringify(bad.structuredContent));
    assert.ok(bad.structuredContent.diagnostics.some(d => d.code === 'undefined-reference'), JSON.stringify(bad.structuredContent));

    const syntax = await callTool(server, 'pulse_lint', { source: '@page X\nview { div {' });
    assert.strictEqual(syntax.structuredContent.diagnostics[0].code, 'syntax-error');
  });

  test('pulse_format formats, and reports sources that do not parse', async () => {
    const server = createMcpServer({ docsPath });
    const formatted = await callTool(server, 'pulse_format', { source: '@page T\nstate{count:0}\nview{div{span"Hi"}}', indentSize: 4 });
    assert.match(formatted.content[0].text, /view \{\n {4}div \{\n {8}span "Hi"/);
    const broken = await callTool(server, 'pulse_format', { source: 'view {' });
    assert.strictEqual(broken.isError, true);
  });

  test('pulse_scaffold generates files without writing them', async () => {
    const server = createMcpServer({ docsPath });
    const file = await callTool(server, 'pulse_scaffold', { type: 'component', name: 'user-card', props: true });
    assert.strictEqual(file.structuredContent.path, 'src/components/UserCard.pulse');
    assert.match(file.structuredContent.content, /props \{/);
    assert.match(file.content[0].text, /^\/\/ src\/components\/UserCard\.pulse\n@page UserCard/);

    const store = await callTool(server, 'pulse_scaffold', { type: 'store', name: 'cart' });
    assert.strictEqual(store.structuredContent.path, 'src/stores/cart.js');

    for (const args of [{ type: 'widget', name: 'X' }, { type: 'component', name: '../evil' }, { type: 'toString', name: 'X' }, { type: 'page' }]) {
      const result = await callTool(server, 'pulse_scaffold', args);
      assert.strictEqual(result.isError, true, JSON.stringify(args));
      assert.match(result.content[0].text, /^Invalid arguments: /);
    }
  });

  test('every scaffold type generates valid code', async () => {
    const server = createMcpServer({ docsPath });
    for (const type of ['component', 'page', 'layout', 'store', 'hook', 'service', 'context', 'test']) {
      const { structuredContent: file, isError } = await callTool(server, 'pulse_scaffold', { type, name: 'user-card', props: true });
      assert.strictEqual(isError, undefined, type);
      if (file.path.endsWith('.pulse')) {
        assert.strictEqual(compile(file.content, { filename: 'X.pulse' }).success, true, type);
      } else {
        const path = join(dir, `${type}.mjs`);
        writeFileSync(path, file.content);
        const check = spawnSync(process.execPath, ['--check', path], { encoding: 'utf8' });
        assert.strictEqual(check.status, 0, `${type}: ${check.stderr}`);
      }
    }
  });

  test('pulse_docs_search and pulse_docs_topic read the documentation', async () => {
    const server = createMcpServer({ docsPath });
    const found = await callTool(server, 'pulse_docs_search', { query: 'effect', limit: 2 });
    assert.deepStrictEqual(found.structuredContent.results[0], { topic: 'api-core', heading: 'effect' });
    assert.match(found.content[0].text, /^## effect \(topic: api-core\)/);
    const none = await callTool(server, 'pulse_docs_search', { query: 'qwertyuiop' });
    assert.match(none.content[0].text, /No documentation matches/);

    const list = await callTool(server, 'pulse_docs_topic', {});
    assert.deepStrictEqual(list.structuredContent.topics.map(t => t.id), ['api-core', 'router']);
    const topic = await callTool(server, 'pulse_docs_topic', { topic: 'router' });
    assert.match(topic.content[0].text, /^# Router/);
    const unknown = await callTool(server, 'pulse_docs_topic', { topic: 'nope' });
    assert.strictEqual(unknown.isError, true);
  });

  test('pulse_api finds import paths of an export', async () => {
    const server = createMcpServer({ docsPath });
    const router = await callTool(server, 'pulse_api', { name: 'createRouter' });
    assert.strictEqual(router.structuredContent.found, true);
    assert.strictEqual(router.structuredContent.kind, 'function');
    assert.ok(router.structuredContent.imports.includes('pulse-js-framework/runtime/router'), JSON.stringify(router.structuredContent));
    assert.match(router.content[0].text, /import \{ createRouter \} from 'pulse-js-framework\/runtime\/router';/);

    const documented = await callTool(server, 'pulse_api', { name: 'effect' });
    assert.ok(documented.structuredContent.docs.some(d => d.heading === 'effect'));

    const missing = await callTool(server, 'pulse_api', { name: 'createRoutr' });
    assert.strictEqual(missing.isError, true);
    const regex = await callTool(server, 'pulse_api', { name: '(.*' });
    assert.strictEqual(regex.isError, true);
  });

  test('serves documentation resources and a prompt', async () => {
    const server = createMcpServer({ docsPath });
    const { result: list } = await call(server, 'resources/list');
    assert.deepStrictEqual(list.resources.map(r => r.uri), ['pulse://docs/llms-full.txt', 'pulse://docs/api-core', 'pulse://docs/router']);
    const { result: read } = await call(server, 'resources/read', { uri: 'pulse://docs/router' });
    assert.strictEqual(read.contents[0].mimeType, 'text/markdown');
    assert.match(read.contents[0].text, /^# Router/);
    const { result: whole } = await call(server, 'resources/read', { uri: 'pulse://docs/llms-full.txt' });
    assert.strictEqual(whole.contents[0].text, DOCS_FIXTURE);
    const missing = await call(server, 'resources/read', { uri: 'file:///etc/passwd' });
    assert.strictEqual(missing.error.code, -32002);
    assert.deepStrictEqual((await call(server, 'resources/templates/list')).result, { resourceTemplates: [] });

    const { result: prompts } = await call(server, 'prompts/list');
    assert.deepStrictEqual(prompts.prompts.map(p => p.name), ['pulse-component']);
    const { result: prompt } = await call(server, 'prompts/get', { name: 'pulse-component', arguments: { description: 'a counter' } });
    assert.match(prompt.messages[0].content.text, /a counter/);
    assert.strictEqual((await call(server, 'prompts/get', { name: 'pulse-component', arguments: {} })).error.code, -32602);
  });

  test('answers JSON-RPC errors and ignores notifications', async () => {
    const server = createMcpServer({ docsPath });
    assert.strictEqual(await server.handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
    assert.strictEqual(await server.handle({ jsonrpc: '2.0', method: 'tools/list' }), null);
    assert.strictEqual(await server.handle({ jsonrpc: '2.0', id: 5, result: {} }), null);
    assert.strictEqual((await call(server, 'nope/nope')).error.code, -32601);
    assert.strictEqual((await call(server, 'constructor')).error.code, -32601);
    assert.strictEqual((await server.handle({ id: 3, method: 'ping' })).error.code, -32600);
    assert.strictEqual((await server.handle([1])).error.code, -32600);
    assert.strictEqual((await call(server, 'tools/call', { name: 'nope' })).error.code, -32602);
    assert.strictEqual((await call(server, 'tools/call', { name: 'pulse_lint', arguments: [] })).error.code, -32602);
    const wrongType = await callTool(server, 'pulse_compile', { source: 42 });
    assert.strictEqual(wrongType.isError, true);
    const tooLong = await callTool(server, 'pulse_compile', { source: 'x'.repeat(1_000_001) });
    assert.match(tooLong.content[0].text, /too long/);
  });

  test('serveMcp speaks newline-delimited JSON, with parse errors and batches', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    let written = '';
    output.on('data', chunk => { written += chunk; });
    const done = serveMcp({ input, output, docsPath });
    input.write('{"jsonrpc":"2.0","id":1,"method":"ping"}\n');
    input.write('not json\n\n');
    input.write('[{"jsonrpc":"2.0","id":2,"method":"ping"},{"jsonrpc":"2.0","method":"notifications/initialized"}]\r\n');
    input.end('{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"pulse_docs_topic","arguments":{"topic":"router"}}}');
    await done;
    const messages = written.trim().split('\n').map(line => JSON.parse(line));
    assert.strictEqual(messages.length, 4);
    const byId = id => messages.find(m => !Array.isArray(m) && m.id === id);
    assert.deepStrictEqual(byId(1).result, {});
    assert.strictEqual(byId(null).error.code, -32700);
    assert.deepStrictEqual(messages.find(Array.isArray), [{ jsonrpc: '2.0', id: 2, result: {} }]);
    assert.match(byId(3).result.content[0].text, /^# Router/);
  });

  test('`pulse mcp` serves over stdio and keeps stdout for protocol messages', { timeout: 30000 }, async () => {
    const child = spawn(process.execPath, [join(ROOT, 'cli', 'index.js'), 'mcp'], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    const exited = new Promise(resolve => child.on('close', resolve));
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } })}\n`);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'pulse_api', arguments: { name: 'pulse' } } })}\n`);
    child.stdin.end(`${JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'pulse_docs_search', arguments: { query: 'createRouter' } } })}\n`);
    const code = await exited;
    assert.strictEqual(code, 0, stderr);
    const messages = stdout.trim().split('\n').map(line => JSON.parse(line));
    assert.deepStrictEqual(messages.map(m => m.id).sort(), [1, 2, 3]);
    assert.strictEqual(messages.find(m => m.id === 1).result.protocolVersion, '2025-06-18');
    assert.ok(messages.find(m => m.id === 2).result.structuredContent.imports.includes('pulse-js-framework/runtime'));
    // The real documentation ships with the package
    assert.ok(messages.find(m => m.id === 3).result.structuredContent.results.length > 0);
    assert.match(stderr, /MCP server on stdio/);
  });
});

describe('llms.txt', () => {
  test('generated files are up to date (run node scripts/gen-llms.js)', () => {
    assert.deepStrictEqual(staleLlmsFiles(), []);
  });

  test('follows the llms.txt format and covers every topic', () => {
    const { index, full } = buildLlms();
    const lines = index.split('\n');
    assert.strictEqual(lines[0], '# Pulse');
    assert.match(lines[2], /^> /);
    assert.ok(index.includes('## Optional'));
    for (const topic of LLMS_TOPICS) {
      assert.ok(index.includes(`/${topic.id}.md): `), topic.id);
      assert.ok(full.includes(`<!-- topic: ${topic.id} | ${topic.title} -->`), topic.id);
    }
    assert.ok(!full.includes('Load this context file'), 'agent notes are removed');
    const { topics } = parseDocs(full);
    assert.deepStrictEqual(topics.map(t => t.id), LLMS_TOPICS.map(t => t.id));
    assert.ok(topics.every(t => t.content.length > 200));
  });

  test('ships with the package', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    assert.ok(pkg.files.includes('llms.txt'));
    assert.ok(pkg.files.includes('llms-full.txt'));
  });
});
