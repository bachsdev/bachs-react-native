import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { BachsRedirectSheetStyle } from './appearance';
import type { ResolvedRedirectSheetConfig } from './redirectConfig';

export { GlossyProgressBar } from './GlossyProgressBar';

function PadlockIcon({ color }: { color: string }) {
  const isIOS = Platform.OS === 'ios';
  return (
    <View
      style={styles.padlockWrap}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View
        style={[
          styles.padlockShackle,
          isIOS ? styles.padlockShackleIOS : styles.padlockShackleAndroid,
          { borderColor: color },
        ]}
      />
      <View
        style={[
          styles.padlockBody,
          isIOS ? styles.padlockBodyIOS : styles.padlockBodyAndroid,
          { backgroundColor: color },
        ]}
      />
    </View>
  );
}

export function RedirectSheetHeader({
  config,
  headerBuilder,
  loading,
  canGoBack,
  onClose,
  onGoBack,
}: {
  config: ResolvedRedirectSheetConfig;
  headerBuilder?: BachsRedirectSheetStyle['headerBuilder'];
  loading: boolean;
  canGoBack: boolean;
  onClose: () => void;
  onGoBack: () => void;
}) {
  if (headerBuilder) {
    return (
      <>
        {headerBuilder({
          loading,
          canGoBack,
          onClose,
          onGoBack,
        })}
      </>
    );
  }

  return (
    <View style={[styles.header, { backgroundColor: config.headerBg }]}>
      {config.showDragHandle && (
        <View style={[styles.handle, { backgroundColor: config.muted, opacity: 0.32 }]} />
      )}
      <View style={styles.headerRow}>
        <View style={styles.sideSlot}>
          {canGoBack && (
            <Pressable
              onPress={onGoBack}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={styles.iconBtn}
            >
              <Text style={[styles.backGlyph, { color: config.fg }]}>‹</Text>
            </Pressable>
          )}
        </View>

        <View style={[styles.pill, { backgroundColor: config.pillBg }]}>
          <PadlockIcon color={config.muted} />
          <Text numberOfLines={1} style={[styles.title, { color: config.fg }]}>
            {config.title}
          </Text>
        </View>

        <View style={styles.sideSlot}>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={[styles.closeBtn, { backgroundColor: config.pillBg }]}
          >
            <Text style={[styles.closeGlyph, { color: config.fg }]}>✕</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

export function RedirectLoadingOverlay({
  backgroundColor,
  accentColor,
}: {
  backgroundColor: string;
  accentColor: string;
}) {
  return (
    <View style={[styles.loadingOverlay, { backgroundColor }]}>
      <ActivityIndicator size="small" color={accentColor} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingTop: 10,
    paddingBottom: 10,
    paddingHorizontal: 14,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 999,
    marginBottom: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sideSlot: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backGlyph: {
    fontSize: 24,
    lineHeight: 26,
    fontWeight: '500',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    maxWidth: '72%',
  },
  padlockWrap: {
    width: 11,
    height: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  padlockShackle: {
    borderBottomWidth: 0,
  },
  padlockShackleIOS: {
    width: 6.5,
    height: 5.5,
    borderWidth: 1.5,
    borderTopLeftRadius: 3.5,
    borderTopRightRadius: 3.5,
    marginBottom: -0.5,
  },
  padlockShackleAndroid: {
    width: 7,
    height: 5.5,
    borderWidth: 1.6,
    borderTopLeftRadius: 3.5,
    borderTopRightRadius: 3.5,
    marginBottom: -0.5,
  },
  padlockBody: {
    width: 9.5,
  },
  padlockBodyIOS: {
    height: 7,
    borderRadius: 1.8,
  },
  padlockBodyAndroid: {
    height: 7,
    borderRadius: 1.5,
  },
  title: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeGlyph: {
    fontSize: 14,
    fontWeight: '600',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
