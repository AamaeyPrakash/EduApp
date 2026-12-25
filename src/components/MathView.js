import React, { useMemo } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SvgFromXml } from 'react-native-svg';
import '../lib/mathjaxVersion';
import { mathViewRender } from 'react-native-math-view/src/hooks';
import { useTheme } from '../theme';

// Renders a TeX formula as SVG using react-native-math-view's JavaScript renderer on both
// platforms. The library's native Android view can't run on the New Architecture, and
// its own JS fallback converts formulas synchronously, which freezes long lists. This
// converts after the first paint instead (conversions are cached per formula).

// MathJax draws the border of a framed table (\begin{array}{|c|c|}) as a rect that
// relies on its CSS for `fill: none`; without that the rect fills with the text colour.
const unfillFrames = svg =>
  svg.replace(/<rect(?=[^>]*data-frame)/g, '<rect fill="none"');

// Body text is 17 pt; MathJax's ex is half its em.
const EM = 17;
// Narrowest place a formula appears: a solution panel inside a question card.
const NARROWEST_INSET = 96;
// MathJax's SVG says how far the formula reaches below its baseline, in ex.
const VERTICAL_ALIGN = /vertical-align:\s*(-?[\d.]+)ex/;

// MathText centres inline formulas on the line, like the words around them. These
// margins move a formula of the given height so that its baseline, `depth` above its
// bottom edge, lands on the text's, which sits `baseline` below the middle of the line.
// Margins (unlike a transform) also make the line taller when the formula needs room.
export function baselineMargins(height, depth, baseline) {
  const shift = baseline - (height / 2 - depth);
  return shift > 0 ? { marginTop: 2 * shift } : { marginBottom: -2 * shift };
}

const SvgMath = mathViewRender(
  ({ svg, size, color, style, scrollAfter, baseline, ex }, ref) => {
    const scrolls = size.width > scrollAfter;
    const depth = -parseFloat(svg.match(VERTICAL_ALIGN)?.[1] ?? 0) * ex;
    const aligned =
      baseline === undefined
        ? null
        : baselineMargins(size.height, depth, baseline);
    // react-native-svg rounds a size given in dp down to a whole number and shrinks the
    // drawing to fit, leaving blank space at its sides. So the exact size goes on a
    // view and the drawing fills it.
    const box = { width: size.width, height: size.height };
    const image = (
      <View
        // Inside the scroll view it keeps its full width.
        style={scrolls ? [style, box] : [styles.contain, style, aligned, box]}
      >
        <SvgFromXml
          ref={ref}
          xml={unfillFrames(svg)}
          width="100%"
          height="100%"
          color={color}
          // Replaces the CSS that MathJax puts on its svg element.
          style={null}
        />
      </View>
    );
    if (!scrolls) {
      return image;
    }
    // Too wide to be sure it fits: keep it full size and let it scroll sideways
    // rather than shrinking it until it's unreadable.
    return (
      <ScrollView
        horizontal
        style={[
          styles.scroll,
          { width: size.width, height: size.height },
          aligned,
        ]}
        contentContainerStyle={styles.scrollContent}
        showsHorizontalScrollIndicator
        persistentScrollbar
      >
        {image}
      </ScrollView>
    );
  },
  { async: true },
);

function RawTeX({ math, style }) {
  const { colors } = useTheme();
  return (
    <Text style={[styles.raw, { color: colors.label }, style]}>{math}</Text>
  );
}

// `display` sets display-style maths ($$...$$): larger fractions, limits under sums.
// Formulas follow the system text size, like the text around them. For inline
// formulas, `baseline` is how far the surrounding text's baseline sits below the
// middle of its line (see MathText); without it the formula stays centred.
export default function MathView({
  math,
  color,
  style,
  display = false,
  baseline,
}) {
  const { colors } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const scale = Math.min(fontScale || 1, 2);
  const config = useMemo(
    () => ({ em: EM * scale, ex: (EM * scale) / 2, inline: !display }),
    [scale, display],
  );
  // React 19 ignores defaultProps on function components, so the library's defaults
  // (colour, error fallback) are passed explicitly here.
  return (
    <SvgMath
      math={math}
      config={config}
      color={color ?? colors.label}
      style={style}
      scrollAfter={width - NARROWEST_INSET}
      baseline={display ? undefined : baseline}
      ex={config.ex}
      renderError={RawTeX}
    />
  );
}

const styles = StyleSheet.create({
  contain: {
    maxWidth: '100%',
  },
  scroll: {
    maxWidth: '100%',
    flexGrow: 0,
  },
  scrollContent: {
    alignItems: 'center',
  },
  raw: {
    fontSize: 15,
    fontFamily: Platform.select({ ios: 'Courier', default: 'monospace' }),
  },
});
