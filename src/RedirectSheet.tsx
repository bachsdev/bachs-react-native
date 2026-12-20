import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  Dimensions,
  Easing,
  Keyboard,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import WebView, { type WebViewNavigation } from 'react-native-webview';
import {
  contrastForeground,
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

function PadlockIcon({ color }: { color: string }) {
  const isIOS = Platform.OS === 'ios';
  return (
    <View style={styles.padlockWrap} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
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

const SHEEN_WIDTH = 124;
const MAX_STALL_NUDGES = 4;

/**
 * Safari/Chrome-style URL progress bar:
 * - Starts immediately at 18% and tracks real WebView load progress.
 * - While waiting on slow bank/3DS responses, runs a calm choreographed loop:
 *   a smooth native linear-gradient sheen glides from the left edge to the
 *   current tip of the bar, and right as it reaches the tip it gently pushes
 *   the bar forward a step (a few calm nudges total, never frantic).
 * - Finishes cleanly to 100% and fades out down to a hairline divider.
 */
function GlossyProgressBar({
  loading,
  progress,
  accentColor,
  trackColor,
}: {
  loading: boolean;
  progress: number;
  accentColor: string;
  trackColor: string;
}) {
  const trackWidthRef = useRef(0);
  const displayProgressRef = useRef(0);
  const nudgesRef = useRef(0);
  const progressAnim = useRef(new Animated.Value(0)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const sheenX = useRef(new Animated.Value(-SHEEN_WIDTH)).current;

  const animateProgressTo = useCallback(
    (target: number, duration: number) => {
      displayProgressRef.current = target;
      Animated.timing(progressAnim, {
        toValue: target,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
    },
    [progressAnim],
  );

  // Choreographed lifecycle: sheen glides to current tip → nudges bar forward.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let activeSheen: Animated.CompositeAnimation | null = null;

    const clearScheduled = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (activeSheen) {
        activeSheen.stop();
        activeSheen = null;
      }
    };

    const runSweepCycle = () => {
      if (cancelled) return;
      const trackW = trackWidthRef.current || Dimensions.get('window').width;
      const filledPx = Math.max(56, trackW * Math.max(0.18, displayProgressRef.current));
      // Keep visual speed consistent whether the bar is short or long.
      const sweepMs = Math.round(Math.min(980, Math.max(680, 560 + filledPx * 1.05)));
      const tipArrivalX = Math.max(-24, filledPx - SHEEN_WIDTH * 0.42);
      const exitX = filledPx + 18;

      sheenX.setValue(-SHEEN_WIDTH);
      activeSheen = Animated.timing(sheenX, {
        toValue: tipArrivalX,
        duration: sweepMs,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      });

      activeSheen.start(({ finished }) => {
        if (cancelled || !finished) return;

        // Right as the glossy peak reaches the current loading tip, nudge the
        // bar smoothly forward (a few calm times max).
        const cur = displayProgressRef.current;
        const canNudge = nudgesRef.current < MAX_STALL_NUDGES && cur < 0.88;
        if (canNudge) {
          nudgesRef.current += 1;
          const next = Math.min(0.88, cur + (0.9 - cur) * 0.26);
          animateProgressTo(next, 440);
        }

        // Let the tail of the sheen glide smoothly past the tip.
        activeSheen = Animated.timing(sheenX, {
          toValue: exitX,
          duration: 210,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        });

        activeSheen.start(({ finished: exitDone }) => {
          if (cancelled || !exitDone) return;
          const pauseMs = nudgesRef.current < MAX_STALL_NUDGES ? 760 : 1400;
          timer = setTimeout(runSweepCycle, pauseMs);
        });
      });
    };

    if (loading) {
      nudgesRef.current = 0;
      const startAt = Math.max(displayProgressRef.current, 0.18);
      opacityAnim.setValue(1);
      sheenX.setValue(-SHEEN_WIDTH);
      animateProgressTo(startAt, 220);

      // Give fast loads a brief beat before starting the first glossy sweep.
      timer = setTimeout(runSweepCycle, 340);
    } else {
      clearScheduled();
      if (displayProgressRef.current > 0) {
        displayProgressRef.current = 1;
        Animated.sequence([
          Animated.timing(progressAnim, {
            toValue: 1,
            duration: 190,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false,
          }),
          Animated.timing(opacityAnim, {
            toValue: 0,
            duration: 240,
            easing: Easing.out(Easing.quad),
            useNativeDriver: false,
          }),
        ]).start(({ finished }) => {
          if (finished && !cancelled) {
            displayProgressRef.current = 0;
            progressAnim.setValue(0);
            sheenX.setValue(-SHEEN_WIDTH);
          }
        });
      }
    }

    return () => {
      cancelled = true;
      clearScheduled();
    };
  }, [loading, animateProgressTo, opacityAnim, progressAnim, sheenX]);

  // Advance immediately whenever real WebView load progress moves ahead.
  useEffect(() => {
    if (!loading) return;
    const clamped = Math.min(0.95, Math.max(0.18, progress));
    if (clamped > displayProgressRef.current + 0.015) {
      animateProgressTo(clamped, 260);
    }
  }, [loading, progress, animateProgressTo]);

  const fillWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });
  const lightAccent = contrastForeground(accentColor) === '#141414';
  const sheenGradient = lightAccent
    ? 'linear-gradient(90deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.10) 26%, rgba(0,0,0,0.28) 50%, rgba(0,0,0,0.10) 74%, rgba(0,0,0,0) 100%)'
    : 'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.24) 26%, rgba(255,255,255,0.72) 50%, rgba(255,255,255,0.24) 74%, rgba(255,255,255,0) 100%)';
  const sheenStyle = {
    experimental_backgroundImage: sheenGradient,
  } as ViewStyle;

  return (
    <View
      style={styles.progressTrack}
      onLayout={(e) => {
        trackWidthRef.current = e.nativeEvent.layout.width;
      }}
    >
      <View style={[styles.progressHairline, { backgroundColor: trackColor }]} />
      <Animated.View
        style={[
          styles.progressFill,
          { width: fillWidth, opacity: opacityAnim, backgroundColor: accentColor },
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.progressSheenWrap,
            sheenStyle,
            { transform: [{ translateX: sheenX }] },
          ]}
        />
      </Animated.View>
    </View>
  );
}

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
  const [loadProgress, setLoadProgress] = useState(0);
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

  const manualClose = useCallback(() => {
    if (closingRef.current) return;
    Alert.alert('Cancel verification?', 'Leaving now will cancel this payment step.', [
      { text: 'Stay', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => safeClose(false) },
    ]);
  }, [safeClose]);

  useEffect(() => {
    if (url) {
      Keyboard.dismiss();
      visitedBachsReturn.current = false;
      launchedExternalApp.current = false;
      closingRef.current = false;
      setLoading(true);
      setLoadProgress(0.14);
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
  const accent =
    style?.accentColor ?? appearance?.variables?.colorPrimary ?? (isDark ? '#5B73FF' : '#2F4BF5');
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
        {/* Intentionally non-dismissing so accidental top-edge taps don't abort 3DS/OPay */}
        <Animated.View style={[styles.scrim, { opacity: scrimOpacity }]} />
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
                  <PadlockIcon color={muted} />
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

          <GlossyProgressBar
            loading={loading}
            progress={loadProgress}
            accentColor={accent}
            trackColor={divider}
          />

          <View style={styles.webWrap}>
            <WebView<object>
              ref={webViewRef}
              source={{ uri: url }}
              originWhitelist={['*']}
              javaScriptEnabled
              domStorageEnabled
              sharedCookiesEnabled
              onLoadStart={() => {
                setLoading(true);
                setLoadProgress(0.14);
              }}
              onLoadProgress={(event) => {
                setLoadProgress(event.nativeEvent.progress);
              }}
              onLoadEnd={(event) => {
                setLoadProgress(1);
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
  progressTrack: {
    height: 3,
    width: '100%',
    overflow: 'hidden',
    position: 'relative',
  },
  progressHairline: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
  },
  progressFill: {
    height: '100%',
    overflow: 'hidden',
    borderTopRightRadius: 1.5,
    borderBottomRightRadius: 1.5,
    position: 'relative',
  },
  progressSheenWrap: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: SHEEN_WIDTH,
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
