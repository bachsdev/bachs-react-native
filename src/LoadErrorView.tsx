import { Pressable, StyleSheet, Text, View } from 'react-native';
import { contrastForeground } from './appearance';

export type BachsLoadErrorViewProps = {
  message: string;
  textColor: string;
  mutedColor: string;
  buttonColor: string;
  compact?: boolean;
  onRetry: () => void;
};

/**
 * Native offline / unreachable-page fallback rendered when `/elements/mobile`
 * fails to load over the network.
 */
export function BachsLoadErrorView({
  message,
  textColor,
  mutedColor,
  buttonColor,
  compact = false,
  onRetry,
}: BachsLoadErrorViewProps) {
  const onButton = contrastForeground(buttonColor);
  return (
    <View style={[styles.container, compact && styles.containerCompact]}>
      <View style={[styles.badge, { borderColor: mutedColor }]}>
        <Text style={[styles.badgeText, { color: mutedColor }]}>!</Text>
      </View>
      <Text style={[styles.title, compact && styles.titleCompact, { color: textColor }]}>
        Couldn&apos;t load checkout
      </Text>
      <Text style={[styles.message, { color: mutedColor }]}>{message}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Try again"
        onPress={onRetry}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: buttonColor, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <Text style={[styles.buttonText, { color: onButton }]}>Try again</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 18,
  },
  containerCompact: {
    paddingVertical: 10,
  },
  badge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  badgeText: {
    fontSize: 15,
    fontWeight: '700',
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  titleCompact: {
    fontSize: 14,
  },
  message: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  button: {
    marginTop: 14,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    minHeight: 38,
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
});
