import { parseMathContent, splitFormula } from '../src/lib/mathContent';

const text = value => ({ type: 'text', value });
const math = value => ({ type: 'math', value });
const piece = value => ({ type: 'math', value, continues: true });
const line = (...tokens) => ({ type: 'line', tokens });
const display = value => ({ type: 'display', math: value });

describe('parseMathContent', () => {
  it('keeps plain text as one line', () => {
    expect(parseMathContent('Find the mean.')).toEqual([
      line(text('Find the mean.')),
    ]);
  });

  it('splits inline formulas out of the text', () => {
    expect(parseMathContent('Solve $x^2 = 4$ for $x$.')).toEqual([
      line(
        text('Solve '),
        math('x^2 = 4'),
        text(' for '),
        math('x'),
        text('.'),
      ),
    ]);
  });

  it('puts display formulas on their own block without extra gaps', () => {
    expect(
      parseMathContent(
        'We get\n$$\\int_0^1 x\\,dx$$\nso the area is $\\frac{1}{2}$.',
      ),
    ).toEqual([
      line(text('We get')),
      { type: 'display', math: '\\int_0^1 x\\,dx' },
      line(text('so the area is '), math('\\frac{1}{2}'), text('.')),
    ]);
  });

  it('allows inline formulas that span several lines', () => {
    expect(parseMathContent('Sum $\n1+2+\\ldots\n$ is')).toEqual([
      line(text('Sum '), math('1+2+\\ldots'), text(' is')),
    ]);
  });

  it('marks blank lines as paragraph gaps', () => {
    expect(parseMathContent('First\n\nSecond')).toEqual([
      line(text('First')),
      line(),
      line(text('Second')),
    ]);
  });

  it('leaves an unmatched dollar sign as text', () => {
    expect(parseMathContent('Costs $5 each')).toEqual([
      line(text('Costs $5 each')),
    ]);
  });

  it('handles empty content', () => {
    expect(parseMathContent('')).toEqual([]);
    expect(parseMathContent(undefined)).toEqual([]);
  });

  it('moves a matrix out of the sentence, taking its punctuation', () => {
    expect(
      parseMathContent('Let $A=\\begin{bmatrix}1&2\\end{bmatrix}$, then'),
    ).toEqual([
      line(text('Let')),
      display('A=\\begin{bmatrix}1&2\\end{bmatrix},'),
      line(text('then')),
    ]);
  });

  it('shows a \\displaystyle formula alone on its line as display maths', () => {
    expect(parseMathContent('Hence\n$\\displaystyle \\frac{1}{2}$.')).toEqual([
      line(text('Hence')),
      display('\\displaystyle \\frac{1}{2}.'),
    ]);
  });

  it('drops \\displaystyle from formulas inside a sentence', () => {
    expect(
      parseMathContent('So $\\displaystyle \\frac{1}{2}$ is half.'),
    ).toEqual([line(text('So '), math('\\frac{1}{2}'), text(' is half.'))]);
  });

  it('splits long inline formulas into pieces that can wrap', () => {
    expect(
      parseMathContent(
        'Then $8! - 6! \\times 3! = 6!(7 \\times 8 - 6) = 2 \\times 6!(28 - 3)$ here',
      ),
    ).toEqual([
      line(
        text('Then '),
        math('8! - 6!'),
        piece('{}\\times 3!'),
        piece('{}= 6!(7 \\times 8 - 6)'),
        piece('{}= 2'),
        piece('{}\\times 6!(28 - 3)'),
        text(' here'),
      ),
    ]);
  });
});

describe('splitFormula', () => {
  it('leaves short formulas whole', () => {
    expect(splitFormula('x^2 + 2x + 1 = 0')).toEqual(['x^2 + 2x + 1 = 0']);
  });

  it('never splits inside brackets or |...|', () => {
    expect(splitFormula('|3-9|+|4-9|+|5-9|+|6-9| = 18')).toEqual([
      '|3-9| +|4-9|',
      '{}+|5-9| +|6-9|',
      '{}= 18',
    ]);
    expect(splitFormula('f(a, b, c) + g(x - 1, y) = h_{n-1}')).toEqual([
      'f(a, b, c)',
      '{}+ g(x - 1, y)',
      '{}= h_{n-1}',
    ]);
  });

  it('breaks lists after their commas', () => {
    expect(splitFormula('\\{(1,4),(1,5),(1,6),(2,4),(2,5)\\}')).toEqual([
      '\\{(1,4), (1,5),',
      '\\,(1,6), (2,4),',
      '\\,(2,5)\\}',
    ]);
  });

  it('keeps \\not= together and leaves run-on commands alone', () => {
    expect(splitFormula('x \\not= y + z + w + v + u + t')[0]).toBe(
      'x \\not= y + z',
    );
    expect(splitFormula('a \\over b + c + d + e + f + g')).toEqual([
      'a \\over b + c + d + e + f + g',
    ]);
  });

  it('treats a sign after a relation as part of the number', () => {
    expect(splitFormula('a + b + c + d + e = -1')).toEqual([
      'a + b + c + d',
      '{}+ e = -1',
    ]);
  });
});
