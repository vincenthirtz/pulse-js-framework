#!/usr/bin/env node
/**
 * Generate llms.txt and llms-full.txt (https://llmstxt.org) from the API
 * reference in .claude/context, for AI assistants and the `pulse mcp` server.
 *
 * Writes llms.txt and llms-full.txt at the package root (shipped on npm, read
 * by `pulse mcp`) and in docs/ (served at https://pulse-js.fr/llms.txt).
 *
 * Usage:
 *   node scripts/gen-llms.js           Write the files
 *   node scripts/gen-llms.js --check   Fail if a file is out of date
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONTEXT_DIR = join(ROOT, '.claude', 'context');
const SOURCE_URL = 'https://raw.githubusercontent.com/vincenthirtz/pulse-js-framework/main/.claude/context';
const SITE_URL = 'https://pulse-js.fr';

/** User-facing topics, in reading order (internal notes are left out) */
export const LLMS_TOPICS = [
  { id: 'getting-started', section: 'Start here', title: 'Getting started', description: 'Install, first app, testing tutorial' },
  { id: 'dsl-reference', section: 'Start here', title: '.pulse DSL', description: 'Single-file component syntax: blocks, directives, slots, islands, Web Components' },
  { id: 'export-map', section: 'Start here', title: 'Import paths', description: 'Every module and the path it is imported from' },
  { id: 'api-core', section: 'API', title: 'Core: reactivity and DOM', description: 'pulse, effect, computed, batch, interop, el, mount, list, when, model, staticNode' },
  { id: 'api-router-store', section: 'API', title: 'Router, store and context', description: 'createRouter, lazy, guards, view transitions, createStore, createContext' },
  { id: 'api-forms-async', section: 'API', title: 'Forms and async', description: 'useForm, validators, useAsync, useResource, createResource, Suspense, transitions' },
  { id: 'api-realtime', section: 'API', title: 'HTTP, WebSocket and GraphQL', description: 'createHttp, createWebSocket, createGraphQLClient, useQuery' },
  { id: 'api-ssr-server', section: 'API', title: 'SSR, islands and server components', description: 'renderToString, hydrate, hydrateIslands, streaming, Server Components, Server Actions' },
  { id: 'api-animation-persistence-sse', section: 'API', title: 'Animation, persistence, SSE and local-first', description: 'animate, withPersistence, createSSE, syncTabs, createOfflineQueue, optimistic' },
  { id: 'api-a11y-devtools', section: 'API', title: 'Accessibility and devtools', description: 'announce, trapFocus, ARIA widgets, validateA11y, time-travel devtools' },
  { id: 'api-utils', section: 'API', title: 'Utilities and errors', description: 'escapeHtml, sanitizeUrl, Logger, LRUCache, DOM adapters, errors, HMR, lite build' },
  { id: 'security', section: 'Guides', title: 'Security', description: 'XSS prevention, URL and CSS sanitization, safe attributes' },
  { id: 'performance-algorithms', section: 'Guides', title: 'Performance', description: 'Batching, computed, keyed lists (LIS), static subtree cloning' },
  { id: 'error-reference', section: 'Guides', title: 'Error codes', description: 'Compiler, runtime, lint, a11y and form error codes' },
  { id: 'cli-reference', section: 'Tooling', title: 'CLI', description: 'pulse create, dev, build, lint, format, scaffold, mcp and their flags' },
  { id: 'build-tools', section: 'Tooling', title: 'Build tools', description: 'Vite, Webpack, Rollup, ESBuild, Parcel and SWC plugins' },
  { id: 'css-preprocessors', section: 'Tooling', title: 'CSS preprocessors', description: 'SASS/SCSS, LESS and Stylus in style blocks' },
  { id: 'mobile-native', section: 'Tooling', title: 'Mobile', description: 'Android/iOS apps through the native bridge' }
];

const SUMMARY = 'Lightweight, zero-dependency reactive JavaScript framework: signal-based reactivity (pulses), ' +
  'declarative DOM with CSS selector syntax, a .pulse single-file component DSL compiled to JavaScript, ' +
  'SSR with islands, and built-in accessibility.';

const KEY_FACTS = `Key facts for writing Pulse code:

- Plain JavaScript ES modules (TypeScript declarations included); no virtual DOM, no runtime dependencies.
- Import from \`pulse-js-framework/runtime\` (core) or a module path such as \`pulse-js-framework/runtime/router\`.
- Reactivity: \`const count = pulse(0)\`; \`count.get()\` reads and tracks, \`count.peek()\` reads without tracking, \`count.set(v)\` / \`count.update(fn)\` write. \`effect(fn)\` re-runs when what it read changes, \`computed(fn)\` derives, \`batch(fn)\` groups writes.
- DOM: \`el('button.primary[type=submit]', { onclick: save }, 'Save')\` builds elements from CSS selectors; the optional attributes object comes first. Functions as children or attribute values are reactive: \`\` el('p', () => \`Count: \${count.get()}\`) \`\`. \`list(items, render, key)\`, \`when(cond, then, else)\`, \`model(input, pulse)\`, \`mount('#app', node)\`.
- .pulse files: \`@page Name\`, \`import X from './X.pulse'\`, \`props { }\`, \`state { }\`, \`actions { }\`, \`view { }\`, \`style { }\` (scoped). In views: \`button @click(count++) "Count: {count}"\`, \`@if (cond) { } @else { }\`, \`@for (item of items) key(item.id) { }\`, \`Child(prop=value)\`, \`slot "name"\`, \`@island(visible)\`.
- Accessibility is automatic (\`el('dialog')\` gets \`role\` and \`aria-modal\`); \`pulse lint\` checks a11y rules.
- AI tooling: \`npx pulse mcp\` starts an MCP server (compile, lint, format, scaffold, docs search, API lookup).`;

/**
 * Read a context file without the notes aimed at the repository's own agents.
 * @param {string} id
 * @returns {string}
 */
function readTopic(id) {
  const file = join(CONTEXT_DIR, `${id}.md`);
  const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  return text
    .split('\n')
    .filter(line => !/^>\s*Load this context file\b/.test(line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Build the llms.txt index and the llms-full.txt content.
 * @returns {{ index: string, full: string }}
 */
export function buildLlms() {
  const sections = [];
  for (const topic of LLMS_TOPICS) {
    let section = sections.find(s => s.name === topic.section);
    if (!section) {
      section = { name: topic.section, topics: [] };
      sections.push(section);
    }
    section.topics.push(topic);
  }

  const index = [
    '# Pulse',
    '',
    `> ${SUMMARY}`,
    '',
    KEY_FACTS,
    '',
    ...sections.flatMap(section => [
      `## ${section.name}`,
      '',
      ...section.topics.map(t => `- [${t.title}](${SOURCE_URL}/${t.id}.md): ${t.description}`),
      ''
    ]),
    '## Optional',
    '',
    `- [Full documentation in one file](${SITE_URL}/llms-full.txt): every topic above, concatenated`,
    `- [Documentation site](${SITE_URL}/): guides and interactive examples`,
    ''
  ].join('\n');

  const full = [
    '# Pulse - full documentation',
    '',
    `> ${SUMMARY}`,
    '',
    KEY_FACTS,
    '',
    'Generated from the framework reference by scripts/gen-llms.js. Each topic starts with a `<!-- topic: id | title -->` marker.',
    '',
    ...LLMS_TOPICS.flatMap(topic => [`<!-- topic: ${topic.id} | ${topic.title} -->`, '', readTopic(topic.id), '']),
  ].join('\n');

  return { index, full };
}

/** Output files and their content */
export function llmsOutputs() {
  const { index, full } = buildLlms();
  return [
    { path: join(ROOT, 'llms.txt'), content: index },
    { path: join(ROOT, 'llms-full.txt'), content: full },
    { path: join(ROOT, 'docs', 'llms.txt'), content: index },
    { path: join(ROOT, 'docs', 'llms-full.txt'), content: full }
  ];
}

/**
 * Files that are missing or differ from the generated content.
 * @returns {string[]}
 */
export function staleLlmsFiles() {
  return llmsOutputs()
    .filter(({ path, content }) => !existsSync(path) || readFileSync(path, 'utf8').replace(/\r\n/g, '\n') !== content)
    .map(({ path }) => path);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.includes('--check')) {
    const stale = staleLlmsFiles();
    if (stale.length > 0) {
      console.error(`Out of date: ${stale.join(', ')}\nRun: node scripts/gen-llms.js`);
      process.exit(1);
    }
    console.log('llms.txt files are up to date');
  } else {
    for (const { path, content } of llmsOutputs()) writeFileSync(path, content);
    console.log('Wrote llms.txt and llms-full.txt (package root and docs/)');
  }
}
