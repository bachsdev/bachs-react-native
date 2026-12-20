import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native';

export function FrostedClosePill({
  pillAnim,
  onPress,
}: {
  pillAnim: Animated.Value;
  onPress: () => void;
}) {
  return (
    <Animated.View
      style={[
        styles.frostedPillWrap,
        {
          opacity: pillAnim,
          transform: [
            {
              scale: pillAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [0.92, 1],
              }),
            },
          ],
        },
      ]}
    >
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel="Close checkout"
        style={({ pressed }) => [styles.frostedPill, { opacity: pressed ? 0.85 : 1 }]}
      >
        <Text style={styles.frostedPillGlyph}>✕</Text>
        <Text style={styles.frostedPillText}>Close checkout</Text>
      </Pressable>
    </Animated.View>
  );
}

export function PaymentSheetHeader({
  merchantName,
  headlineAmount,
  textColor,
  mutedColor,
  placeholderColor,
  canDismiss,
  onDismissKeyboard,
  onClose,
}: {
  merchantName?: string;
  headlineAmount: string;
  textColor: string;
  mutedColor: string;
  placeholderColor: string;
  canDismiss: boolean;
  onDismissKeyboard: () => void;
  onClose: () => void;
}) {
  return (
    <Pressable onPress={onDismissKeyboard} accessible={false}>
      <View style={[styles.handle, { backgroundColor: mutedColor, opacity: 0.35 }]} />

      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          {merchantName ? (
            <Text style={[styles.merchantName, { color: mutedColor }]} numberOfLines={1}>
              {merchantName}
            </Text>
          ) : null}
          <View style={styles.headlineSlot}>
            {headlineAmount ? (
              <Text style={[styles.headlineAmount, { color: textColor }]} numberOfLines={1}>
                {headlineAmount}
              </Text>
            ) : (
              <View style={[styles.headlineSkeleton, { backgroundColor: placeholderColor }]} />
            )}
          </View>
        </View>

        <Pressable
          disabled={!canDismiss}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={({ pressed }) => [
            styles.closeButton,
            { opacity: !canDismiss ? 0.3 : pressed ? 0.6 : 1 },
          ]}
        >
          <Text style={[styles.closeGlyph, { color: mutedColor }]}>✕</Text>
        </Pressable>
      </View>
    </Pressable>
  );
}

export function PaymentSheetPayButton({
  visible,
  busy,
  label,
  primaryColor,
  onPrimaryColor,
  paySlotAnim,
  onPress,
}: {
  visible: boolean;
  busy: boolean;
  label: string;
  primaryColor: string;
  onPrimaryColor: string;
  paySlotAnim: Animated.Value;
  onPress: () => void;
}) {
  const paySlotHeight = paySlotAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 62],
  });

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={{ height: paySlotHeight, opacity: paySlotAnim, overflow: 'hidden' }}
    >
      <Pressable
        disabled={!visible || busy}
        onPress={onPress}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.payButton,
          {
            backgroundColor: primaryColor,
            opacity: busy ? 0.7 : pressed ? 0.88 : 1,
          },
        ]}
      >
        {busy ? (
          <ActivityIndicator size="small" color={onPrimaryColor} />
        ) : (
          <Text style={[styles.payButtonText, { color: onPrimaryColor }]}>{label}</Text>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  frostedPillWrap: {
    marginBottom: 12,
  },
  frostedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(22,22,24,0.88)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  frostedPillGlyph: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  frostedPillText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '600',
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 999,
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  headerText: {
    flex: 1,
    paddingRight: 12,
  },
  merchantName: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 2,
  },
  headlineSlot: {
    height: 28,
    justifyContent: 'center',
  },
  headlineAmount: {
    fontSize: 21,
    fontWeight: '800',
  },
  headlineSkeleton: {
    width: 128,
    height: 20,
    borderRadius: 6,
  },
  closeButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeGlyph: {
    fontSize: 18,
    fontWeight: '500',
  },
  payButton: {
    marginTop: 12,
    height: 50,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  payButtonText: {
    fontSize: 15.5,
    fontWeight: '700',
  },
});
