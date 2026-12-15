/**
 * Pulse Compiler - JavaScript minifier
 *
 * Used by compile({ minify: true }) and by pulse build.
 */

/**
 * Index after a quoted string starting at `start`
 * @param {string} code - Source
 * @param {number} start - Index of the opening quote
 * @returns {number}
 */
function skipString(code, start) {
  const quote = code[start];
  let i = start + 1;
  while (i < code.length) {
    const c = code[i];
    if (c === '\\') {
      i += 2;
    } else if (c === quote || c === '\n') {
      return i + 1;
    } else {
      i++;
    }
  }
  return i;
}

/**
 * Index after a template literal starting at `start`, nested `${...}`
 * expressions (with their own strings and templates) included
 * @param {string} code - Source
 * @param {number} start - Index of the opening backtick
 * @returns {number}
 */
function skipTemplate(code, start) {
  let i = start + 1;
  while (i < code.length) {
    const c = code[i];
    if (c === '\\') {
      i += 2;
    } else if (c === '`') {
      return i + 1;
    } else if (c === '$' && code[i + 1] === '{') {
      i = skipExpression(code, i + 2);
    } else {
      i++;
    }
  }
  return i;
}

/**
 * Index after the `}` closing an expression that starts at `start`
 * (inside `${...}`): braces, strings, templates and comments are followed
 * @param {string} code - Source
 * @param {number} start - Index after the opening `${`
 * @returns {number}
 */
function skipExpression(code, start) {
  let depth = 1;
  let i = start;
  while (i < code.length) {
    const c = code[i];
    if (c === '"' || c === "'") {
      i = skipString(code, i);
    } else if (c === '`') {
      i = skipTemplate(code, i);
    } else if (c === '/' && code[i + 1] === '/') {
      while (i < code.length && code[i] !== '\n') i++;
    } else if (c === '/' && code[i + 1] === '*') {
      const close = code.indexOf('*/', i + 2);
      i = close === -1 ? code.length : close + 2;
    } else {
      if (c === '{') depth++;
      else if (c === '}' && --depth === 0) return i + 1;
      i++;
    }
  }
  return i;
}

/**
 * Minify JavaScript code (simple minification: comments and whitespace).
 * String, template and regex literals are kept verbatim, template literals
 * with nested `\${...}` expressions included. Code relying on automatic
 * semicolon insertion across lines is not supported.
 * @param {string} code - JavaScript source
 * @returns {string} Minified code
 */
export function minifyJS(code) {
  // Extract strings and regexes to protect them from minification
  const preserved = [];
  const placeholder = '\x00PRE';

  // State machine to properly handle strings and regexes
  let result = '';
  let i = 0;

  while (i < code.length) {
    const char = code[i];
    const next = code[i + 1];

    // Skip single-line comments
    if (char === '/' && next === '/') {
      while (i < code.length && code[i] !== '\n') i++;
      continue;
    }

    // Skip multi-line comments
    if (char === '/' && next === '*') {
      i += 2;
      while (i < code.length - 1 && !(code[i] === '*' && code[i + 1] === '/')) i++;
      i += 2;
      continue;
    }

    // Handle string and template literals (kept verbatim)
    if (char === '"' || char === "'" || char === '`') {
      const end = char === '`' ? skipTemplate(code, i) : skipString(code, i);
      preserved.push(code.slice(i, end));
      result += placeholder + (preserved.length - 1) + '\x00';
      i = end;
      continue;
    }

    // Handle regex literals (after = : ( , [ ! & | ? ; { or keywords)
    if (char === '/') {
      // Look back to determine if this is a regex
      const lookback = result.slice(-20).trim();
      const isRegexContext = lookback === '' ||
        /[=:(\[,!&|?;{]$/.test(lookback) ||
        /\breturn$/.test(lookback) ||
        /\bthrow$/.test(lookback) ||
        /\btypeof$/.test(lookback);

      if (isRegexContext && next !== '/' && next !== '*') {
        let regex = char;
        i++;
        let inCharClass = false;
        while (i < code.length) {
          const c = code[i];
          regex += c;
          if (c === '\\' && i + 1 < code.length) {
            i++;
            regex += code[i];
          } else if (c === '[') {
            inCharClass = true;
          } else if (c === ']') {
            inCharClass = false;
          } else if (c === '/' && !inCharClass) {
            // End of regex, collect flags
            i++;
            while (i < code.length && /[gimsuvy]/.test(code[i])) {
              regex += code[i];
              i++;
            }
            break;
          }
          i++;
        }
        preserved.push(regex);
        result += placeholder + (preserved.length - 1) + '\x00';
        continue;
      }
    }

    result += char;
    i++;
  }

  // Apply minification to non-preserved parts
  let minified = result
    // Remove leading/trailing whitespace per line
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.length > 0)
    .join('\n')
    // Collapse multiple newlines
    .replace(/\n{2,}/g, '\n')
    // Remove spaces around punctuation. A line break is kept where it can end
    // a statement (automatic semicolon insertion): after a value, before a
    // token that can start a statement
    .replace(/[ \t]*([{;,:=(])\s*/g, '$1')
    .replace(/[ \t]*\}[ \t]*/g, '}')
    .replace(/\s*([};,:=)])/g, '$1')
    .replace(/\)[ \t]+/g, ')')
    // Collapse remaining whitespace, line breaks apart
    .replace(/[ \t]*\n\s*/g, '\n')
    .replace(/[ \t]+/g, ' ')
    // Spaces around operators (never joining + + or - -, which would read as ++ or --)
    .replace(/[ \t]*([<>*%&|?!^~])[ \t]*/g, '$1')
    .replace(/(\S)[ \t]+([+-])/g, (m, before, op) => (before === op ? m : before + op))
    .replace(/([+-])[ \t]+(\S)/g, (m, op, after) => (after === op ? m : op + after))
    // Line breaks that cannot end a statement: after an operator that needs
    // a right operand (not ++/--), or before a token that cannot start one
    .replace(/([[(,;:=?&|<>*%^!~{])\n/g, '$1')
    .replace(/([^+])\+\n/g, '$1+')
    .replace(/([^-])-\n/g, '$1-')
    .replace(/\n(?=[)\]}.,;:?=])/g, '')
    .trim();

  // Restore preserved strings and regexes
  minified = minified.replace(
    new RegExp(placeholder.replace('\x00', '\\x00') + '(\\d+)\\x00', 'g'),
    (_, index) => preserved[parseInt(index)]
  );

  return minified;
}

export default { minifyJS };
