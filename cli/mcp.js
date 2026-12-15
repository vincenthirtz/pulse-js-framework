/**
 * Pulse CLI - MCP server
 *
 * `pulse mcp` starts a Model Context Protocol server on stdio, so AI coding
 * assistants can compile, lint, format and scaffold Pulse code, and read the
 * framework documentation, with the version of Pulse installed in the project.
 *
 * Zero dependencies: JSON-RPC 2.0 messages, one per line, on stdin/stdout.
 * Nothing but protocol messages is written to stdout; logs go to stderr.
 *
 * Setup (Claude Code): claude mcp add pulse -- npx pulse mcp
 * Other clients:       { "mcpServers": { "pulse": { "command": "npx", "args": ["pulse", "mcp"] } } }
 *
 * @module pulse-js-framework/cli/mcp
 */

import { readFileSync, existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { formatWithOptions } from 'node:util';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PACKAGE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Protocol revisions this server speaks, newest first */
export const MCP_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

const JSONRPC_PARSE_ERROR = -32700;
const JSONRPC_INVALID_REQUEST = -32600;
const JSONRPC_METHOD_NOT_FOUND = -32601;
const JSONRPC_INVALID_PARAMS = -32602;
const JSONRPC_INTERNAL_ERROR = -32603;
const MCP_RESOURCE_NOT_FOUND = -32002;

/** Largest source accepted by the code tools (characters) */
const MAX_SOURCE_LENGTH = 1_000_000;

const INSTRUCTIONS = `Pulse is a zero-dependency reactive JavaScript framework (signals called pulses, el() DOM builder with CSS selectors, .pulse single-file components compiled to JavaScript).
Before writing Pulse code, search the docs (pulse_docs_search) or look up an export (pulse_api) instead of guessing APIs or import paths.
Check generated .pulse code with pulse_compile and pulse_lint, and tidy it with pulse_format. pulse_scaffold returns starter files without writing them.`;

class InvalidParams extends Error {}

function readPackage() {
  return JSON.parse(readFileSync(join(PACKAGE_ROOT, 'package.json'), 'utf8'));
}

function requireString(args, key, { optional = false, max = MAX_SOURCE_LENGTH } = {}) {
  const value = args[key];
  if (value === undefined && optional) return undefined;
  if (typeof value !== 'string') throw new InvalidParams(`"${key}" must be a string`);
  if (value.length > max) throw new InvalidParams(`"${key}" is too long (${value.length} > ${max} characters)`);
  return value;
}

// =============================================================================
// Documentation (llms-full.txt)
// =============================================================================

/**
 * Split llms-full.txt into topics and heading sections.
 * @param {string} text
 * @returns {{ topics: Array<{id: string, title: string, content: string}>, sections: Array<{topic: string, heading: string, text: string}> }}
 */
export function parseDocs(text) {
  const topics = [];
  const marker = /^<!-- topic: ([\w-]+) \| (.+) -->$/;
  let current = null;
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const match = marker.exec(line);
    if (match) {
      current = { id: match[1], title: match[2], lines: [] };
      topics.push(current);
    } else if (current) {
      current.lines.push(line);
    }
  }

  const sections = [];
  for (const topic of topics) {
    topic.content = topic.lines.join('\n').trim();
    delete topic.lines;
    let section = { topic: topic.id, heading: topic.title, lines: [] };
    let inFence = false;
    for (const line of topic.content.split('\n')) {
      if (/^(```|~~~)/.test(line)) inFence = !inFence;
      const heading = !inFence && /^#{1,4} +(.+)$/.exec(line);
      if (heading) {
        if (section.lines.some(l => l.trim())) sections.push(section);
        section = { topic: topic.id, heading: heading[1].trim(), lines: [] };
      }
      section.lines.push(line);
    }
    if (section.lines.some(l => l.trim())) sections.push(section);
  }
  for (const section of sections) {
    section.text = section.lines.join('\n').trim();
    delete section.lines;
  }
  return { topics, sections };
}

function tokenize(text) {
  return text.toLowerCase().match(/[a-z0-9_$@.-]+/g) || [];
}

/**
 * Rank sections for a query: words in headings weigh more than in the body.
 * @returns {Array<{topic: string, heading: string, text: string, score: number}>}
 */
export function searchDocs(sections, query, limit = 5) {
  const terms = [...new Set(tokenize(query).map(t => t.replace(/^[.@]+|[.]+$/g, '')).filter(t => t.length > 1))];
  if (terms.length === 0) return [];
  const results = [];
  for (const section of sections) {
    const heading = section.heading.toLowerCase();
    const body = section.text.toLowerCase();
    let score = 0;
    let matched = 0;
    for (const term of terms) {
      const inHeading = heading.includes(term);
      let count = 0;
      for (let i = body.indexOf(term); i !== -1 && count < 20; i = body.indexOf(term, i + term.length)) count++;
      if (inHeading || count > 0) matched++;
      score += (inHeading ? 10 : 0) + Math.min(count, 20);
    }
    if (matched === 0) continue;
    // Sections matching every term first
    score *= matched / terms.length;
    results.push({ ...section, score });
  }
  return results.sort((a, b) => b.score - a.score).slice(0, limit);
}

function truncate(text, max) {
  return text.length > max ? `${text.slice(0, max)}\n\n[... truncated, read the whole topic with pulse_docs_topic]` : text;
}

// =============================================================================
// Server
// =============================================================================

/**
 * Create the MCP request handler (transport independent).
 *
 * @param {Object} [options]
 * @param {string} [options.docsPath] - llms-full.txt to serve (default: the package's)
 * @returns {{ handle: function(Object): Promise<Object|null>, tools: Object[] }}
 */
export function createMcpServer(options = {}) {
  const pkg = readPackage();
  const docsPath = options.docsPath || join(PACKAGE_ROOT, 'llms-full.txt');
  let docs = null;
  let exportIndex = null;
  let protocolVersion = MCP_PROTOCOL_VERSIONS[0];

  const loadDocs = () => {
    if (!docs) {
      docs = existsSync(docsPath)
        ? parseDocs(readFileSync(docsPath, 'utf8'))
        : { topics: [], sections: [] };
    }
    return docs;
  };

  /** Import every JavaScript entry point of the package once: name -> import paths */
  const loadExports = async () => {
    if (exportIndex) return exportIndex;
    const index = new Map();
    for (const [subpath, target] of Object.entries(pkg.exports || {})) {
      const file = typeof target === 'string' ? target : target && (target.default || target.import);
      if (typeof file !== 'string' || !file.endsWith('.js')) continue;
      // Build tool plugins and server adapters pull optional peer dependencies
      if (!/^\.\/(runtime|compiler|core)(\/|$)|^\.$/.test(subpath)) continue;
      let module;
      try {
        module = await import(pathToFileURL(join(PACKAGE_ROOT, file)).href);
      } catch {
        continue;
      }
      const importPath = subpath === '.' ? pkg.name : `${pkg.name}/${subpath.slice(2)}`;
      for (const [name, value] of Object.entries(module)) {
        if (name === 'default') continue;
        if (!index.has(name)) index.set(name, { kind: typeof value, paths: [] });
        index.get(name).paths.push(importPath);
      }
    }
    exportIndex = index;
    return index;
  };

  const text = (value, structured, isError = false) => {
    const result = { content: [{ type: 'text', text: value }] };
    if (structured !== undefined) result.structuredContent = structured;
    if (isError) result.isError = true;
    return result;
  };

  const tools = [
    {
      name: 'pulse_compile',
      title: 'Compile a .pulse component',
      description: 'Compile .pulse source to JavaScript with the installed Pulse compiler. Returns the generated code, or errors with line and column.',
      inputSchema: {
        type: 'object',
        properties: {
          source: { type: 'string', description: '.pulse source code' },
          filename: { type: 'string', description: 'File name used in messages and source maps (default Component.pulse)' }
        },
        required: ['source']
      },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
      async run(args) {
        const source = requireString(args, 'source');
        const filename = requireString(args, 'filename', { optional: true, max: 260 }) || 'Component.pulse';
        const { compile } = await import('../compiler/index.js');
        const result = compile(source, { filename });
        if (result.success === false) {
          const errors = (result.errors || []).map(e => ({ message: e.message, line: e.line, column: e.column }));
          const lines = errors.map(e => `${filename}:${e.line ?? '?'}:${e.column ?? '?'} ${e.message}`);
          return text(`Compilation failed:\n${lines.join('\n')}`, { success: false, errors }, true);
        }
        const warnings = (result.warnings || []).map(w => (typeof w === 'string' ? w : w.message));
        return text(result.code, { success: true, code: result.code, warnings });
      }
    },
    {
      name: 'pulse_lint',
      title: 'Lint a .pulse component',
      description: 'Check .pulse source for errors, undefined references, unused state, accessibility and style issues, like `pulse lint`.',
      inputSchema: {
        type: 'object',
        properties: { source: { type: 'string', description: '.pulse source code' } },
        required: ['source']
      },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
      async run(args) {
        const source = requireString(args, 'source');
        const { parse } = await import('../compiler/index.js');
        const { SemanticAnalyzer } = await import('./lint.js');
        let diagnostics;
        try {
          diagnostics = new SemanticAnalyzer(parse(source), source).analyze();
        } catch (err) {
          diagnostics = [{ severity: 'error', code: 'syntax-error', message: err.message, line: err.line || 1, column: err.column || 1 }];
        }
        const list = diagnostics.map(d => ({
          severity: d.severity, code: d.code, message: d.message, line: d.line, column: d.column
        }));
        const errorCount = list.filter(d => d.severity === 'error').length;
        const body = list.length === 0
          ? 'No problems found.'
          : list.map(d => `${d.line}:${d.column} ${d.severity} ${d.message} (${d.code})`).join('\n');
        return text(body, { errorCount, diagnostics: list });
      }
    },
    {
      name: 'pulse_format',
      title: 'Format a .pulse component',
      description: 'Format .pulse source the way `pulse format` does.',
      inputSchema: {
        type: 'object',
        properties: {
          source: { type: 'string', description: '.pulse source code' },
          indentSize: { type: 'integer', minimum: 1, maximum: 8, description: 'Spaces per indent level (default 2)' }
        },
        required: ['source']
      },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
      async run(args) {
        const source = requireString(args, 'source');
        const { parse } = await import('../compiler/index.js');
        const { PulseFormatter } = await import('./format.js');
        let ast;
        try {
          ast = parse(source);
        } catch (err) {
          return text(`Cannot format, the source does not parse: ${err.message}`, undefined, true);
        }
        const formatOptions = Number.isInteger(args.indentSize) ? { indentSize: args.indentSize } : {};
        return text(new PulseFormatter(ast, formatOptions).format());
      }
    },
    {
      name: 'pulse_scaffold',
      title: 'Generate a starter file',
      description: 'Generate the content of a new Pulse file (component, page, layout, store, hook, service, context or test), as `pulse scaffold` would. Nothing is written to disk.',
      inputSchema: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['component', 'page', 'layout', 'store', 'hook', 'service', 'context', 'test'] },
          name: { type: 'string', description: 'Name, e.g. UserCard or useAuth' },
          props: { type: 'boolean', description: 'Include a props block (components)' },
          state: { type: 'boolean', description: 'Include a state block (default true)' },
          style: { type: 'boolean', description: 'Include a style block (default true)' }
        },
        required: ['type', 'name']
      },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
      async run(args) {
        const type = requireString(args, 'type', { max: 20 });
        const name = requireString(args, 'name', { max: 100 });
        if (!/^[A-Za-z][\w-]*$/.test(name)) throw new InvalidParams('"name" must start with a letter and contain only letters, digits, "-" and "_"');
        const { generateScaffold, SCAFFOLD_TYPES } = await import('./scaffold.js');
        if (!Object.prototype.hasOwnProperty.call(SCAFFOLD_TYPES, type)) {
          throw new InvalidParams(`"type" must be one of ${Object.keys(SCAFFOLD_TYPES).join(', ')}`);
        }
        const file = generateScaffold(type, name, { withProps: args.props === true, withState: args.state !== false, withStyle: args.style !== false });
        return text(`// ${file.path}\n${file.content}`, file);
      }
    },
    {
      name: 'pulse_docs_search',
      title: 'Search the Pulse documentation',
      description: 'Search the Pulse API reference and guides. Returns the best matching sections with their topic.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Words to look for, e.g. "router guards" or "createResource"' },
          limit: { type: 'integer', minimum: 1, maximum: 20, description: 'Sections to return (default 5)' }
        },
        required: ['query']
      },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
      async run(args) {
        const query = requireString(args, 'query', { max: 500 });
        const limit = Number.isInteger(args.limit) ? Math.min(Math.max(args.limit, 1), 20) : 5;
        const results = searchDocs(loadDocs().sections, query, limit);
        if (results.length === 0) return text(`No documentation matches "${query}".`, { results: [] });
        const body = results
          .map(r => `## ${r.heading} (topic: ${r.topic})\n\n${truncate(r.text, 4000)}`)
          .join('\n\n---\n\n');
        return text(body, { results: results.map(r => ({ topic: r.topic, heading: r.heading })) });
      }
    },
    {
      name: 'pulse_docs_topic',
      title: 'Read a documentation topic',
      description: 'Read a whole Pulse documentation topic. Call without a topic to list them.',
      inputSchema: {
        type: 'object',
        properties: { topic: { type: 'string', description: 'Topic id, e.g. api-core or dsl-reference' } }
      },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
      async run(args) {
        const { topics } = loadDocs();
        const id = requireString(args, 'topic', { optional: true, max: 100 });
        const list = topics.map(t => ({ id: t.id, title: t.title }));
        if (!id) return text(list.map(t => `${t.id}: ${t.title}`).join('\n'), { topics: list });
        const topic = topics.find(t => t.id === id);
        if (!topic) {
          return text(`Unknown topic "${id}". Topics: ${list.map(t => t.id).join(', ')}`, { topics: list }, true);
        }
        return text(topic.content);
      }
    },
    {
      name: 'pulse_api',
      title: 'Look up a Pulse export',
      description: 'Find where an API is exported (its import paths) and the documentation that mentions it, e.g. "createRouter" or "useForm".',
      inputSchema: {
        type: 'object',
        properties: { name: { type: 'string', description: 'Exported name' } },
        required: ['name']
      },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
      async run(args) {
        const name = requireString(args, 'name', { max: 100 });
        const index = await loadExports();
        const entry = index.get(name);
        const mentions = loadDocs().sections
          .filter(s => new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(s.text))
          .map(s => ({ ...s, score: (s.heading.includes(name) ? 100 : 0) + (s.text.includes(`${name}(`) ? 10 : 0) }))
          .sort((a, b) => b.score - a.score)
          .slice(0, 3);
        if (!entry && mentions.length === 0) {
          const close = [...index.keys()].filter(key => key.toLowerCase().includes(name.toLowerCase())).slice(0, 10);
          return text(`"${name}" is not exported by Pulse.${close.length ? ` Similar exports: ${close.join(', ')}` : ''}`, { found: false, similar: close }, true);
        }
        const imports = entry ? entry.paths : [];
        const header = entry
          ? `${name} (${entry.kind}) is exported by:\n${imports.map(p => `- import { ${name} } from '${p}';`).join('\n')}`
          : `${name} is not a runtime export, but the documentation mentions it.`;
        const body = mentions.map(s => `## ${s.heading} (topic: ${s.topic})\n\n${truncate(s.text, 3000)}`).join('\n\n---\n\n');
        return text(`${header}${body ? `\n\n${body}` : ''}`, {
          found: Boolean(entry), name, kind: entry ? entry.kind : null, imports,
          docs: mentions.map(s => ({ topic: s.topic, heading: s.heading }))
        });
      }
    }
  ];

  const toolList = tools.map(({ run, ...definition }) => definition);

  const prompts = [
    {
      name: 'pulse-component',
      title: 'Write a Pulse component',
      description: 'Write a .pulse component from a description, checked with the compiler and linter.',
      arguments: [{ name: 'description', description: 'What the component does', required: true }]
    }
  ];

  const handlers = {
    initialize(params) {
      const requested = params && params.protocolVersion;
      protocolVersion = MCP_PROTOCOL_VERSIONS.includes(requested) ? requested : MCP_PROTOCOL_VERSIONS[0];
      return {
        protocolVersion,
        capabilities: {
          tools: { listChanged: false },
          resources: { listChanged: false, subscribe: false },
          prompts: { listChanged: false }
        },
        serverInfo: { name: 'pulse', title: 'Pulse Framework', version: pkg.version },
        instructions: INSTRUCTIONS
      };
    },
    ping: () => ({}),
    'tools/list': () => ({ tools: toolList }),
    async 'tools/call'(params) {
      const tool = tools.find(t => t.name === (params && params.name));
      if (!tool) throw new InvalidParams(`Unknown tool: ${params && params.name}`);
      const args = (params && params.arguments) || {};
      if (typeof args !== 'object' || Array.isArray(args)) throw new InvalidParams('"arguments" must be an object');
      try {
        return await tool.run(args);
      } catch (err) {
        if (err instanceof InvalidParams) return text(`Invalid arguments: ${err.message}`, undefined, true);
        return text(`${tool.name} failed: ${err.message}`, undefined, true);
      }
    },
    'resources/list'() {
      const resources = [
        { uri: 'pulse://docs/llms-full.txt', name: 'llms-full.txt', title: 'Pulse documentation (all topics)', mimeType: 'text/markdown' },
        ...loadDocs().topics.map(t => ({ uri: `pulse://docs/${t.id}`, name: t.id, title: t.title, mimeType: 'text/markdown' }))
      ];
      return { resources };
    },
    'resources/templates/list': () => ({ resourceTemplates: [] }),
    'resources/read'(params) {
      const uri = params && params.uri;
      if (typeof uri !== 'string') throw new InvalidParams('"uri" must be a string');
      if (uri === 'pulse://docs/llms-full.txt' && existsSync(docsPath)) {
        return { contents: [{ uri, mimeType: 'text/markdown', text: readFileSync(docsPath, 'utf8') }] };
      }
      const topic = uri.startsWith('pulse://docs/') && loadDocs().topics.find(t => `pulse://docs/${t.id}` === uri);
      if (!topic) {
        const error = new Error(`Resource not found: ${uri}`);
        error.code = MCP_RESOURCE_NOT_FOUND;
        throw error;
      }
      return { contents: [{ uri, mimeType: 'text/markdown', text: topic.content }] };
    },
    'prompts/list': () => ({ prompts }),
    'prompts/get'(params) {
      if (!params || params.name !== 'pulse-component') throw new InvalidParams(`Unknown prompt: ${params && params.name}`);
      const description = params.arguments && params.arguments.description;
      if (typeof description !== 'string' || !description.trim()) throw new InvalidParams('The "description" argument is required');
      return {
        description: 'Write a Pulse component',
        messages: [{
          role: 'user',
          content: {
            type: 'text',
            text: `Write a Pulse single-file component (.pulse) that does the following: ${description}\n\n` +
              'First read the DSL with pulse_docs_topic { "topic": "dsl-reference" }, and use pulse_api for any runtime function you import. ' +
              'Then check the component with pulse_compile and pulse_lint, fix every error, run pulse_format, and give the final file.'
          }
        }]
      };
    }
  };

  /**
   * Handle one JSON-RPC message.
   * @param {Object} message
   * @returns {Promise<Object|null>} The response, or null for notifications
   */
  async function handle(message) {
    if (!message || typeof message !== 'object' || Array.isArray(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
      // Responses from the client (we send no requests) are ignored
      if (message && typeof message === 'object' && !('method' in message) && ('result' in message || 'error' in message)) return null;
      return { jsonrpc: '2.0', id: message && message.id !== undefined ? message.id : null, error: { code: JSONRPC_INVALID_REQUEST, message: 'Invalid request' } };
    }
    const isNotification = !('id' in message);
    const handler = Object.prototype.hasOwnProperty.call(handlers, message.method) ? handlers[message.method] : null;
    if (isNotification) return null;
    if (!handler) {
      return { jsonrpc: '2.0', id: message.id, error: { code: JSONRPC_METHOD_NOT_FOUND, message: `Method not found: ${message.method}` } };
    }
    try {
      const result = await handler(message.params);
      return { jsonrpc: '2.0', id: message.id, result };
    } catch (err) {
      const code = err instanceof InvalidParams ? JSONRPC_INVALID_PARAMS : (err.code === MCP_RESOURCE_NOT_FOUND ? MCP_RESOURCE_NOT_FOUND : JSONRPC_INTERNAL_ERROR);
      return { jsonrpc: '2.0', id: message.id, error: { code, message: err.message } };
    }
  }

  return { handle, tools: toolList, get protocolVersion() { return protocolVersion; } };
}

/**
 * Serve MCP over newline-delimited JSON streams.
 * @param {Object} [options]
 * @param {NodeJS.ReadableStream} [options.input=process.stdin]
 * @param {NodeJS.WritableStream} [options.output=process.stdout]
 * @returns {Promise<void>} Resolves when the input ends and every response is written
 */
export function serveMcp(options = {}) {
  const { input = process.stdin, output = process.stdout, ...serverOptions } = options;
  const server = createMcpServer(serverOptions);
  const send = message => output.write(`${JSON.stringify(message)}\n`);
  const inFlight = new Set();

  const dispatch = async line => {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      send({ jsonrpc: '2.0', id: null, error: { code: JSONRPC_PARSE_ERROR, message: 'Parse error' } });
      return;
    }
    if (Array.isArray(message)) {
      // JSON-RPC batch (protocol 2025-03-26)
      const responses = (await Promise.all(message.map(m => server.handle(m)))).filter(Boolean);
      if (responses.length > 0) send(responses);
      return;
    }
    const response = await server.handle(message);
    if (response) send(response);
  };

  return new Promise(resolve => {
    const lines = createInterface({ input, crlfDelay: Infinity });
    lines.on('line', line => {
      const task = dispatch(line).catch(err => process.stderr.write(`[pulse mcp] ${err.stack || err.message}\n`));
      inFlight.add(task);
      task.finally(() => inFlight.delete(task));
    });
    lines.on('close', async () => {
      await Promise.all(inFlight);
      resolve();
    });
  });
}

/**
 * `pulse mcp` command
 * @param {string[]} args
 */
export async function runMcp(args = []) {
  if (args.includes('--list-tools')) {
    for (const tool of createMcpServer().tools) process.stdout.write(`${tool.name.padEnd(20)} ${tool.description}\n`);
    return;
  }
  process.stderr.write(`[pulse mcp] Pulse ${readPackage().version} MCP server on stdio\n`);
  // stdout carries protocol messages only: send any console output to stderr
  const toStderr = (...values) => process.stderr.write(`${formatWithOptions({ colors: false }, ...values)}\n`);
  console.log = console.info = console.debug = toStderr;
  await serveMcp();
}

export default { createMcpServer, serveMcp, runMcp, parseDocs, searchDocs, MCP_PROTOCOL_VERSIONS };
