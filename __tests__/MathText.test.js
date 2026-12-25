import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import MathText from '../src/components/MathText';
import { baselineMargins } from '../src/components/MathView';

// Use the real renderer (MathJax → SVG) instead of the global test mock.
jest.unmock('../src/components/MathView');

const svgs = container =>
  container.queryAll(node => node.type === 'RNSVGSvgView');
const svgCount = container => svgs(container).length;
const styleOf = node => StyleSheet.flatten(node.props.style);

it('draws inline and display formulas as SVG next to the text', async () => {
  const { container } = await render(
    <MathText content={'Solve $x^2 = 4$.\n$$\\frac{1}{2}$$'} />,
  );

  expect(screen.getByText('Solve ')).toBeOnTheScreen();
  expect(svgCount(container)).toBe(2);
});

it('draws each piece of a long split formula', async () => {
  const { container } = await render(
    <MathText content={'So $a + b + c + d + e = -1$.'} />,
  );

  // "a + b + c + d" and "{}+ e = -1".
  expect(svgCount(container)).toBe(2);
});

it('draws each formula at its exact size', async () => {
  const { container } = await render(<MathText content={'Solve $x^2 = 4$'} />);
  const [svg] = svgs(container);

  // react-native-svg would round a size in dp down, so a box holds the exact size.
  expect(styleOf(svg)).toMatchObject({ width: '100%', height: '100%' });
  expect(styleOf(svg.parent)).toMatchObject({
    width: expect.any(Number),
    height: expect.any(Number),
  });
});

it('puts punctuation straight after a formula', async () => {
  const { container } = await render(
    <MathText content={'It is $8.24$. Then $x$ is'} />,
  );
  const [beforeStop, beforeWord] = svgs(container).map(svg =>
    styleOf(svg.parent),
  );

  expect(beforeStop.marginRight).toBe(0);
  expect(beforeWord).toMatchObject({ marginHorizontal: 2 });
  expect(beforeWord.marginRight).toBeUndefined();
});

it('spaces lines of formulas like lines of text', async () => {
  const { container } = await render(
    <MathText content={'$x_i: 3, 6$\n$f_i: 3, 4$'} />,
  );
  const { fontScale } = Dimensions.get('window');

  expect(svgCount(container)).toBe(2);
  svgs(container).forEach(svg => {
    // 25 dp is the body text's line height.
    expect(styleOf(svg.parent.parent).minHeight).toBe(25 * fontScale);
  });
});

describe('baselineMargins', () => {
  // The text baseline sits 5.8 dp below the middle of the line.
  it('moves a formula that sits too high down', () => {
    // y: 12.4 dp tall, 3.9 dp of it below its baseline.
    expect(baselineMargins(12.4, 3.9, 5.8).marginTop).toBeCloseTo(7);
  });

  it('moves a formula that sits too low up', () => {
    // x^2: 16.3 dp tall, 0.2 dp below its baseline.
    expect(baselineMargins(16.3, 0.2, 5.8).marginBottom).toBeCloseTo(4.3);
  });
});

it('shows the raw TeX when a formula cannot be parsed', async () => {
  const { container } = await render(
    <MathText content={'Broken $\\frac{1}{$ here'} />,
  );

  expect(screen.getByText('\\frac{1}{')).toBeOnTheScreen();
  expect(svgCount(container)).toBe(0);
});
