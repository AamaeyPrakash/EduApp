// `$$display$$` is matched before `$inline$`; both may span several lines.
const MATH_SPANS = /(\$\$[\s\S]+?\$\$|\$[^$]+?\$)/;

// Matrices and other multi-row layouts are taller than any line of text, so they go on
// a line of their own.
const MULTI_ROW =
  /\\begin\{(?:array|[pbBvV]?matrix|smallmatrix|cases|aligned|gathered|split)\}/;
// An author's \displaystyle (big fractions, limits under sums) is kept for a formula
// on a line of its own; inside a sentence it would make the line much taller.
const DISPLAYSTYLE = /\\displaystyle(?![A-Za-z])/;
const DISPLAYSTYLES = /\\displaystyle(?![A-Za-z])\s*/g;
// Text that is only spacing and punctuation, e.g. the "." after a formula.
const FILLER = /^[\s,.;:!?]*$/;
// Punctuation straight after a formula that moves onto its own line goes with it.
const TRAILING_PUNCTUATION = /^\s*([,.;:!?]+)/;

// Inline formulas longer than this (in TeX characters) are split where TeX itself
// breaks a line inside a paragraph, so long equations wrap like words instead of
// scrolling sideways. Pieces are merged back up to MERGE_UP_TO characters.
const SPLIT_AFTER = 20;
const MERGE_UP_TO = 16;
// Commands whose effect runs on to the end of the formula; splitting would lose it.
const RUNS_ON =
  /\\(?:over|atop|choose|color|bf|rm|it|sf|tt|cal|scriptstyle|scriptscriptstyle|textstyle|tiny|small|normalsize|large|Large|LARGE|huge|Huge)(?![A-Za-z])/;
const TEX_TOKENS = /\\[A-Za-z]+|\\[^A-Za-z]|\s+|[^\\]/g;
const RELATION =
  /^(?:[=<>≤≥≠≈→⇒]|\\(?:le|leq|ge|geq|ne|neq|approx|equiv|sim|simeq|cong|propto|to|rightarrow|Rightarrow|leftarrow|Leftarrow|leftrightarrow|Leftrightarrow|longrightarrow|Longrightarrow|implies|iff|in|notin|subset|subseteq|supset|supseteq|ll|gg))$/;
const OPERATOR = /^(?:[+-]|\\(?:times|cdot|pm|mp|div|cup|cap))$/;
// After one of these, + or - is a sign (as in "= -1" or "\sin -x"), not an operator.
const NOT_OPERAND =
  /^(?:[{([,^_&]|\\(?:left|right|begin|end|not|frac|dfrac|tfrac|sqrt|sum|prod|int|oint|lim|sin|cos|tan|sec|csc|cot|log|ln|exp|max|min|quad|qquad))$/;

const isWrapped = (value, marker) =>
  value.length > marker.length * 2 &&
  value.startsWith(marker) &&
  value.endsWith(marker);

// Splits a long inline formula before top-level relations and operators and after
// top-level commas, never inside braces, brackets, |...| or \left...\right. Each piece is valid
// TeX on its own: pieces that start with an operator get "{}" so TeX spaces it as it
// would mid-formula, and pieces after a comma get the thin space TeX puts there.
export function splitFormula(tex) {
  if (tex.length <= SPLIT_AFTER || RUNS_ON.test(tex)) {
    return [tex];
  }
  const tokens = tex.match(TEX_TOKENS) || [];
  const pieces = [];
  let piece = '';
  let depth = 0;
  // |...| opens and closes with the same character, so bars alternate.
  let insideBars = false;
  let previous = null;
  let delimiterNext = false;
  const breakHere = prefix => {
    if (piece.trim()) {
      pieces.push(piece.trim());
      piece = prefix;
    }
  };
  for (const token of tokens) {
    if (/^\s+$/.test(token)) {
      piece += token;
      continue;
    }
    if (delimiterNext) {
      // The delimiter after \left or \right, e.g. "(" or "\{", isn't a group of its own.
      delimiterNext = false;
    } else if (token === '\\left' || token === '\\right') {
      depth += token === '\\left' ? 1 : -1;
      delimiterNext = true;
    } else if (token === '\\begin' || /^[{([]$/.test(token)) {
      depth += 1;
    } else if (token === '\\end' || /^[})\]]$/.test(token)) {
      depth -= 1;
    } else if (token === '|' || token === '\\|') {
      insideBars = !insideBars;
    } else if (
      depth === 0 &&
      !insideBars &&
      previous !== null &&
      previous !== '\\not'
    ) {
      const afterOperand =
        !RELATION.test(previous) &&
        !OPERATOR.test(previous) &&
        !NOT_OPERAND.test(previous);
      if (RELATION.test(token) && !RELATION.test(previous)) {
        breakHere('{}');
      } else if (OPERATOR.test(token) && afterOperand) {
        breakHere('{}');
      }
    }
    if (depth < 0) {
      return [tex];
    }
    piece += token;
    previous = token;
    if (token === ',' && depth === 0 && !insideBars) {
      breakHere('\\,');
    }
  }
  if (depth !== 0 || insideBars) {
    return [tex];
  }
  if (piece.trim() && piece.trim() !== '\\,') {
    pieces.push(piece.trim());
  }
  const merged = [];
  for (const next of pieces) {
    const last = merged[merged.length - 1];
    if (last !== undefined && last.length + next.length <= MERGE_UP_TO) {
      // Back in one formula, TeX spaces the operator or comma itself.
      merged[merged.length - 1] = `${last} ${next.replace(/^(?:\{\}|\\,)/, '')}`;
    } else {
      merged.push(next);
    }
  }
  return merged.length > 1 ? merged : [tex];
}

// Lays out one line of text and formulas: matrices, and \displaystyle formulas that
// are alone on their line, become display formulas; the rest lose \displaystyle and
// long ones are split into pieces (marked `continues`) so they can wrap.
function arrangeLine(tokens) {
  const formulaCount = tokens.filter(token => token.type === 'math').length;
  if (formulaCount === 0) {
    return [{ type: 'line', tokens }];
  }
  const alone =
    formulaCount === 1 &&
    tokens.every(token => token.type === 'math' || FILLER.test(token.value));
  const blocks = [];
  let line = [];
  const endLine = () => {
    const last = line[line.length - 1];
    if (last?.type === 'text') {
      last.value = last.value.trimEnd();
      if (!last.value) {
        line.pop();
      }
    }
    if (line.some(token => token.type === 'math' || token.value.trim())) {
      blocks.push({ type: 'line', tokens: line });
    }
    line = [];
  };
  let trimNext = false;
  tokens.forEach((token, index) => {
    if (token.type === 'text') {
      const value = trimNext ? token.value.trimStart() : token.value;
      trimNext = false;
      if (value) {
        line.push({ type: 'text', value });
      }
      return;
    }
    if (MULTI_ROW.test(token.value) || (alone && DISPLAYSTYLE.test(token.value))) {
      let math = token.value;
      const next = tokens[index + 1];
      const punctuation =
        next?.type === 'text' ? next.value.match(TRAILING_PUNCTUATION) : null;
      if (punctuation) {
        math += punctuation[1];
        next.value = next.value.slice(punctuation[0].length);
      }
      endLine();
      blocks.push({ type: 'display', math });
      trimNext = true;
      return;
    }
    const math = token.value.replace(DISPLAYSTYLES, '').trim();
    if (!math) {
      return;
    }
    splitFormula(math).forEach((value, pieceIndex) =>
      line.push(
        pieceIndex === 0
          ? { type: 'math', value }
          : { type: 'math', value, continues: true },
      ),
    );
  });
  endLine();
  return blocks;
}

// Splits text containing `$inline$` and `$$display$$` TeX into renderable lines.
// Returns blocks of `{ type: 'display', math }` or `{ type: 'line', tokens }`, where
// tokens are `{ type: 'text' | 'math', value }`. An empty line marks a paragraph gap.
// Formulas are arranged for a phone screen as described in arrangeLine.
export function parseMathContent(content) {
  const blocks = [];
  let tokens = [];
  let afterDisplay = false;
  const endLine = () => {
    blocks.push({ type: 'line', tokens });
    tokens = [];
  };

  String(content ?? '')
    .split(MATH_SPANS)
    .forEach(part => {
      if (!part) {
        return;
      }
      if (isWrapped(part, '$$')) {
        if (tokens.length > 0) {
          endLine();
        }
        blocks.push({ type: 'display', math: part.slice(2, -2).trim() });
        afterDisplay = true;
        return;
      }
      if (isWrapped(part, '$')) {
        // Line breaks inside a formula are just spacing to TeX.
        const math = part.slice(1, -1).replace(/\s+/g, ' ').trim();
        if (math) {
          tokens.push({ type: 'math', value: math });
        }
        afterDisplay = false;
        return;
      }
      // The line break right after display math is covered by its spacing.
      const text = afterDisplay ? part.replace(/^\n/, '') : part;
      afterDisplay = false;
      text.split('\n').forEach((piece, index) => {
        if (index > 0) {
          endLine();
        }
        if (piece) {
          tokens.push({ type: 'text', value: piece });
        }
      });
    });
  if (tokens.length > 0) {
    endLine();
  }
  return blocks.flatMap(block =>
    block.type === 'line' ? arrangeLine(block.tokens) : [block],
  );
}
