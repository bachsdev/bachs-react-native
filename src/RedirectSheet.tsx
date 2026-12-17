import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  Dimensions,
  Easing,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import WebView, { type WebViewNavigation } from 'react-native-webview';
import {
  isDarkAppearance,
  type BachsAppearance,
  type BachsRedirectSheetStyle,
} from './appearance';
import {
  extractIntentFallbackUrl,
  isBachsReturnPath,
  isReturnDestination,
  isUnsafeUrlScheme,
} from './protocol';

export type BachsRedirectSheetProps = {
  url: string | null;
  done?: boolean;
  returnUrlPrefix?: string;
  appearance?: BachsAppearance;
  style?: BachsRedirectSheetStyle;
  onReturning?: () => void;
  onClose: (returned: boolean) => void;
  onExternalAppReturn?: () => void;
};

/**
 * Isolated modal sheet for external bank 3DS / OPay redirects.
 *
 * - Always displays `"Secure checkout"` (or `style.title`), never leaking raw provider domains.
 * - Lets Bachs' `/return` endpoint execute so the server records return, then auto-closes.
 * - Closes cleanly if the return page fails to load or when `done` flips true.
 * - Hands custom schemes (`opay://`, `intent://`) to the OS via `Linking.openURL`.
 */
export function BachsRedirectSheet({
  url,
  done = false,
  returnUrlPrefix,
  appearance,
  style,
  onReturning,
  onClose,
  onExternalAppReturn,
}: BachsRedirectSheetProps) {
  const webViewRef = useRef<WebView<object>>(null);
  const visitedBachsReturn = useRef(false);
  const launchedExternalApp = useRef(false);
  const closingRef = useRef(false);

  const [loading, setLoading] = useState(true);
  const [firstLoadDone, setFirstLoadDone] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);
  const scrimOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(Dimensions.get('window').height)).current;

  const safeClose = useCallback(
    (returned = false) => {
      if (closingRef.current) return;
      closingRef.current = true;
      if (returned) onReturning?.();
      Animated.parallel([
        Animated.timing(scrimOpacity, {
          toValue: 0,
          duration: 180,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(sheetTranslateY, {
          toValue: Dimensions.get('window').height,
          duration: 220,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(() => {
        onClose(returned);
      });
    },
    [onClose, onReturning, scrimOpacity, sheetTranslateY],
  );

  const manualClose = useCallback(() => safeClose(false), [safeClose]);

  useEffect(() => {
    if (url) {
      visitedBachsReturn.current = false;
      launchedExternalApp.current = false;
      closingRef.current = false;
      setLoading(true);
      setFirstLoadDone(false);
      setCanGoBack(false);
      scrimOpacity.setValue(0);
      sheetTranslateY.setValue(Dimensions.get('window').height);
      Animated.parallel([
        Animated.timing(scrimOpacity, {
          toValue: 1,
          duration: 220,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(sheetTranslateY, {
          toValue: 0,
          duration: 300,
          easing: Easing.bezier(0.32, 0.72, 0, 1),
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [url, scrimOpacity, sheetTranslateY]);

  useEffect(() => {
    if (done && url) {
      safeClose(true);
    }
  }, [done, url, safeClose]);

  useEffect(() => {
    if (!url) return;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active' && launchedExternalApp.current) {
        launchedExternalApp.current = false;
        onExternalAppReturn?.();
      }
    });
    return () => sub.remove();
  }, [url, onExternalAppReturn]);

  const handleExternalScheme = useCallback(async (rawUrl: string) => {
    if (isUnsafeUrlScheme(rawUrl)) return;
    try {
      const canOpen = await Linking.canOpenURL(rawUrl).catch(() => true);
      if (canOpen) {
        launchedExternalApp.current = true;
        await Linking.openURL(rawUrl);
        return;
      }
    } catch {
      launchedExternalApp.current = false;
    }
    const fallback = extractIntentFallbackUrl(rawUrl);
    if (fallback && webViewRef.current) {
      webViewRef.current.injectJavaScript(`window.location.href = ${JSON.stringify(fallback)}; true;`);
    }
  }, []);

  const handleShouldStart = useCallback(
    (request: { url: string; isTopFrame?: boolean }) => {
      const targetUrl = request.url;
      if (!targetUrl) return false;

      if (!targetUrl.startsWith('https://') && !targetUrl.startsWith('http://')) {
        void handleExternalScheme(targetUrl);
        return false;
      }

      if (isBachsReturnPath(targetUrl)) {
        visitedBachsReturn.current = true;
        return true;
      }

      if (isReturnDestination(targetUrl, returnUrlPrefix)) {
        safeClose(true);
        return false;
      }

      return true;
    },
    [handleExternalScheme, returnUrlPrefix, safeClose],
  );

  const handleNavChange = useCallback(
    (nav: WebViewNavigation) => {
      setCanGoBack(nav.canGoBack);
      if (nav.url && isBachsReturnPath(nav.url)) {
        visitedBachsReturn.current = true;
      } else if (nav.url && isReturnDestination(nav.url, returnUrlPrefix)) {
        safeClose(true);
      }
    },
    [returnUrlPrefix, safeClose],
  );

  if (!url) return null;

  const isDark = isDarkAppearance(appearance);
  const bg =
    style?.backgroundColor ?? appearance?.variables?.colorBackground ?? (isDark ? '#181818' : '#FFFFFF');
  const headerBg = style?.headerColor ?? bg;
  const fg = style?.textColor ?? appearance?.variables?.colorText ?? (isDark ? '#EDEDED' : '#141414');
  const muted =
    style?.mutedTextColor ?? appearance?.variables?.colorTextSecondary ?? (isDark ? '#9CA3AF' : '#6B7280');
  const accent = style?.accentColor ?? appearance?.variables?.colorPrimary ?? fg;
  const divider = style?.borderColor ?? (isDark ? '#2B2B2B' : '#EAEAEA');
  const pillBg = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.045)';
  const radius = style?.borderRadius ?? 22;
  const fraction = Math.min(0.96, Math.max(0.5, style?.heightFraction ?? 0.9));
  const sheetHeight = Math.round(Dimensions.get('window').height * fraction);
  const title = style?.title?.trim() || 'Secure checkout';
  const showDragHandle = style?.showDragHandle ?? true;

  return (
    <Modal
      visible={Boolean(url)}
      transparent
      animationType="none"
      presentationStyle="overFullScreen"
      onRequestClose={manualClose}
    >
      <View style={styles.backdrop}>
        <Animated.View style={[styles.scrim, { opacity: scrimOpacity }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={manualClose} accessibilityLabel="Close secure checkout" />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheet,
            {
              height: sheetHeight,
              backgroundColor: bg,
              borderTopLeftRadius: radius,
              borderTopRightRadius: radius,
              transform: [{ translateY: sheetTranslateY }],
            },
          ]}
        >
          {style?.headerBuilder ? (
            style.headerBuilder({
              loading,
              canGoBack,
              onClose: manualClose,
              onGoBack: () => {
                if (canGoBack) webViewRef.current?.goBack();
              },
            })
          ) : (
            <View style={[styles.header, { backgroundColor: headerBg }]}>
              {showDragHandle && (
                <View style={[styles.handle, { backgroundColor: muted, opacity: 0.32 }]} />
              )}
              <View style={styles.headerRow}>
                <View style={styles.sideSlot}>
                  {canGoBack && (
                    <Pressable
                      onPress={() => webViewRef.current?.goBack()}
                      accessibilityRole="button"
                      accessibilityLabel="Back"
                      style={styles.iconBtn}
                    >
                      <Text style={[styles.backGlyph, { color: fg }]}>‹</Text>
                    </Pressable>
                  )}
                </View>

                <View style={[styles.pill, { backgroundColor: pillBg }]}>
                  <Text style={[styles.lockGlyph, { color: muted }]}>🔒</Text>
                  <Text numberOfLines={1} style={[styles.title, { color: fg }]}>
                    {title}
                  </Text>
                </View>

                <View style={styles.sideSlot}>
                  <Pressable
                    onPress={manualClose}
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                    style={[styles.closeBtn, { backgroundColor: pillBg }]}
                  >
                    <Text style={[styles.closeGlyph, { color: fg }]}>✕</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          )}

          <View style={[styles.progressTrack, { backgroundColor: divider }]}>
            {loading && <View style={[styles.progressBar, { backgroundColor: accent }]} />}
          </View>

          <View style={styles.webWrap}>
            <WebView<object>
              ref={webViewRef}
              source={{ uri: url }}
              originWhitelist={['*']}
              javaScriptEnabled
              domStorageEnabled
              sharedCookiesEnabled
              onLoadStart={() => setLoading(true)}
              onLoadEnd={(event) => {
                setLoading(false);
                setFirstLoadDone(true);
                const finishedUrl = event.nativeEvent.url;
                if (visitedBachsReturn.current && finishedUrl && isBachsReturnPath(finishedUrl)) {
                  safeClose(true);
                }
              }}
              onError={(event) => {
                setLoading(false);
                const failedUrl = event.nativeEvent.url;
                // If Bachs' return URL failed to load (e.g. unreachable return host),
                // close anyway so the underlying checkout refreshes the charge status.
                if (
                  visitedBachsReturn.current ||
                  (failedUrl && (isBachsReturnPath(failedUrl) || isReturnDestination(failedUrl, returnUrlPrefix)))
                ) {
                  safeClose(true);
                }
              }}
              onNavigationStateChange={handleNavChange}
              onShouldStartLoadWithRequest={handleShouldStart}
              style={{ backgroundColor: bg }}
            />
            {!firstLoadDone && (
              <View style={[styles.loadingOverlay, { backgroundColor: bg }]}>
                <ActivityIndicator size="small" color={accent} />
              </View>
            )}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  sheet: {
    overflow: 'hidden',
    width: '100%',
  },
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
  lockGlyph: {
    fontSize: 11,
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
  progressTrack: {
    height: 2,
    width: '100%',
    overflow: 'hidden',
  },
  progressBar: {
    height: 2,
    width: '45%',
  },
  webWrap: {
    flex: 1,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
