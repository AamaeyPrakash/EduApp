import React, { Component, useMemo, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { type, useTheme } from '../theme';
import { parseMathContent } from '../lib/mathContent';
import { texToSpeech } from '../lib/mathSpeech';
import MathView from './MathView';

// Words keep their trailing space so they can wrap around inline formulas.
const splitWords = value => value.match(/\S+\s*|\s+/g) || [];

// Punctuation straight after a formula stays on its line: "$x$, where" never puts
// the comma at the start of the next line.
const LEADING_PUNCTUATION = /^[,.;:!?)\]]+\s*/;

// What a screen reader says for a line: its text, with formulas read out in words.
const spokenLine = tokens =>
  tokens
    .map(token =>
      token.type === 'math'
        ? `${token.continues ? ' ' : ''}${texToSpeech(token.value)}`
        : token.value,
    )
    .join('');

// How far the text baseline sits below the middle of a line, which MathView needs to
// line formulas up with the words. It only depends on the text style and font scale,
// so one measurement serves every line that shares them.
const baselines = new Map();

function useTextBaseline(textStyle) {
  const { fontScale } = useWindowDimensions();
  const key = `${fontScale} ${JSON.stringify(
    StyleSheet.flatten(textStyle) ?? null,
  )}`;
  const [, setMeasured] = useState(null);
  const baseline = baselines.get(key);
  const onTextLayout =
    baseline === undefined
      ? ({ nativeEvent }) => {
          const line = nativeEvent.lines[0];
          if (line) {
            // Both platforms report ascender and descender as the baseline's
            // distance from the top and the bottom of the line.
            const value = (line.ascender - line.descender) / 2;
            baselines.set(key, value);
            setMeasured(value);
          }
        }
      : undefined;
  return [baseline, onTextLayout];
}

// If anything goes wrong while drawing formulas, show the raw text instead of crashing
// the whole screen.
class MathErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    if (__DEV__) {
      console.warn('MathText failed to render', error);
    }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function Line({ tokens, textStyle, color }) {
  const [baseline, onTextLayout] = useTextBaseline(textStyle);
  const { fontScale } = useWindowDimensions();
  if (tokens.length === 0) {
    return <View style={styles.paragraphGap} />;
  }
  if (!tokens.some(token => token.type === 'math')) {
    return (
      <Text style={[styles.text, { color }, textStyle]}>
        {tokens.map(token => token.value).join('')}
      </Text>
    );
  }
  // A formula takes up at least a line of text, so lines of formulas are spaced like
  // lines of words. Text line heights grow with the system text size.
  const { lineHeight } = StyleSheet.flatten([styles.text, textStyle]);
  const slot = lineHeight ? { minHeight: lineHeight * fontScale } : null;
  // The first word on the line takes the baseline measurement, if one is needed.
  let measure = onTextLayout;
  const takeMeasure = () => {
    const handler = measure;
    measure = undefined;
    return handler;
  };
  const items = [];
  let carried = '';
  tokens.forEach((token, tokenIndex) => {
    if (token.type === 'math') {
      const next = tokens[tokenIndex + 1];
      const punctuation =
        next?.type === 'text'
          ? next.value.match(LEADING_PUNCTUATION)?.[0]
          : null;
      // Pieces of one split formula sit together, spaced by TeX itself, and
      // punctuation sits straight after its formula.
      const formula = (
        <MathView
          key={`math-${tokenIndex}`}
          math={token.value}
          baseline={baseline}
          style={[
            styles.inlineMath,
            token.continues && styles.joinedBefore,
            (next?.continues || punctuation) && styles.joinedAfter,
          ]}
        />
      );
      if (punctuation) {
        carried = punctuation;
        items.push(
          <View key={`math-${tokenIndex}`} style={styles.attached}>
            {formula}
            <Text
              style={[styles.text, { color }, textStyle]}
              onTextLayout={takeMeasure()}
            >
              {punctuation}
            </Text>
          </View>,
        );
      } else {
        items.push(
          <View key={`math-${tokenIndex}`} style={[styles.slot, slot]}>
            {formula}
          </View>,
        );
      }
      return;
    }
    const text = token.value.slice(carried.length);
    carried = '';
    splitWords(text).forEach((word, wordIndex) =>
      items.push(
        <Text
          key={`text-${tokenIndex}-${wordIndex}`}
          style={[styles.text, { color }, textStyle]}
          onTextLayout={takeMeasure()}
        >
          {word}
        </Text>,
      ),
    );
  });
  return (
    <View
      style={styles.inlineRow}
      accessible
      accessibilityLabel={spokenLine(tokens)}
    >
      {items}
    </View>
  );
}

// Text with TeX formulas, e.g. "Solve $x^2 = 4$" or "$$\int_0^1 x\,dx$$".
export default function MathText({ content, style, textStyle }) {
  const { colors } = useTheme();
  const blocks = useMemo(() => parseMathContent(content), [content]);
  return (
    <MathErrorBoundary
      fallback={
        <Text style={[styles.text, { color: colors.label }, textStyle]}>
          {content}
        </Text>
      }
    >
      <View style={[styles.container, style]}>
        {blocks.map((block, index) =>
          block.type === 'display' ? (
            <View
              key={index}
              style={styles.displayRow}
              accessible
              accessibilityLabel={texToSpeech(block.math)}
            >
              <MathView math={block.math} display />
            </View>
          ) : (
            <Line
              key={index}
              tokens={block.tokens}
              textStyle={textStyle}
              color={colors.label}
            />
          ),
        )}
      </View>
    </MathErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  text: {
    ...type.body,
    lineHeight: 25,
  },
  inlineRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  inlineMath: {
    marginHorizontal: 2,
  },
  joinedBefore: {
    marginLeft: 0,
  },
  joinedAfter: {
    marginRight: 0,
  },
  slot: {
    justifyContent: 'center',
    maxWidth: '100%',
  },
  attached: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: '100%',
  },
  displayRow: {
    width: '100%',
    alignItems: 'center',
    marginVertical: 10,
  },
  paragraphGap: {
    height: 8,
  },
});
