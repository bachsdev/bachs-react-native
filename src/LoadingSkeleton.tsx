import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import type { BachsLayout } from './appearance';

export function skeletonHeightFor(layout: BachsLayout = 'accordion', cardOnly = false): number {
  if (cardOnly) return 116;
  return layout === 'tabs' ? 248 : 236;
}

type Props = {
  layout?: BachsLayout;
  cardOnly: boolean;
  isDark: boolean;
};

/**
 * Pulsing placeholder shapes matching the form about to load, so the swap
 * from skeleton to live WebView causes minimal vertical movement.
 */
export function BachsLoadingSkeleton({ layout = 'accordion', cardOnly, isDark }: Props) {
  const pulse = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 750, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.45, duration: 750, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const fill = isDark ? '#262626' : '#F1F1F4';
  const line = isDark ? '#2E2E2E' : '#E6E6EA';

  if (cardOnly) {
    return (
      <Animated.View style={[styles.wrap, { opacity: pulse }]}>
        <View style={[styles.field, { backgroundColor: fill }]} />
        <View style={styles.splitRow}>
          <View style={[styles.field, styles.flex, { backgroundColor: fill }]} />
          <View style={[styles.field, styles.flex, { backgroundColor: fill }]} />
        </View>
      </Animated.View>
    );
  }

  if (layout === 'tabs') {
    return (
      <Animated.View style={[styles.wrap, { opacity: pulse }]}>
        <View style={styles.headerRow}>
          <View style={[styles.bar, { width: 112, height: 14, backgroundColor: fill }]} />
          <View style={[styles.bar, { width: 84, height: 30, borderRadius: 15, backgroundColor: fill }]} />
        </View>
        <View style={styles.tabRow}>
          {[68, 108, 72].map((w, idx) => (
            <View key={idx} style={[styles.tab, { borderColor: line }]}>
              <View style={[styles.bar, { width: 16, height: 16, borderRadius: 4, backgroundColor: fill }]} />
              <View style={[styles.bar, { width: w - 24, height: 12, backgroundColor: fill }]} />
            </View>
          ))}
        </View>
        <View style={[styles.bar, { width: 108, height: 13, backgroundColor: fill }]} />
        <View style={[styles.cardBox, { borderColor: line }]}>
          <View style={styles.cardRow}>
            <View style={[styles.bar, { width: '58%', height: 13, backgroundColor: fill }]} />
          </View>
          <View style={[styles.cardSplit, { borderTopColor: line }]}>
            <View style={[styles.cardHalf, { borderRightColor: line }]}>
              <View style={[styles.bar, { width: 58, height: 13, backgroundColor: fill }]} />
            </View>
            <View style={styles.cardHalf}>
              <View style={[styles.bar, { width: 42, height: 13, backgroundColor: fill }]} />
            </View>
          </View>
        </View>
      </Animated.View>
    );
  }

  return (
    <Animated.View style={[styles.wrap, { opacity: pulse }]}>
      <View style={styles.headerRow}>
        <View style={[styles.bar, { width: 112, height: 14, backgroundColor: fill }]} />
        <View style={[styles.bar, { width: 84, height: 30, borderRadius: 15, backgroundColor: fill }]} />
      </View>
      <View style={[styles.accordionBox, { borderColor: line }]}>
        {[114, 62, 54, 72].map((w, idx) => (
          <View
            key={idx}
            style={[
              styles.methodRow,
              idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: line },
            ]}
          >
            <View style={[styles.bar, { width: 20, height: 20, borderRadius: 5, backgroundColor: fill }]} />
            <View style={[styles.bar, { width: w, height: 14, backgroundColor: fill }]} />
          </View>
        ))}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    paddingVertical: 8,
    paddingHorizontal: 4,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bar: {
    borderRadius: 6,
  },
  field: {
    height: 48,
    borderRadius: 10,
  },
  splitRow: {
    flexDirection: 'row',
    gap: 12,
  },
  flex: {
    flex: 1,
  },
  tabRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 44,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: 8,
  },
  cardBox: {
    borderWidth: 1,
    borderRadius: 8,
    overflow: 'hidden',
  },
  cardRow: {
    height: 46,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  cardSplit: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  cardHalf: {
    flex: 1,
    height: 46,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  accordionBox: {
    borderWidth: 1,
    borderRadius: 10,
    overflow: 'hidden',
  },
  methodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    height: 44,
    paddingHorizontal: 14,
  },
});
