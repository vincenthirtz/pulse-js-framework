/**
 * Compiler correctness: regressions for bugs where the compiler accepted a
 * .pulse file or an option and produced wrong or invalid output.
 */

import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { compile } from '../compiler/index.js';
import { minifyJS } from '../compiler/minify.js';
import { parse, ASTNode, NodeType } from '../compiler/parser.js';
import { Transformer } from '../compiler/transformer.js';
import { transformModelTarget } from '../compiler/transformer/view.js';
import {
  preprocessStyles, preprocessStylesSync, compileLess, compileStylus, compileSass,
  isSassAvailable, isLessAvailable, isStylusAvailable, resetPreprocessorCaches
} from '../compiler/preprocessor.js';
import { pulse } from '../runtime/pulse.js';
import { model } from '../runtime/dom-binding.js';
import { setAdapter, resetAdapter, MockDOMAdapter } from '../runtime/dom-adapter.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

/** esbuild when installed (devDependency): parses and normalizes JavaScript */
let esbuild = null;
try {
  esbuild = require('esbuild');
} catch {
  // Syntax checks below are skipped without esbuild
}

/**
 * Compile a .pulse source, failing the test on compile errors
 * @param {string} source - .pulse source
 * @param {Object} [options] - compile() options
 * @returns {string} JavaScript
 */
function compileOk(source, options = {}) {
  const result = compile(source, { scopeStyles: false, ...options });
  assert.ok(result.success, JSON.stringify(result.errors));
  return result.code;
}

/**
 * Assert that code is valid JavaScript (module syntax)
 * @param {Object} t - Test context
 * @param {string} code - Code
 */
function assertValidJS(t, code) {
  if (!esbuild) return t.skip('esbuild is not installed');
  assert.doesNotThrow(() => esbuild.transformSync(code, { loader: 'js', format: 'esm' }));
}

function silenceWarnings(t) {
  const warn = console.warn;
  console.warn = () => {};
  t.after(() => { console.warn = warn; });
}

describe('action bodies', () => {
  test('statements on separate lines without semicolons stay separate', (t) => {
    const code = compileOk(`@page T
state {
  section: ''
  log: []
}
actions {
  select(id) {
    section = id
    announce(id + ' section')
    const time = \`\${Date.now()}\`
    log = [...log, { id, time }]
  }
  announce(message) {
    console.log(message)
  }
}
view {
  button @click(select('a')) "Go"
}`);
    assertValidJS(t, code);
    assert.match(code, /section\.set\(id\);/);
    assert.match(code, /log\.set\(\[\.\.\.log\.get\(\), \{ ?id, time ?\}\]\);/);
  });

  test('a state assignment nested in another one is rewritten once', (t) => {
    const code = compileOk(`@page T
state {
  users: []
  modal: null
}
actions {
  confirmDelete(user) {
    modal = {
      title: "Delete",
      onConfirm: () => {
        users = users.filter(u => u.id !== user.id)
      }
    }
  }
}
view {
  button @click(confirmDelete({ id: 1 })) "Delete"
}`);
    assertValidJS(t, code);
    assert.match(code, /modal\.set\(\{/);
    assert.match(code, /users\.set\(users\.get\(\)\.filter\(u => u\.id !== user\.id\)\);/);
  });

  test('for (;;) keeps its semicolons', (t) => {
    const code = compileOk(`@page T
state {
  n: 0
}
actions {
  spin() {
    for (;;) {
      n = n + 1
      if (n > 3) break
    }
  }
}
view {
  button @click(spin()) "Go"
}`);
    assertValidJS(t, code);
    assert.match(code, /for\s*\(;;\)/);
  });

  test('a function call inside an assigned ternary is not a new statement', (t) => {
    const code = compileOk(`@page T
state {
  output: ''
}
actions {
  show(html) {
    output = typeof html === 'string' ? html : String(html)
  }
}
view {
  button @click(show(1)) "Go"
}`);
    assertValidJS(t, code);
    assert.match(code, /output\.set\(typeof html === 'string' \? html : String\(html\)\);/);
  });
});

describe('imports', () => {
  test('a runtime name imported by the component is not imported twice', (t) => {
    const code = compileOk(`@page T
import { el } from 'pulse-js-framework/runtime'
state {
  n: 0
}
view {
  p "{n}"
}`);
    assertValidJS(t, code);
    const bindings = code.match(/\bel\b(?=[^;]*\bfrom\b)/g) || [];
    assert.strictEqual(bindings.length, 1, code.split('\n').filter(l => l.startsWith('import')).join('\n'));
  });

  test('import specifiers keep their node type and carry the kind', () => {
    const ast = parse(`@page T
import Button from './Button.pulse'
import { Header as H } from './Header.pulse'
import * as Icons from './icons.js'
view {
  p "x"
}`);
    const kinds = ast.imports.map(imp => [imp.specifiers[0].type, imp.specifiers[0].kind]);
    assert.deepStrictEqual(kinds, [
      ['ImportSpecifier', 'default'],
      ['ImportSpecifier', 'named'],
      ['ImportSpecifier', 'namespace']
    ]);
  });

  test('ASTNode keeps its type when props contain a type key', () => {
    const node = new ASTNode(NodeType.Element, { type: 'other', name: 'div' });
    assert.strictEqual(node.type, NodeType.Element);
    assert.strictEqual(node.name, 'div');
  });

  test('hand-built ASTs with the import kind in type still compile', () => {
    const ast = parse(`@page T
view {
  p "x"
}`);
    ast.imports = [{
      type: NodeType.ImportDeclaration,
      source: './Button.pulse',
      specifiers: [{ type: 'default', local: 'Button', imported: 'default' }]
    }];
    const code = new Transformer(ast, { scopeStyles: false }).transform();
    assert.match(code, /import Button from '\.\/Button\.js';/);
  });
});

describe('options', () => {
  const source = `@page T
state {
  count: 0
}
actions {
  increment() {
    count = count + 1
  }
}
view {
  // A comment
  button @click(increment()) "Count: {count}"
}
style {
  button { padding: 8px }
}`;

  test('minify: true minifies the output', (t) => {
    const plain = compileOk(source);
    const minified = compileOk(source, { minify: true });
    assert.ok(minified.length < plain.length * 0.8, `${minified.length} vs ${plain.length}`);
    assert.ok(!minified.includes('// '), 'comments removed');
    assertValidJS(t, minified);
    if (esbuild) {
      const norm = code => esbuild.transformSync(code, { minify: true, format: 'esm' }).code;
      assert.strictEqual(norm(minified), norm(plain), 'same program');
    }
  });

  test('minify drops the source map (positions would not match)', () => {
    const result = compile(source, { minify: true, sourceMap: true, sourceFileName: 'T.pulse' });
    assert.strictEqual(result.sourceMap, null);
  });

  test('source maps are opt-in, whatever NODE_ENV is', () => {
    assert.strictEqual(compile(source).sourceMap, null);
    const withMap = compile(source, { sourceMap: true, sourceFileName: 'T.pulse' });
    assert.strictEqual(withMap.sourceMap.version, 3);
    assert.deepStrictEqual(withMap.sourceMap.sources, ['T.pulse']);
  });

  test('Transformer#flattenStyleRule forwards the at-rule wrapper', () => {
    const ast = parse(`@page T
view {
  p "x"
}
style {
  .card { color: red }
}`);
    const transformer = new Transformer(ast, { scopeStyles: false });
    const output = [];
    transformer.flattenStyleRule(ast.style.rules[0], '', output, '@media (min-width: 600px)');
    assert.match(output.join('\n'), /@media \(min-width: 600px\)\s*\{[\s\S]*\.card/);
  });
});

describe('minifyJS', () => {
  const cases = {
    'nested template literals': 'const a = `x ${ b ? `in ${ "}" }` : \'y\' } z`;\nexport { a };',
    'line breaks ending statements': 'let x = 1\nlet y = x\n++y\nconst o = {}\nfoo(x, y)\nfunction foo() {}',
    'unary operators next to binary ones': 'let a = 1, b = 2\nexport const r = [a - -b, a + +b, a++ + b, a + -b];',
    'regex literals': 'export const re = /a\\/b[/]c/g; const s = "a  //  b";'
  };
  for (const [name, code] of Object.entries(cases)) {
    test(`keeps the program: ${name}`, (t) => {
      if (!esbuild) return t.skip('esbuild is not installed');
      const norm = c => esbuild.transformSync(c, { minify: true, format: 'esm' }).code;
      assert.strictEqual(norm(minifyJS(code)), norm(code));
    });
  }
});

describe('@model', () => {
  let adapter;
  beforeEach(() => {
    adapter = new MockDOMAdapter();
    setAdapter(adapter);
  });
  afterEach(() => resetAdapter());

  test('binds the state pulse, not its value', (t) => {
    const code = compileOk(`@page T
state {
  name: ''
}
view {
  input @model(name)
  input @model.lazy.trim.number(name)
}`);
    assertValidJS(t, code);
    assert.match(code, /model\(\s*el\('input'\), name\)/);
    assert.match(code, /model\(\s*el\('input'\), name, \{ lazy: true, trim: true, number: true \}\)/);
    assert.ok(!code.includes('name.get())'), code);
  });

  test('binds a path inside a state pulse without mutating it', () => {
    const transformer = { stateVars: new Set(['form']), propVars: new Set() };
    const node = {
      type: NodeType.MemberExpression,
      computed: false,
      property: 'city',
      object: {
        type: NodeType.MemberExpression,
        computed: true,
        property: { type: NodeType.Literal, value: 0 },
        object: {
          type: NodeType.MemberExpression,
          computed: false,
          property: 'addresses',
          object: { type: NodeType.Identifier, name: 'form' }
        }
      }
    };
    const lensCode = transformModelTarget(transformer, node);
    const form = pulse({ name: 'Ada', addresses: [{ city: 'Paris' }] });
    const before = form.peek();
    const lens = new Function('form', `return ${lensCode};`)(form);

    assert.strictEqual(lens.get(), 'Paris');
    lens.set('Lyon');
    assert.deepStrictEqual(form.peek(), { name: 'Ada', addresses: [{ city: 'Lyon' }] });
    assert.ok(Array.isArray(form.peek().addresses));
    assert.strictEqual(before.addresses[0].city, 'Paris', 'previous value not mutated');
  });

  test('model() applies trim, number and lazy', () => {
    const input = adapter.createElement('input');
    const age = pulse(0);
    model(input, age, { trim: true, number: true, lazy: true });

    input.value = ' 42 ';
    input.dispatchEvent({ type: 'input' });
    assert.strictEqual(age.peek(), 0, 'lazy: input events are ignored');
    input.dispatchEvent({ type: 'change' });
    assert.strictEqual(age.peek(), 42);

    input.value = 'abc';
    input.dispatchEvent({ type: 'change' });
    assert.strictEqual(age.peek(), 'abc', 'not a number: kept as text');
  });

  test('model() leaves equivalent typed text alone', () => {
    const input = adapter.createElement('input');
    const price = pulse(0);
    model(input, price, { number: true });
    input.value = '1.50';
    input.dispatchEvent({ type: 'input' });
    assert.strictEqual(price.peek(), 1.5);
    assert.strictEqual(input.value, '1.50');
  });
});

describe('CSS preprocessors', () => {
  beforeEach(() => resetPreprocessorCaches());
  afterEach(() => resetPreprocessorCaches());

  test('async LESS compilation loads the package (ESM namespace)', async (t) => {
    if (!isLessAvailable()) return t.skip('less is not installed');
    const result = await compileLess('@c: red;\n.a { color: @c; }');
    assert.match(result.css, /\.a\s*\{\s*color:\s*red;?\s*\}/);
  });

  test('async Stylus compilation loads the package (ESM namespace)', async (t) => {
    if (!isStylusAvailable()) return t.skip('stylus is not installed');
    const result = await compileStylus('primary = blue\n.a\n  color primary');
    assert.match(result.css, /\.a\s*\{\s*color:\s*(#00f|blue);?\s*\}/);
  });

  test('async SASS compilation still works', async (t) => {
    if (!isSassAvailable()) return t.skip('sass is not installed');
    const result = await compileSass('$c: red;\n.a { .b { color: $c; } }');
    assert.match(result.css, /\.a \.b\s*\{\s*color:\s*red;?\s*\}/);
  });

  test('preprocessStyles detects and compiles each syntax', async (t) => {
    if (!isLessAvailable() || !isStylusAvailable()) return t.skip('less or stylus is not installed');
    assert.strictEqual((await preprocessStyles('@c: red;\n.a { color: @c; }')).preprocessor, 'less');
    assert.strictEqual((await preprocessStyles('primary = blue\n.a\n  color primary')).preprocessor, 'stylus');
    assert.strictEqual(preprocessStylesSync('@c: red;\n.a { color: @c; }').preprocessor, 'less');
  });

  test('forceCompile compiles CSS without preprocessor-specific syntax', async (t) => {
    const css = '.a { .b { color: red } }';
    assert.strictEqual(preprocessStylesSync(css).preprocessor, 'none');
    if (!isSassAvailable()) {
      assert.strictEqual(preprocessStylesSync(css, { forceCompile: true }).preprocessor, 'none');
      return t.skip('sass is not installed');
    }
    const forced = preprocessStylesSync(css, { forceCompile: true });
    assert.strictEqual(forced.preprocessor, 'sass');
    assert.match(forced.css, /\.a \.b\s*\{\s*color:\s*red;?\s*\}/);
    assert.strictEqual((await preprocessStyles(css, { forceCompile: true })).preprocessor, 'sass');
  });
});

describe('style blocks in preprocessor syntax', () => {
  const blocks = {
    sass: ['$primary: #646cff;', '.card {', '  color: $primary;', '  &:hover { opacity: 0.8; }', '}'],
    less: ['@primary: #646cff;', '.card {', '  color: @primary;', '  &:hover { opacity: 0.8; }', '}'],
    stylus: ['primary = #646cff', '.card', '  color primary', '  &:hover', '    opacity 0.8']
  };
  const available = { sass: isSassAvailable, less: isLessAvailable, stylus: isStylusAvailable };
  const pulseSource = (lines, eol = '\n') =>
    ['@page Card', 'view {', '  div.card "x"', '}', 'style {', ...lines.map(l => '  ' + l), '}', ''].join(eol);

  test('the style block keeps its exact source text (CRLF, indentation)', () => {
    const ast = parse(pulseSource(blocks.stylus, '\r\n'));
    assert.strictEqual(ast.style.raw, blocks.stylus.join('\n'));
  });

  for (const [lang, lines] of Object.entries(blocks)) {
    test(`compile() compiles ${lang} before scoping`, (t) => {
      if (!available[lang]()) return t.skip(`${lang} is not installed`);
      silenceWarnings(t);
      const seen = [];
      const result = compile(pulseSource(lines), {
        preprocessStyles: (raw) => {
          seen.push(raw);
          return preprocessStylesSync(raw);
        }
      });
      assert.ok(result.success, JSON.stringify(result.errors));
      assert.deepStrictEqual(seen, [lines.join('\n')]);
      const css = result.code.match(/const styles = `([\s\S]*?)`;/)[1];
      assert.match(css, /\.card\.p[a-z0-9]+ \{\s*color: #646cff;/);
      assert.match(css, /\.card\.p[a-z0-9]+:hover \{\s*opacity: 0\.8;/);
      assert.ok(!/\$primary|@primary|primary =/.test(css), css);
    });
  }

  test('without a preprocessor hook the block is compiled as written', (t) => {
    silenceWarnings(t);
    let called = false;
    const result = compile(pulseSource(['.card { color: red; }']), {
      preprocessStyles: () => { called = true; return null; }
    });
    assert.ok(result.success);
    assert.ok(called);
    assert.match(result.code, /color: red/);
  });
});

describe('every .pulse file of the repository', () => {
  const files = [];
  (function walk(dir) {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith('.pulse')) files.push(path);
    }
  })(ROOT);

  test('compiles to valid JavaScript, minified or not', { timeout: 60000 }, (t) => {
    if (!esbuild) return t.skip('esbuild is not installed');
    silenceWarnings(t);
    const invalid = [];
    let checked = 0;
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      for (const minify of [false, true]) {
        const result = compile(source, { scopeStyles: false, minify });
        // Files that intentionally contain errors (fixtures) are not compiled
        if (!result.success) continue;
        checked++;
        try {
          esbuild.transformSync(result.code, { loader: 'js', format: 'esm' });
        } catch (e) {
          invalid.push(`${file.slice(ROOT.length + 1)}${minify ? ' (minified)' : ''}: ${e.errors?.[0]?.text}`);
        }
      }
    }
    assert.ok(checked > 100, `${checked} compiled files`);
    assert.deepStrictEqual(invalid, []);
  });
});
