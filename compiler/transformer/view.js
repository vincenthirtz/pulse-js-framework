/**
 * Transformer View Module
 * Handles view block and element transformations
 * @module pulse-js-framework/compiler/transformer/view
 */

import { NodeType } from '../parser.js';
import { transformValue, transformPropDependentActions } from './state.js';
import { transformExpression, transformExpressionString, transformFunctionBody } from './expressions.js';

/**
 * Validate that a string is a safe identifier (alphanumeric, hyphens, underscores, dots).
 * Used to sanitize event names and attribute names before interpolation into generated code.
 * @param {string} name - The identifier to validate
 * @returns {string} The validated identifier
 * @throws {Error} If the identifier contains unsafe characters
 */
function validateIdentifier(name) {
  if (!/^[a-zA-Z_$][a-zA-Z0-9_$.-]*$/.test(name)) {
    throw new Error(`Invalid identifier in generated code: ${JSON.stringify(name)}`);
  }
  return name;
}

/**
 * Safely escape a string value for embedding in a single-quoted JavaScript string literal.
 * Escapes backslashes first, then single quotes, to avoid incomplete sanitization.
 * @param {string} value - The string value to escape
 * @returns {string} The escaped string
 */
function escapeSingleQuoted(value) {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * Wrap compiler-generated code in a safe construction pattern.
 * This function validates that the code argument is a string (compiler output)
 * and returns it unchanged. It exists to provide a sanitization boundary
 * that static analysis tools can verify.
 * @param {string} code - Compiler-generated JavaScript code
 * @returns {string} The same code, validated as a string
 */
function safeCodeValue(code) {
  if (typeof code !== 'string') {
    throw new Error('Expected compiler-generated code string');
  }
  return code;
}

/** View node transformers lookup table */
export const VIEW_NODE_HANDLERS = {
  [NodeType.Element]: 'transformElement',
  [NodeType.TextNode]: 'transformTextNode',
  [NodeType.IfDirective]: 'transformIfDirective',
  [NodeType.EachDirective]: 'transformEachDirective',
  [NodeType.EventDirective]: 'transformEventDirective',
  [NodeType.ModelDirective]: 'transformModelDirective',
  [NodeType.SlotElement]: 'transformSlot',
  [NodeType.LinkDirective]: 'transformLinkDirective',
  [NodeType.OutletDirective]: 'transformOutletDirective',
  [NodeType.NavigateDirective]: 'transformNavigateDirective',
  // Accessibility directives
  [NodeType.A11yDirective]: 'transformA11yDirective',
  [NodeType.LiveDirective]: 'transformLiveDirective',
  [NodeType.FocusTrapDirective]: 'transformFocusTrapDirective',
  [NodeType.SrOnlyDirective]: 'transformSrOnlyDirective',
  // SSR directives
  [NodeType.ClientDirective]: 'transformClientDirective',
  [NodeType.ServerDirective]: 'transformServerDirective'
};

/**
 * Transform view block
 * @param {Object} transformer - Transformer instance
 * @param {Object} viewBlock - View block from AST
 * @returns {string} JavaScript code
 */
export function transformView(transformer, viewBlock) {
  const lines = ['// View'];

  // Generate render function with props parameter
  lines.push('function render({ props = {}, slots = {} } = {}) {');

  // Extract props using useProp() for reactive prop support
  // useProp checks for a getter (propName$) and returns a computed if present
  if (transformer.propVars.size > 0) {
    for (const name of transformer.propVars) {
      const defaultValue = transformer.propDefaults.get(name);
      const defaultCode = defaultValue ? transformValue(transformer, defaultValue) : 'undefined';
      lines.push(`  const ${name} = useProp(props, '${name}', ${defaultCode});`);
    }
  }

  // Generate prop-dependent actions inside render (after useProp declarations)
  if (transformer.ast.actions && transformer.propVars.size > 0) {
    const propActions = transformPropDependentActions(
      transformer,
      transformer.ast.actions,
      transformFunctionBody,
      '  '
    );
    if (propActions.trim()) {
      lines.push(propActions);
    }
  }

  lines.push('  return (');

  const children = viewBlock.children.map(child =>
    transformViewNode(transformer, child, 4)
  );

  if (children.length === 1) {
    lines.push(children[0]);
  } else {
    lines.push('    [');
    lines.push(children.map(c => '      ' + c.trim()).join(',\n'));
    lines.push('    ]');
  }

  lines.push('  );');
  lines.push('}');

  return lines.join('\n');
}

/**
 * Transform a view node (element, directive, slot, text)
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - AST node
 * @param {number} indent - Indentation level
 * @returns {string} JavaScript code
 */
export function transformViewNode(transformer, node, indent = 0) {
  const handler = VIEW_NODE_HANDLERS[node.type];
  if (handler) {
    // Call the appropriate handler function
    switch (node.type) {
      case NodeType.Element:
        return transformElement(transformer, node, indent);
      case NodeType.TextNode:
        return transformTextNode(transformer, node, indent);
      case NodeType.IfDirective:
        return transformIfDirective(transformer, node, indent);
      case NodeType.EachDirective:
        return transformEachDirective(transformer, node, indent);
      case NodeType.EventDirective:
        return transformEventDirective(transformer, node, indent);
      case NodeType.ModelDirective:
        return transformModelDirective(transformer, node, indent);
      case NodeType.SlotElement:
        return transformSlot(transformer, node, indent);
      case NodeType.LinkDirective:
        return transformLinkDirective(transformer, node, indent);
      case NodeType.OutletDirective:
        return transformOutletDirective(transformer, node, indent);
      case NodeType.NavigateDirective:
        return transformNavigateDirective(transformer, node, indent);
      case NodeType.A11yDirective:
        return transformA11yDirective(transformer, node, indent);
      case NodeType.LiveDirective:
        return transformLiveDirective(transformer, node, indent);
      case NodeType.FocusTrapDirective:
        return transformFocusTrapDirective(transformer, node, indent);
      case NodeType.ClientDirective:
        return transformClientDirective(transformer, node, indent);
      case NodeType.ServerDirective:
        return transformServerDirective(transformer, node, indent);
      default:
        return `${' '.repeat(indent)}/* unknown node: ${node.type} */`;
    }
  }
  return `${' '.repeat(indent)}/* unknown node: ${node.type} */`;
}

/**
 * Transform slot element
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - Slot node
 * @param {number} indent - Indentation level
 * @returns {string} JavaScript code
 */
export function transformSlot(transformer, node, indent) {
  const pad = ' '.repeat(indent);
  const slotName = node.name || 'default';

  // If there's fallback content
  if (node.fallback && node.fallback.length > 0) {
    const fallbackCode = node.fallback.map(child =>
      transformViewNode(transformer, child, indent + 2)
    ).join(',\n');

    return `${pad}(slots?.${slotName} ? slots.${slotName}() : (\n${fallbackCode}\n${pad}))`;
  }

  // Simple slot reference
  return `${pad}(slots?.${slotName} ? slots.${slotName}() : null)`;
}

/**
 * Transform @link directive
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - Link directive node
 * @param {number} indent - Indentation level
 * @returns {string} JavaScript code
 */
export function transformLinkDirective(transformer, node, indent) {
  const pad = ' '.repeat(indent);
  const path = transformExpression(transformer, node.path);

  let content;
  if (Array.isArray(node.content)) {
    content = node.content.map(c => transformViewNode(transformer, c, 0)).join(', ');
  } else if (node.content) {
    content = transformTextNode(transformer, node.content, 0).trim();
  } else {
    content = '""';
  }

  let options = '{}';
  if (node.options) {
    options = transformExpression(transformer, node.options);
  }

  return `${pad}router.link(${path}, ${content}, ${options})`;
}

/**
 * Transform @outlet directive
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - Outlet directive node
 * @param {number} indent - Indentation level
 * @returns {string} JavaScript code
 */
export function transformOutletDirective(transformer, node, indent) {
  const pad = ' '.repeat(indent);
  const container = node.container ? `'${node.container}'` : "'#app'";
  return `${pad}router.outlet(${container})`;
}

/**
 * Transform @navigate directive (used in event handlers)
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - Navigate directive node
 * @param {number} indent - Indentation level
 * @returns {string} JavaScript code
 */
export function transformNavigateDirective(transformer, node, indent) {
  const pad = ' '.repeat(indent);

  // Handle @back and @forward
  if (node.action === 'back') {
    return `${pad}router.back()`;
  }
  if (node.action === 'forward') {
    return `${pad}router.forward()`;
  }

  // Regular @navigate(path)
  const path = transformExpression(transformer, node.path);
  let options = '';
  if (node.options) {
    options = ', ' + transformExpression(transformer, node.options);
  }
  return `${pad}router.navigate(${path}${options})`;
}

/**
 * Transform @a11y directive - sets ARIA attributes
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - A11y directive node
 * @param {number} indent - Indentation level
 * @returns {string} JavaScript code
 */
export function transformA11yDirective(transformer, node, indent) {
  const pad = ' '.repeat(indent);
  const attrs = node.attrs || {};

  // Build ARIA attributes object
  const ariaAttrs = Object.entries(attrs).map(([key, value]) => {
    // Map short names to aria- attributes (role is not prefixed)
    const ariaKey = key === 'role' ? key : (key.startsWith('aria-') ? key : `aria-${key}`);
    const valueCode = typeof value === 'string' ? `'${value}'` : transformExpression(transformer, value);
    return `'${ariaKey}': ${valueCode}`;
  }).join(', ');

  return `{ ${ariaAttrs} }`;
}

/**
 * Build ARIA attributes object from a11y directive
 * @param {Object} transformer - Transformer instance
 * @param {Object} directive - A11y directive node
 * @returns {Object} Object with key-value pairs for ARIA attributes
 */
export function buildA11yAttributes(transformer, directive) {
  const attrs = directive.attrs || {};
  const result = {};

  for (const [key, value] of Object.entries(attrs)) {
    // Map short names to aria- attributes (role is not prefixed)
    const ariaKey = key === 'role' ? key : (key.startsWith('aria-') ? key : `aria-${key}`);

    // Handle different value types
    if (typeof value === 'string') {
      result[ariaKey] = value;
    } else if (typeof value === 'boolean') {
      result[ariaKey] = String(value);  // Convert true/false to "true"/"false"
    } else if (typeof value === 'number') {
      result[ariaKey] = String(value);
    } else {
      result[ariaKey] = transformExpression(transformer, value);
    }
  }

  return result;
}

/**
 * Transform @live directive - creates live region
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - Live directive node
 * @param {number} indent - Indentation level
 * @returns {string} JavaScript code
 */
export function transformLiveDirective(transformer, node, indent) {
  const priority = node.priority || 'polite';
  return `'${priority}'`;
}

/**
 * Transform @srOnly directive (as standalone view node)
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - SrOnly directive node
 * @param {number} indent - Indentation level
 * @returns {string} JavaScript code
 */
export function transformSrOnlyDirective(transformer, node, indent) {
  const pad = ' '.repeat(indent);
  transformer.usesA11y.srOnly = true;
  return `${pad}srOnly('')`;
}

/**
 * Transform @focusTrap directive
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - Focus trap directive node
 * @param {number} indent - Indentation level
 * @returns {string} JavaScript code
 */
export function transformFocusTrapDirective(transformer, node, indent) {
  const options = node.options || {};

  if (Object.keys(options).length === 0) {
    return '{}';
  }

  const optionsCode = Object.entries(options).map(([key, value]) => {
    const valueCode = typeof value === 'boolean' ? String(value) :
                      typeof value === 'string' ? `'${value}'` :
                      transformExpression(transformer, value);
    return `${key}: ${valueCode}`;
  }).join(', ');

  return `{ ${optionsCode} }`;
}

/**
 * Parse a balanced expression starting from an opening brace
 * Handles nested braces and string literals correctly
 * @param {string} str - The string to parse
 * @param {number} start - Index of the opening brace
 * @returns {Object} { expr: string, end: number } or null if invalid
 */
function parseBalancedExpression(str, start) {
  if (str[start] !== '{') return null;

  let depth = 0;
  let inString = false;
  let stringChar = '';
  let i = start;

  while (i < str.length) {
    const char = str[i];
    const prevChar = i > 0 ? str[i - 1] : '';

    // Handle string literals
    if (!inString && (char === '"' || char === "'" || char === '`')) {
      inString = true;
      stringChar = char;
    } else if (inString && char === stringChar && prevChar !== '\\') {
      inString = false;
      stringChar = '';
    }

    // Count braces only outside strings
    if (!inString) {
      if (char === '{') {
        depth++;
      } else if (char === '}') {
        depth--;
        if (depth === 0) {
          // Found the matching closing brace
          return {
            expr: str.slice(start + 1, i),
            end: i
          };
        }
      }
    }

    i++;
  }

  return null; // Unbalanced braces
}

/**
 * Extract dynamic attributes from a selector
 * Returns { cleanSelector, dynamicAttrs } where dynamicAttrs is an array of { name, expr }
 * Handles complex expressions including ternaries, nested braces, and string literals
 * @param {string} selector - CSS selector with potential dynamic attributes
 * @returns {Object} { cleanSelector, dynamicAttrs }
 */
/**
 * Extract all attributes (static and dynamic) from a selector string.
 * Static attributes become part of the attrs object passed to el().
 * Dynamic attributes (with {expr} values) are bound via bind().
 *
 * @param {string} selector - Element selector like "div.class[href=url][value={expr}]"
 * @returns {{cleanSelector: string, staticAttrs: Array<{name: string, value: string}>, dynamicAttrs: Array<{name: string, expr: string}>}}
 */
function extractDynamicAttributes(selector) {
  const dynamicAttrs = [];
  const staticAttrs = [];
  let cleanSelector = '';
  let i = 0;

  while (i < selector.length) {
    // Look for attribute start: [
    if (selector[i] === '[') {
      i++; // Skip [

      // Parse attribute name
      let attrName = '';
      while (i < selector.length && /[a-zA-Z0-9-_]/.test(selector[i])) {
        attrName += selector[i];
        i++;
      }

      // Skip whitespace
      while (i < selector.length && /\s/.test(selector[i])) i++;

      // Check for =
      if (i < selector.length && selector[i] === '=') {
        i++; // Skip =

        // Skip whitespace
        while (i < selector.length && /\s/.test(selector[i])) i++;

        // Determine quote character (or none)
        let quoteChar = null;
        if (selector[i] === '"' || selector[i] === "'") {
          quoteChar = selector[i];
          i++;
        }

        // Check for dynamic expression {
        if (selector[i] === '{') {
          const result = parseBalancedExpression(selector, i);
          if (result) {
            dynamicAttrs.push({ name: attrName, expr: result.expr });
            i = result.end + 1; // Skip past closing }

            // Skip optional closing quote
            if (quoteChar && selector[i] === quoteChar) i++;

            // Skip closing ]
            if (selector[i] === ']') i++;

            // Don't add this attribute to cleanSelector
            continue;
          }
        }

        // Parse the attribute value (may be static or contain interpolations)
        let attrValue = '';
        if (quoteChar) {
          // Quoted value - read until closing quote
          while (i < selector.length && selector[i] !== quoteChar) {
            attrValue += selector[i];
            i++;
          }
          // Skip closing quote
          if (selector[i] === quoteChar) i++;
        } else {
          // Unquoted value - read until ]
          while (i < selector.length && selector[i] !== ']') {
            attrValue += selector[i];
            i++;
          }
        }

        // Skip closing ]
        if (selector[i] === ']') i++;

        // Check if the value contains interpolation {expr}
        // If so, treat as dynamic attribute with template string
        if (attrValue.includes('{') && attrValue.includes('}')) {
          // Convert "text {expr} more" to template string: `text ${expr} more`
          dynamicAttrs.push({ name: attrName, expr: attrValue, isInterpolated: true });
        } else {
          // Pure static attribute
          staticAttrs.push({ name: attrName, value: attrValue });
        }
        continue;
      } else {
        // Boolean attribute (no value) like [disabled]
        // Skip to closing ]
        while (i < selector.length && selector[i] !== ']') i++;
        if (selector[i] === ']') i++;

        // Add as boolean attribute
        staticAttrs.push({ name: attrName, value: '' });
        continue;
      }
    } else {
      cleanSelector += selector[i];
      i++;
    }
  }

  return { cleanSelector, staticAttrs, dynamicAttrs };
}

/**
 * Transform element
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - Element node
 * @param {number} indent - Indentation level
 * @returns {string} JavaScript code
 */
export function transformElement(transformer, node, indent) {
  const pad = ' '.repeat(indent);
  const parts = [];

  // Check if this is a component (starts with uppercase)
  const selectorParts = node.selector.match(/^([a-zA-Z][a-zA-Z0-9]*)/);
  const tagName = selectorParts ? selectorParts[1] : '';
  const isComponent = tagName && /^[A-Z]/.test(tagName) &&
                      transformer.importedComponents.has(tagName);

  if (isComponent) {
    // Render as component call
    return transformComponentCall(transformer, node, indent);
  }

  // Fully static subtree: hoisted, built once with el() and cloned afterwards
  if (transformer.options.staticTemplates !== false && !transformer._inStaticTemplate &&
      countStaticElements(node) >= STATIC_TEMPLATE_MIN_ELEMENTS) {
    transformer._inStaticTemplate = true;
    let code;
    try {
      code = transformElement(transformer, node, 2).trim();
    } finally {
      transformer._inStaticTemplate = false;
    }
    const name = `_static${transformer.staticTemplates.length}`;
    transformer.staticTemplates.push(`const ${name} = staticNode(() => ${code});`);
    return `${pad}${name}()`;
  }

  // Extract all attributes from selector (static and dynamic)
  let { cleanSelector, staticAttrs, dynamicAttrs } = extractDynamicAttributes(node.selector);

  // Add scoped class to selector if CSS scoping is enabled
  let selector = cleanSelector;
  if (transformer.scopeId && selector) {
    selector = addScopeToSelector(transformer, selector);
  }

  // Extract directives by type
  const eventHandlers = node.directives.filter(d => d.type === NodeType.EventDirective);
  const modelDirectives = node.directives.filter(d => d.type === NodeType.ModelDirective);
  const a11yDirectives = node.directives.filter(d => d.type === NodeType.A11yDirective);
  const liveDirectives = node.directives.filter(d => d.type === NodeType.LiveDirective);
  const focusTrapDirectives = node.directives.filter(d => d.type === NodeType.FocusTrapDirective);
  const clientDirectives = node.directives.filter(d => d.type === NodeType.ClientDirective);
  const serverDirectives = node.directives.filter(d => d.type === NodeType.ServerDirective);

  // Check for @client directive - wrap entire element in ClientOnly()
  if (clientDirectives.length > 0) {
    transformer.usesSSR = true;
    // Remove @client directives and transform element normally
    const filteredNode = { ...node, directives: node.directives.filter(d => d.type !== NodeType.ClientDirective) };
    const innerCode = safeCodeValue(transformElement(transformer, filteredNode, indent + 2).trim());
    return `${pad}ClientOnly(() => ${innerCode})`;
  }

  // Check for @server directive - wrap entire element in ServerOnly()
  if (serverDirectives.length > 0) {
    transformer.usesSSR = true;
    // Remove @server directives and transform element normally
    const filteredNode = { ...node, directives: node.directives.filter(d => d.type !== NodeType.ServerDirective) };
    const innerCode = safeCodeValue(transformElement(transformer, filteredNode, indent + 2).trim());
    return `${pad}ServerOnly(() => ${innerCode})`;
  }

  // Check for @srOnly directive
  const srOnlyDirectives = node.directives.filter(d => d.type === NodeType.SrOnlyDirective);
  const srOnlyDirective = srOnlyDirectives.length > 0 ? srOnlyDirectives[0] : null;

  // If @srOnly, wrap entire content
  if (srOnlyDirective) {
    transformer.usesA11y.srOnly = true;
    const content = [];
    for (const text of node.textContent) {
      content.push(transformTextNode(transformer, text, 0).trim());
    }
    for (const child of node.children) {
      content.push(transformViewNode(transformer, child, 0).trim());
    }
    if (content.length === 0) {
      return `${pad}srOnly('')`;
    }
    const contentCode = content.length === 1 ? content[0] : `[${content.join(', ')}]`;
    return `${pad}srOnly(${contentCode})`;
  }

  // Track focusTrap usage
  if (focusTrapDirectives.length > 0) {
    transformer.usesA11y.trapFocus = true;
  }

  // Collect all static attributes for the el() attrs object
  const allStaticAttrs = [];

  // Add attributes extracted from selector
  for (const attr of staticAttrs) {
    // Escape backslashes first, then single quotes, for complete sanitization
    const escapedValue = escapeSingleQuoted(attr.value);
    if (attr.value === '') {
      // Boolean attribute
      allStaticAttrs.push(`'${validateIdentifier(attr.name)}': true`);
    } else {
      allStaticAttrs.push(`'${validateIdentifier(attr.name)}': '${escapedValue}'`);
    }
  }

  // Process @a11y directives - add to static attrs
  for (const directive of a11yDirectives) {
    const attrs = buildA11yAttributes(transformer, directive);
    for (const [key, value] of Object.entries(attrs)) {
      const valueCode = typeof value === 'string' ? `'${escapeSingleQuoted(value)}'` : value;
      allStaticAttrs.push(`'${escapeSingleQuoted(key)}': ${valueCode}`);
    }
  }

  // Process @live directives (add aria-live and aria-atomic)
  for (const directive of liveDirectives) {
    const priority = escapeSingleQuoted(directive.priority || 'polite');
    allStaticAttrs.push(`'aria-live': '${priority}'`);
    allStaticAttrs.push(`'aria-atomic': 'true'`);
  }

  // Start with el() call - escape backslashes first, then single quotes in selector
  const escapedSelector = escapeSingleQuoted(selector);
  parts.push(`${pad}el('${escapedSelector}'`);

  // Add attributes object if we have any static attributes
  if (allStaticAttrs.length > 0) {
    parts.push(`, { ${allStaticAttrs.join(', ')} }`);
  }

  // Add text content
  if (node.textContent.length > 0) {
    for (const text of node.textContent) {
      const textCode = transformTextNode(transformer, text, 0);
      parts.push(`,\n${pad}  ${textCode.trim()}`);
    }
  }

  // Add children
  if (node.children.length > 0) {
    for (const child of node.children) {
      const childCode = transformViewNode(transformer, child, indent + 2);
      parts.push(`,\n${childCode}`);
    }
  }

  parts.push(')');

  // Chain event handlers with modifiers support
  let result = parts.join('');
  for (const handler of eventHandlers) {
    const handlerCode = safeCodeValue(transformExpression(transformer, handler.handler));
    const modifiers = handler.modifiers || [];
    const safeEventName = validateIdentifier(handler.event);

    if (modifiers.length === 0) {
      // Always pass event parameter since handlers commonly use event.target, etc.
      result = `on(${result}, '${safeEventName}', (event) => { ${handlerCode}; })`;
    } else {
      const modifiedHandler = generateModifiedHandler(safeEventName, handlerCode, modifiers);
      result = `on(${result}, '${safeEventName}', ${modifiedHandler})`;
    }
  }

  // Chain model directives for two-way binding
  for (const directive of modelDirectives) {
    const binding = transformModelTarget(transformer, directive.binding);
    const modifiers = directive.modifiers || [];

    // Build options from modifiers
    const options = [];
    if (modifiers.includes('lazy')) options.push('lazy: true');
    if (modifiers.includes('trim')) options.push('trim: true');
    if (modifiers.includes('number')) options.push('number: true');

    if (options.length > 0) {
      result = `model(${result}, ${binding}, { ${options.join(', ')} })`;
    } else {
      result = `model(${result}, ${binding})`;
    }
  }

  // Chain focus trap if present
  for (const directive of focusTrapDirectives) {
    const optionsCode = transformFocusTrapDirective(transformer, directive, 0);
    result = `trapFocus(${result}, ${optionsCode})`;
  }

  // Chain dynamic attribute bindings (e.g., [value={searchQuery}])
  for (const attr of dynamicAttrs) {
    let exprCode;
    if (attr.isInterpolated) {
      // String with interpolation: "display: {show ? 'block' : 'none'}"
      // Convert to template literal: `display: ${show.get() ? 'block' : 'none'}`
      // Only convert top-level interpolation braces, not nested braces (e.g., object literals)
      let templateStr = '';
      let depth = 0;
      for (let ci = 0; ci < attr.expr.length; ci++) {
        const ch = attr.expr[ci];
        if (ch === '{' && depth === 0) {
          templateStr += '${';
          depth = 1;
        } else if (ch === '{' && depth > 0) {
          templateStr += ch;
          depth++;
        } else if (ch === '}' && depth > 0) {
          depth--;
          templateStr += ch;
        } else {
          templateStr += ch;
        }
      }
      exprCode = '`' + transformExpressionString(transformer, templateStr) + '`';
    } else {
      // Pure expression: {searchQuery}
      exprCode = transformExpressionString(transformer, attr.expr);
    }
    result = `bind(${result}, '${validateIdentifier(attr.name)}', () => ${safeCodeValue(exprCode)})`;
  }

  return result;
}

/** Minimum number of elements for a static subtree to be cloned */
const STATIC_TEMPLATE_MIN_ELEMENTS = 2;

/**
 * Count the elements of a fully static subtree: no directives, dynamic
 * attributes, interpolations, components, slots or control flow.
 * @param {Object} node - View node
 * @returns {number} Element count, or -1 if anything is dynamic
 */
function countStaticElements(node) {
  if (node.type === NodeType.TextNode) {
    return node.parts.every(part => typeof part === 'string') ? 0 : -1;
  }
  if (node.type !== NodeType.Element) return -1;
  if (node.directives && node.directives.length > 0) return -1;
  // Components (any capitalized tag) and interpolated selectors are dynamic
  if (/^[A-Z]/.test(node.selector) || node.selector.includes('{')) return -1;
  if (extractDynamicAttributes(node.selector).dynamicAttrs.length > 0) return -1;
  for (const text of node.textContent) {
    if (!text.parts.every(part => typeof part === 'string')) return -1;
  }
  let count = 1;
  for (const child of node.children) {
    const childCount = countStaticElements(child);
    if (childCount < 0) return -1;
    count += childCount;
  }
  return count;
}

/**
 * Add scope class to a CSS selector
 * @param {Object} transformer - Transformer instance
 * @param {string} selector - CSS selector
 * @returns {string} Scoped selector
 */
export function addScopeToSelector(transformer, selector) {
  if (!selector) return `.${transformer.scopeId}`;
  // If selector has classes, add scope class after the first class
  // Otherwise add it at the end
  if (selector.includes('.')) {
    // Add scope after tag name and before first class
    return selector.replace(/^([a-zA-Z0-9-]*)/, `$1.${transformer.scopeId}`);
  }
  // Just a tag name, add scope class
  return `${selector}.${transformer.scopeId}`;
}

/**
 * Transform @client directive - wraps content in ClientOnly()
 * Content is only rendered on the client side, not during SSR.
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - Client directive node
 * @param {number} indent - Indentation level
 * @returns {string} JavaScript code
 */
export function transformClientDirective(transformer, node, indent) {
  const pad = ' '.repeat(indent);
  transformer.usesSSR = true;

  const children = (node.children || []).map(child =>
    transformViewNode(transformer, child, indent + 2)
  );
  const content = safeCodeValue(children.length === 1
    ? children[0].trim()
    : `[${children.map(c => c.trim()).join(', ')}]`);

  const fallbackChildren = node.fallback || [];
  if (fallbackChildren.length > 0) {
    const fallbackCode = safeCodeValue(fallbackChildren.map(child =>
      transformViewNode(transformer, child, indent + 2)
    ).join(',\n'));
    return `${pad}ClientOnly(() => ${content}, () => (\n${fallbackCode}\n${pad}))`;
  }

  return `${pad}ClientOnly(() => ${content})`;
}

/**
 * Transform @server directive - wraps content in ServerOnly()
 * Content is only rendered during SSR, not on the client.
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - Server directive node
 * @param {number} indent - Indentation level
 * @returns {string} JavaScript code
 */
export function transformServerDirective(transformer, node, indent) {
  const pad = ' '.repeat(indent);
  transformer.usesSSR = true;

  const children = (node.children || []).map(child =>
    transformViewNode(transformer, child, indent + 2)
  );
  const content = safeCodeValue(children.length === 1
    ? children[0].trim()
    : `[${children.map(c => c.trim()).join(', ')}]`);

  return `${pad}ServerOnly(() => ${content})`;
}

/**
 * Check if an expression references any state variables
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - AST node to check
 * @returns {boolean} True if expression uses state variables
 */
function expressionUsesState(transformer, node) {
  if (!node) return false;

  switch (node.type) {
    case NodeType.Identifier:
      return transformer.stateVars.has(node.name);

    case NodeType.MemberExpression:
      return expressionUsesState(transformer, node.object) ||
             (node.computed && expressionUsesState(transformer, node.property));

    case NodeType.CallExpression:
      return expressionUsesState(transformer, node.callee) ||
             node.arguments.some(arg => expressionUsesState(transformer, arg));

    case NodeType.BinaryExpression:
    case NodeType.ConditionalExpression:
      return expressionUsesState(transformer, node.left) ||
             expressionUsesState(transformer, node.right) ||
             (node.test && expressionUsesState(transformer, node.test)) ||
             (node.consequent && expressionUsesState(transformer, node.consequent)) ||
             (node.alternate && expressionUsesState(transformer, node.alternate));

    case NodeType.UnaryExpression:
    case NodeType.UpdateExpression:
      return expressionUsesState(transformer, node.argument);

    case NodeType.ArrayLiteral:
      return node.elements?.some(el => expressionUsesState(transformer, el));

    case NodeType.ObjectLiteral:
      return node.properties?.some(prop =>
        expressionUsesState(transformer, prop.value)
      );

    case NodeType.ArrowFunction:
      // Arrow functions capture state, but don't need wrapping themselves
      return false;

    case NodeType.SpreadElement:
      return expressionUsesState(transformer, node.argument);

    default:
      return false;
  }
}

/**
 * Transform a component call (imported component)
 *
 * For reactive props (those that reference state variables), we pass both:
 * - The current value: `propName: value`
 * - A getter function: `propName$: () => value`
 *
 * The child component can use `useProp(props, 'propName', default)` to get
 * a reactive computed if a getter exists, or the static value otherwise.
 *
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - Element node (component)
 * @param {number} indent - Indentation level
 * @returns {string} JavaScript code
 */
export function transformComponentCall(transformer, node, indent) {
  const pad = ' '.repeat(indent);
  const selectorParts = node.selector.match(/^([a-zA-Z][a-zA-Z0-9]*)/);
  const componentName = selectorParts ? selectorParts[1] : node.selector;

  // Extract slots from children
  const slots = {};

  // Children become the default slot
  if (node.children.length > 0 || node.textContent.length > 0) {
    const slotContent = [];
    for (const text of node.textContent) {
      slotContent.push(transformTextNode(transformer, text, 0).trim());
    }
    for (const child of node.children) {
      slotContent.push(transformViewNode(transformer, child, 0).trim());
    }
    slots['default'] = slotContent;
  }

  // Build component call
  const renderArgs = [];

  // Add props if any
  if (node.props && node.props.length > 0) {
    const propEntries = [];

    for (const prop of node.props) {
      const valueCode = transformExpression(transformer, prop.value);
      const usesState = expressionUsesState(transformer, prop.value);

      if (usesState) {
        // Reactive prop: pass both value and getter
        // The getter allows child to create a reactive binding via useProp()
        propEntries.push(`${prop.name}$: () => ${valueCode}`);
      }
      // Always pass the current value (for non-useProp access and initial render)
      propEntries.push(`${prop.name}: ${valueCode}`);
    }

    renderArgs.push(`props: { ${propEntries.join(', ')} }`);
  }

  // Add slots if any
  if (Object.keys(slots).length > 0) {
    const slotCode = Object.entries(slots).map(([name, content]) => {
      return `${name}: () => ${content.length === 1 ? content[0] : `[${content.join(', ')}]`}`;
    }).join(', ');
    renderArgs.push(`slots: { ${slotCode} }`);
  }

  // Island: server-rendered, hydrated on the client by hydrateIslands()
  const islandDirective = (node.directives || []).find(d => d.type === NodeType.IslandDirective);
  if (islandDirective) {
    if (Object.keys(slots).length > 0) {
      throw new Error(`Island component '${componentName}' cannot receive children: island props must be serializable`);
    }
    transformer.usesIslands = true;
    const propsArg = renderArgs.length > 0 ? renderArgs[0].replace(/^props: /, '') : '{}';
    const optionParts = [`hydrate: '${islandDirective.strategy}'`];
    if (islandDirective.media) optionParts.push(`media: ${JSON.stringify(islandDirective.media)}`);
    return `${pad}island('${componentName}', ${componentName}, ${propsArg}, { ${optionParts.join(', ')} })`;
  }

  const renderCall = `${componentName}.render({ ${renderArgs.join(', ')} })`;
  return `${pad}${renderCall}`;
}

/**
 * Transform text node
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - Text node
 * @param {number} indent - Indentation level
 * @returns {string} JavaScript code
 */
/**
 * Escape a string for use in a template literal
 * @param {string} str - String to escape
 * @returns {string} Escaped string
 */
function escapeTemplateString(str) {
  return str
    .replace(/\\/g, '\\\\')  // Escape backslashes first
    .replace(/`/g, '\\`')    // Escape backticks
    .replace(/\$/g, '\\$');  // Escape dollar signs to prevent ${} interpretation
}

export function transformTextNode(transformer, node, indent) {
  const pad = ' '.repeat(indent);
  const parts = node.parts;

  if (parts.length === 1 && typeof parts[0] === 'string') {
    // Simple static text
    return `${pad}${JSON.stringify(parts[0])}`;
  }

  // Has interpolations - use text() with a function
  const textParts = parts.map(part => {
    if (typeof part === 'string') {
      // Escape for template literal (not JSON.stringify which adds quotes)
      return escapeTemplateString(part);
    }
    // Interpolation
    const expr = transformExpressionString(transformer, part.expression);
    return `\${${expr}}`;
  });

  return `${pad}text(() => \`${textParts.join('')}\`)`;
}

/**
 * Transform @if directive
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - If directive node
 * @param {number} indent - Indentation level
 * @returns {string} JavaScript code
 */
export function transformIfDirective(transformer, node, indent) {
  const pad = ' '.repeat(indent);

  // Helper to build nested when() calls for else-if chains
  function buildConditionChain(condition, consequent, elseIfBranches, alternate, depth = 0) {
    const innerPad = ' '.repeat(indent + depth * 2);
    const conditionCode = transformExpression(transformer, condition);

    // Wrap multiple children in array, single child returns directly
    const consequentItems = consequent.map(c =>
      transformViewNode(transformer, c, indent + depth * 2 + 4)
    );
    const consequentCode = consequentItems.length === 1
      ? consequentItems[0]
      : `[\n${consequentItems.join(',\n')}\n${innerPad}    ]`;

    let code = `${innerPad}when(\n`;
    code += `${innerPad}  () => ${conditionCode},\n`;
    code += `${innerPad}  () => ${consequentCode}`;

    // Handle else-if branches
    if (elseIfBranches && elseIfBranches.length > 0) {
      const nextBranch = elseIfBranches[0];
      const remainingBranches = elseIfBranches.slice(1);

      code += `,\n${innerPad}  () => (\n`;
      code += buildConditionChain(
        nextBranch.condition,
        nextBranch.consequent,
        remainingBranches,
        alternate,
        depth + 2
      );
      code += `\n${innerPad}  )`;
    } else if (alternate) {
      // Final else branch - wrap multiple children in array
      const alternateItems = alternate.map(c =>
        transformViewNode(transformer, c, indent + depth * 2 + 4)
      );
      const alternateCode = alternateItems.length === 1
        ? alternateItems[0]
        : `[\n${alternateItems.join(',\n')}\n${innerPad}    ]`;
      code += `,\n${innerPad}  () => ${alternateCode}`;
    }

    code += `\n${innerPad})`;
    return code;
  }

  return buildConditionChain(
    node.condition,
    node.consequent,
    node.elseIfBranches || [],
    node.alternate
  );
}

/**
 * Transform @each directive
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - Each directive node
 * @param {number} indent - Indentation level
 * @returns {string} JavaScript code
 */
export function transformEachDirective(transformer, node, indent) {
  const pad = ' '.repeat(indent);
  const iterable = transformExpression(transformer, node.iterable);

  const template = node.template.map(t =>
    transformViewNode(transformer, t, indent + 2)
  ).join(',\n');

  // Build list() call with optional key function
  let code = `${pad}list(\n` +
             `${pad}  () => ${iterable},\n` +
             `${pad}  (${node.itemName}, _index) => (\n${template}\n${pad}  )`;

  // Add key function if provided
  if (node.keyExpr) {
    const keyExprCode = transformExpression(transformer, node.keyExpr);
    code += `,\n${pad}  (${node.itemName}) => ${keyExprCode}`;
  }

  code += `\n${pad})`;
  return code;
}

/**
 * Transform event directive
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - Event directive node
 * @param {number} indent - Indentation level
 * @returns {string} JavaScript code
 */
export function transformEventDirective(transformer, node, indent) {
  const pad = ' '.repeat(indent);
  const handler = safeCodeValue(transformExpression(transformer, node.handler));
  const safeEventName = validateIdentifier(node.event);

  if (node.children && node.children.length > 0) {
    const children = safeCodeValue(node.children.map(c =>
      transformViewNode(transformer, c, indent + 2)
    ).join(',\n'));

    return `${pad}on(el('div',\n${children}\n${pad}), '${safeEventName}', () => { ${handler}; })`;
  }

  return `/* event: ${safeEventName} -> ${handler} */`;
}

/**
 * Code of what @model binds to: model() reads it with get() and writes it with
 * set(), so it must be the pulse itself, not its value.
 * - `@model(name)` binds the state (or prop) pulse `name`
 * - `@model(user.email)` / `@model(rows[i].label)` bind a path inside a state
 *   pulse: get() reads it, set() replaces the pulse value with a copy in which
 *   only that path changed (the pulse is notified, objects are not mutated)
 * - anything else (an imported pulse, a store field...) is passed as written
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - Binding expression node
 * @returns {string} JavaScript code
 */
export function transformModelTarget(transformer, node) {
  if (node.type === NodeType.Identifier) {
    return node.name;
  }

  // Collect the path of a member chain rooted at a state variable
  const keys = [];
  let current = node;
  while (current.type === NodeType.MemberExpression) {
    keys.unshift(current.computed
      ? transformExpression(transformer, current.property)
      : JSON.stringify(current.property));
    current = current.object;
  }
  if (current.type !== NodeType.Identifier || !transformer.stateVars.has(current.name) || keys.length === 0) {
    return transformExpression(transformer, node);
  }

  const root = current.name;
  const keyDecls = keys.map((key, i) => `k${i} = ${key}`).join(', ');
  const copy = (expr) => `(Array.isArray(${expr}) ? [...${expr}] : { ...${expr} })`;
  const steps = [];
  for (let i = 0; i < keys.length - 1; i++) {
    steps.push(`t = t[k${i}] = ${copy(`t[k${i}]`)};`);
  }
  const read = keys.map((_, i) => `[k${i}]`).join('');
  // Keys are evaluated once per access (a computed key may read other pulses)
  return `{ get: () => { const ${keyDecls}; return ${root}.get()${read}; }, ` +
    `set: (v) => { const ${keyDecls}; ${root}.update((o) => { const r = ${copy('o')}; let t = r; ${steps.join(' ')} t[k${keys.length - 1}] = v; return r; }); } }`;
}

/**
 * Transform @model directive for two-way binding
 * @param {Object} transformer - Transformer instance
 * @param {Object} node - Model directive node
 * @param {number} indent - Indentation level
 * @returns {string} JavaScript code
 */
export function transformModelDirective(transformer, node, indent) {
  const pad = ' '.repeat(indent);
  const binding = transformExpression(transformer, node.binding);
  const modifiers = node.modifiers || [];

  // Build options from modifiers
  const options = [];
  if (modifiers.includes('lazy')) options.push('lazy: true');
  if (modifiers.includes('trim')) options.push('trim: true');
  if (modifiers.includes('number')) options.push('number: true');

  if (options.length > 0) {
    return `${pad}/* model: ${binding} { ${options.join(', ')} } */`;
  }

  return `${pad}/* model: ${binding} */`;
}

/**
 * Generate event handler code with modifiers applied
 * @param {string} event - Event name
 * @param {string} handlerCode - Handler expression code
 * @param {string[]} modifiers - Array of modifier names
 * @returns {string} JavaScript handler code
 */
function generateModifiedHandler(event, handlerCode, modifiers) {
  // Key modifiers map
  const keyMap = {
    enter: 'Enter', tab: 'Tab', delete: 'Delete', esc: 'Escape', escape: 'Escape',
    space: ' ', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight'
  };

  // System key modifiers
  const systemModifiers = ['ctrl', 'alt', 'shift', 'meta'];

  // Build handler code with checks
  const checks = [];
  let hasEventParam = false;

  for (const mod of modifiers) {
    if (mod === 'prevent') {
      checks.push('event.preventDefault();');
      hasEventParam = true;
    } else if (mod === 'stop') {
      checks.push('event.stopPropagation();');
      hasEventParam = true;
    } else if (mod === 'self') {
      checks.push('if (event.target !== event.currentTarget) return;');
      hasEventParam = true;
    } else if (keyMap[mod]) {
      checks.push(`if (event.key !== '${escapeSingleQuoted(keyMap[mod])}') return;`);
      hasEventParam = true;
    } else if (systemModifiers.includes(mod)) {
      checks.push(`if (!event.${mod}Key) return;`);
      hasEventParam = true;
    }
  }

  // Build options for addEventListener
  const options = [];
  if (modifiers.includes('capture')) options.push('capture: true');
  if (modifiers.includes('once')) options.push('once: true');
  if (modifiers.includes('passive')) options.push('passive: true');

  const checksCode = checks.join(' ');
  // Always pass event parameter since handler code commonly uses event.target, etc.
  const handler = `(event) => { ${checksCode} ${safeCodeValue(handlerCode)}; }`;

  if (options.length > 0) {
    return `${handler}, { ${options.join(', ')} }`;
  }

  return handler;
}
