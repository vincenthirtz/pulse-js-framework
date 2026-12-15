/**
 * Transformer Style Module
 * Handles style block transformation with CSS scoping
 * @module pulse-js-framework/compiler/transformer/style
 */

/**
 * Transform style block with optional scoping
 * @param {Object} transformer - Transformer instance
 * @param {Object} styleBlock - Style block from AST
 * @returns {string} JavaScript code
 */
export function transformStyle(transformer, styleBlock) {
  const lines = ['// Styles'];

  if (styleBlock.parseError) {
    // Warn so users know the block's rules were dropped
    console.warn(`[pulse] CSS parse warning: falling back to raw mode — ${styleBlock.parseError}`);
  }

  if (transformer.scopeId) {
    lines.push(`const SCOPE_ID = '${transformer.scopeId}';`);
  }

  lines.push('const styles = `');

  // Collect all flattened rules (handles nesting)
  const flattenedRules = [];
  for (const rule of styleBlock.rules) {
    flattenStyleRule(transformer, rule, '', flattenedRules);
  }

  // Output all flattened rules
  for (const cssRule of flattenedRules) {
    lines.push(cssRule);
  }

  lines.push('`;');

  // Custom elements adopt their styles in their shadow root
  if (transformer.ast.element) {
    return lines.join('\n');
  }

  lines.push('');
  lines.push('// Inject styles');
  lines.push('const styleEl = document.createElement("style");');

  if (transformer.scopeId) {
    lines.push(`styleEl.setAttribute('data-p-scope', SCOPE_ID);`);
  }

  lines.push('styleEl.textContent = styles;');
  lines.push('document.head.appendChild(styleEl);');

  return lines.join('\n');
}

/**
 * Check if a selector is an @-rule (media query, keyframes, etc.)
 * @param {string} selector - CSS selector
 * @returns {boolean}
 */
function isAtRule(selector) {
  return selector.trim().startsWith('@');
}

/**
 * Check if a selector is @keyframes
 * @param {string} selector - CSS selector
 * @returns {boolean}
 */
function isKeyframesRule(selector) {
  return selector.trim().startsWith('@keyframes');
}

/**
 * Check if selector is @layer (CSS Cascade Layers)
 * @param {string} selector - CSS selector
 * @returns {boolean}
 */
function isLayerRule(selector) {
  return selector.trim().startsWith('@layer');
}

/**
 * Check if selector is @supports (CSS Feature Queries)
 * @param {string} selector - CSS selector
 * @returns {boolean}
 */
function isSupportsRule(selector) {
  return selector.trim().startsWith('@supports');
}

/**
 * Check if selector is @container (CSS Container Queries)
 * @param {string} selector - CSS selector
 * @returns {boolean}
 */
function isContainerRule(selector) {
  return selector.trim().startsWith('@container');
}

/**
 * Check if selector is a conditional group at-rule that can contain nested rules
 * These include @media, @supports, @container, @layer
 * @param {string} selector - CSS selector
 * @returns {boolean}
 */
function isConditionalGroupAtRule(selector) {
  const trimmed = selector.trim();
  return trimmed.startsWith('@media') ||
         trimmed.startsWith('@supports') ||
         trimmed.startsWith('@container') ||
         trimmed.startsWith('@layer') ||
         trimmed.startsWith('@scope') ||
         trimmed.startsWith('@document');
}

/**
 * Check if a selector is a keyframe step (from, to, or percentage)
 * @param {string} selector - CSS selector
 * @returns {boolean}
 */
function isKeyframeStep(selector) {
  const trimmed = selector.trim();
  return trimmed === 'from' || trimmed === 'to' || /^\d+(\.\d+)?%$/.test(trimmed);
}

/**
 * Flatten nested CSS rules by combining selectors
 * Handles CSS nesting by prepending parent selector to nested rules
 * Special handling for @-rules (media queries, keyframes, supports, container, layer, etc.)
 * @param {Object} transformer - Transformer instance
 * @param {Object} rule - CSS rule from AST
 * @param {string} parentSelector - Parent selector to prepend (empty for top-level)
 * @param {Array<string>} output - Array to collect flattened CSS rules
 * @param {string} atRuleWrapper - Optional @-rule wrapper (e.g., "@media (max-width: 768px)")
 * @param {boolean} inKeyframes - Whether we're inside @keyframes (don't scope keyframe steps)
 */
export function flattenStyleRule(transformer, rule, parentSelector, output, atRuleWrapper = '', inKeyframes = false) {
  const selector = rule.selector;

  // Check if this is an @-rule
  if (isAtRule(selector)) {
    const isKeyframes = isKeyframesRule(selector);
    const isLayer = isLayerRule(selector);
    const isConditionalGroup = isConditionalGroupAtRule(selector);

    // @keyframes should be output as a complete block, not flattened
    if (isKeyframes) {
      const lines = [];
      // Wrap in existing @-rule if present
      if (atRuleWrapper) {
        lines.push(`  ${atRuleWrapper} {`);
        lines.push(`    ${selector} {`);
        for (const nested of rule.nestedRules) {
          lines.push(`      ${nested.selector} {`);
          for (const prop of nested.properties) {
            lines.push(`        ${prop.name}: ${prop.value};`);
          }
          lines.push('      }');
        }
        lines.push('    }');
        lines.push('  }');
      } else {
        lines.push(`  ${selector} {`);
        for (const nested of rule.nestedRules) {
          lines.push(`    ${nested.selector} {`);
          for (const prop of nested.properties) {
            lines.push(`      ${prop.name}: ${prop.value};`);
          }
          lines.push('    }');
        }
        lines.push('  }');
      }
      output.push(lines.join('\n'));
      return;
    }

    // @layer - output with its content, support both named layers and anonymous layer blocks
    if (isLayer) {
      // Check if it's just a layer statement (@layer name;) or a layer block (@layer name { ... })
      if (rule.nestedRules.length === 0 && rule.properties.length === 0) {
        // Layer order statement: @layer base, components, utilities;
        output.push(`  ${selector};`);
        return;
      }

      // Layer block with content
      const lines = [];

      if (atRuleWrapper) {
        lines.push(`  ${atRuleWrapper} {`);
        lines.push(`    ${selector} {`);
      } else {
        lines.push(`  ${selector} {`);
      }

      // Process nested rules within the layer
      const nestedOutput = [];
      for (const nested of rule.nestedRules) {
        flattenStyleRule(transformer, nested, '', nestedOutput, '', false);
      }

      // Add nested output with proper indentation
      const baseIndent = atRuleWrapper ? '    ' : '  ';
      for (const nestedRule of nestedOutput) {
        // Adjust indentation for nested rules
        const reindented = nestedRule.split('\n').map(line => baseIndent + line.trim()).join('\n');
        lines.push(reindented);
      }

      if (atRuleWrapper) {
        lines.push('    }');
        lines.push('  }');
      } else {
        lines.push('  }');
      }
      output.push(lines.join('\n'));
      return;
    }

    // Conditional group @-rules (@media, @supports, @container) wrap their nested rules
    // They can be nested inside each other
    if (isConditionalGroup) {
      // For nested conditional groups, build a properly structured wrapper array
      // so closing braces are correctly generated
      const wrappers = atRuleWrapper ? [atRuleWrapper, selector] : [selector];

      for (const nested of rule.nestedRules) {
        flattenStyleRule(transformer, nested, parentSelector, output, wrappers, false);
      }
      return;
    }

    // Other @-rules (unknown) - output as-is with nested content
    for (const nested of rule.nestedRules) {
      flattenStyleRule(transformer, nested, '', output, selector, false);
    }
    return;
  }

  // Build the full selector by combining parent and current
  let fullSelector = selector;

  if (parentSelector) {
    // Handle & (parent reference) in nested selectors
    if (selector.includes('&')) {
      // Replace & with parent selector
      fullSelector = selector.replace(/&/g, parentSelector);
    } else {
      // Combine parent and child with space (descendant combinator)
      fullSelector = `${parentSelector} ${selector}`;
    }
  }

  // Apply scope to selector if enabled (but not for keyframe steps)
  let scopedSelector = fullSelector;
  if (transformer.scopeId && !inKeyframes && !isKeyframeStep(selector)) {
    scopedSelector = scopeStyleSelector(transformer, fullSelector);
  }

  // Only output rule if it has properties
  if (rule.properties.length > 0) {
    const lines = [];

    // If wrapped in an @-rule, output the wrapper(s)
    if (atRuleWrapper) {
      const wrappers = Array.isArray(atRuleWrapper) ? atRuleWrapper : [atRuleWrapper];
      const baseIndent = '  ';
      for (let w = 0; w < wrappers.length; w++) {
        lines.push(`${baseIndent}${'  '.repeat(w)}${wrappers[w]} {`);
      }
      const contentIndent = baseIndent + '  '.repeat(wrappers.length);
      lines.push(`${contentIndent}${scopedSelector} {`);
      for (const prop of rule.properties) {
        lines.push(`${contentIndent}  ${prop.name}: ${prop.value};`);
      }
      lines.push(`${contentIndent}}`);
      // Close wrappers in reverse order
      for (let w = wrappers.length - 1; w >= 0; w--) {
        lines.push(`${baseIndent}${'  '.repeat(w)}}`);
      }
    } else {
      lines.push(`  ${scopedSelector} {`);
      for (const prop of rule.properties) {
        lines.push(`    ${prop.name}: ${prop.value};`);
      }
      lines.push('  }');
    }

    output.push(lines.join('\n'));
  }

  // Recursively flatten nested rules with combined selector
  for (const nested of rule.nestedRules) {
    flattenStyleRule(transformer, nested, fullSelector, output, atRuleWrapper, inKeyframes);
  }
}

/**
 * Split a CSS selector into tokens, preserving combinators (>, +, ~) as separate tokens.
 * Uses a linear scan instead of a regex split to avoid ReDoS on inputs with many spaces.
 * @param {string} selector - A single CSS selector (no commas)
 * @returns {string[]} Array of tokens (selectors and combinators)
 */
function splitSelectorTokens(selector) {
  const tokens = [];
  let current = '';
  let i = 0;

  while (i < selector.length) {
    const ch = selector[i];

    // Check for combinator characters
    if (ch === '>' || ch === '+' || ch === '~') {
      // Push any accumulated selector token
      if (current.trim()) {
        tokens.push(current.trim());
        current = '';
      }
      // Push the combinator (with surrounding spaces for formatting)
      tokens.push(` ${ch} `);
      i++;
      // Skip trailing whitespace after combinator
      while (i < selector.length && /\s/.test(selector[i])) i++;
      continue;
    }

    // Check for whitespace (descendant combinator)
    if (/\s/.test(ch)) {
      // Consume all consecutive whitespace
      while (i < selector.length && /\s/.test(selector[i])) i++;
      // Check if whitespace is followed by a combinator
      if (i < selector.length && (selector[i] === '>' || selector[i] === '+' || selector[i] === '~')) {
        // Don't push a space token; the combinator loop iteration will handle it
        if (current.trim()) {
          tokens.push(current.trim());
          current = '';
        }
        continue;
      }
      // Plain whitespace = descendant combinator (space between selectors)
      if (current.trim()) {
        tokens.push(current.trim());
        current = '';
      }
      // Push an empty string that will become a space separator
      tokens.push(' ');
      continue;
    }

    current += ch;
    i++;
  }

  // Push final token
  if (current.trim()) {
    tokens.push(current.trim());
  }

  return tokens.filter(t => t !== '');
}

/**
 * Add scope to CSS selector
 * .container -> .container.p123abc
 * div -> div.p123abc
 * .a .b -> .a.p123abc .b.p123abc
 * .a > .b -> .a.p123abc > .b.p123abc (preserves combinators)
 * .a + .b -> .a.p123abc + .b.p123abc
 * .a ~ .b -> .a.p123abc ~ .b.p123abc
 * @media (max-width: 900px) -> @media (max-width: 900px) (unchanged)
 * :root, body, *, html -> unchanged (global selectors)
 * @param {Object} transformer - Transformer instance
 * @param {string} selector - CSS selector
 * @returns {string} Scoped selector
 */
export function scopeStyleSelector(transformer, selector) {
  if (!transformer.scopeId) return selector;

  // Don't scope at-rules (media queries, keyframes, etc.)
  if (selector.startsWith('@')) {
    return selector;
  }

  // Global selectors that should not be scoped
  const globalSelectors = new Set([':root', 'body', 'html', '*']);

  // Check if entire selector is a global selector (possibly with classes like body.dark)
  const trimmed = selector.trim();
  const baseSelector = trimmed.split(/[.#\[:\s]/)[0];
  if (globalSelectors.has(baseSelector) || globalSelectors.has(trimmed)) {
    return selector;
  }

  // CSS combinators that should be preserved
  const combinators = new Set(['>', '+', '~']);

  // Split by comma for multiple selectors
  return selector.split(',').map(part => {
    part = part.trim();

    // Split selector into tokens, preserving CSS combinators (>, +, ~).
    // Uses a programmatic approach instead of a single regex to avoid ReDoS.
    const tokens = splitSelectorTokens(part);
    const result = [];

    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i].trim();

      // Check if this is a combinator (>, +, ~)
      if (combinators.has(token)) {
        result.push(` ${token} `);
        continue;
      }

      // Whitespace-only token = descendant combinator (space between selectors)
      if (!token) {
        result.push(' ');
        continue;
      }

      // Check if this segment is a global selector
      const segmentBase = token.split(/[.#\[]/)[0];
      if (globalSelectors.has(segmentBase) || globalSelectors.has(token)) {
        result.push(token);
        continue;
      }

      // Handle :has(), :is(), :where(), :not() - scope selectors inside
      if (token.includes(':has(') || token.includes(':is(') ||
          token.includes(':where(') || token.includes(':not(')) {
        result.push(scopePseudoClassSelector(transformer, token));
        continue;
      }

      // Skip pseudo-elements and pseudo-classes at the end
      const pseudoMatch = token.match(/^([^:]+)(:.+)?$/);
      if (pseudoMatch) {
        const base = pseudoMatch[1];
        const pseudo = pseudoMatch[2] || '';

        // Skip if it's just a pseudo selector (like :root)
        if (!base || globalSelectors.has(`:${pseudo.slice(1)}`)) {
          result.push(token);
          continue;
        }

        // Add scope class
        result.push(`${base}.${transformer.scopeId}${pseudo}`);
        continue;
      }
      result.push(`${token}.${transformer.scopeId}`);
    }

    return result.join('');
  }).join(', ');
}

/**
 * Scope selectors inside functional pseudo-classes like :has(), :is(), :where(), :not()
 * @param {Object} transformer - Transformer instance
 * @param {string} selector - Selector containing functional pseudo-class
 * @returns {string} Scoped selector
 */
function scopePseudoClassSelector(transformer, selector) {
  // Match functional pseudo-classes: :has(), :is(), :where(), :not()
  // Use balanced parenthesis matching to handle nested pseudo-classes like :not(:hover)
  const pattern = /:(has|is|where|not)\(/g;
  let result = '';
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(selector)) !== null) {
    result += selector.slice(lastIndex, match.index);
    const pseudoClass = match[1];
    const innerStart = match.index + match[0].length;

    // Find matching closing paren with depth tracking
    let depth = 1;
    let i = innerStart;
    for (; i < selector.length && depth > 0; i++) {
      if (selector[i] === '(') depth++;
      else if (selector[i] === ')') depth--;
    }

    const inner = selector.slice(innerStart, i - 1);
    const scopedInner = scopeStyleSelector(transformer, inner);
    result += `:${pseudoClass}(${scopedInner})`;
    lastIndex = i;
    pattern.lastIndex = i;
  }

  result += selector.slice(lastIndex);
  return result;
}
