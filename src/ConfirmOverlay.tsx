import { Pressable, StyleSheet, Text, View } from 'react-native';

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
  const cardBorder = isDark ? '#2E2E32' : '#E5E7EB';
  const dangerText = isDark ? '#F87171' : '#DC2626';
  const dangerFill = isDark ? '#2A191B' : '#FEF2F2';
  const dangerBorder = isDark ? '#452428' : '#FECACA';

  return (
    <View style={styles.confirmBackdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onStay} accessible={false} />
      <View
        style={[
          styles.confirmCard,
          { backgroundColor: surfaceColor, borderColor: cardBorder },
        ]}
      >
        <Text style={[styles.confirmTitle, { color: textColor }]}>{title}</Text>
        <Text style={[styles.confirmMessage, { color: mutedColor }]}>{message}</Text>
        <Pressable
          onPress={onStay}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.confirmPrimaryBtn,
            { backgroundColor: primaryColor, opacity: pressed ? 0.88 : 1 },
          ]}
        >
          <Text style={[styles.confirmPrimaryText, { color: onPrimaryColor }]}>{stayLabel}</Text>
        </Pressable>
        <Pressable
          onPress={onLeave}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.confirmDangerBtn,
            {
              backgroundColor: dangerFill,
              borderColor: dangerBorder,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <Text style={[styles.confirmDangerText, { color: dangerText }]}>{leaveLabel}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  confirmBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.52)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  confirmCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 18,
    borderWidth: 1,
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.24,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  confirmTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  confirmMessage: {
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
  },
  confirmPrimaryBtn: {
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
  },
  confirmPrimaryText: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  confirmDangerBtn: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  confirmDangerText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
