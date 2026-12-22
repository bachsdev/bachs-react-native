import { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';

export type BachsConfirmOverlayProps = {
  title: string;
  message: string;
  stayLabel: string;
  leaveLabel: string;
  isDark: boolean;
  surfaceColor: string;
  textColor: string;
  mutedColor: string;
  primaryColor: string;
  onPrimaryColor: string;
  onStay: () => void;
  onLeave: () => void;
};

/** The "leave this payment?" card, drawn to match the web checkout. */
export function BachsConfirmOverlay({
  title,
  message,
  stayLabel,
  leaveLabel,
  isDark,
  surfaceColor,
  textColor,
  mutedColor,
  primaryColor,
  onPrimaryColor,
  onStay,
  onLeave,
}: BachsConfirmOverlayProps) {
  // Colours and corners come from the web checkout (lib/color.ts, .sheet, .btn).
  const lineStrong = isDark ? '#3D3D3D' : '#DFDFDF';
  const danger = isDark ? '#F0616F' : '#C8283A';
  const dangerSoft = isDark ? '#2F1619' : '#FDF0F1';
  const dangerLine = isDark ? '#684649' : '#DAB3B7';

  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(enter, {
      toValue: 1,
      duration: 240,
      easing: Easing.bezier(0.2, 0.8, 0.2, 1),
      useNativeDriver: true,
    }).start();
  }, [enter]);

  return (
    <Animated.View
      style={[
        styles.backdrop,
        { backgroundColor: isDark ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.32)', opacity: enter },
      ]}
    >
      <Pressable style={StyleSheet.absoluteFill} onPress={onStay} accessible={false} />
      <Animated.View
        accessibilityViewIsModal
        style={[
          styles.card,
          {
            backgroundColor: surfaceColor,
            borderColor: lineStrong,
            transform: [
              { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
            ],
          },
        ]}
      >
        <Text style={[styles.title, { color: textColor }]}>{title}</Text>
        <Text style={[styles.message, { color: mutedColor }]}>{message}</Text>
        <View style={styles.actions}>
          <Pressable
            onPress={onLeave}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: dangerSoft, borderColor: dangerLine, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Text numberOfLines={1} style={[styles.buttonText, { color: danger }]}>
              {leaveLabel}
            </Text>
          </Pressable>
          <Pressable
            onPress={onStay}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.button,
              {
                backgroundColor: primaryColor,
                borderColor: primaryColor,
                opacity: pressed ? 0.88 : 1,
              },
            ]}
          >
            <Text numberOfLines={1} style={[styles.buttonText, { color: onPrimaryColor }]}>
              {stayLabel}
            </Text>
          </Pressable>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 12,
    borderWidth: 1,
    paddingTop: 20,
    paddingHorizontal: 20,
    paddingBottom: 16,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 24,
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
  },
  message: {
    fontSize: 13.5,
    lineHeight: 19,
    marginTop: 4,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  button: {
    flex: 1,
    height: 44,
    borderRadius: 4,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '500',
  },
});
