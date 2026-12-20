import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, AppState, Dimensions, Easing, Keyboard, Modal, StyleSheet, View } from 'react-native';
import WebView, { type WebViewNavigation } from 'react-native-webview';
import type { BachsAppearance, BachsRedirectSheetStyle } from './appearance';
import {
  classifyRedirectUrl,
  isFailedReturnUrl,
  openExternalRedirectUrl,
  resolveRedirectSheetConfig,
} from './redirectConfig';
import {
  GlossyProgressBar,
  RedirectLoadingOverlay,
  RedirectSheetHeader,
} from './RedirectSheetChrome';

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
    safeClose(false);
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

  const handleExternalScheme = useCallback((rawUrl: string) => {
    void openExternalRedirectUrl(rawUrl, {
      onLaunched: () => {
        launchedExternalApp.current = true;
      },
      onLaunchFailed: () => {
        launchedExternalApp.current = false;
      },
      onFallbackUrl: (fallback) => {
        webViewRef.current?.injectJavaScript(
          `window.location.href = ${JSON.stringify(fallback)}; true;`,
        );
      },
    });
  }, []);

  const handleShouldStart = useCallback(
    (request: { url: string; isTopFrame?: boolean }) => {
      const classification = classifyRedirectUrl(request.url, returnUrlPrefix);
      if (classification === 'invalid') return false;
      if (classification === 'external') {
        handleExternalScheme(request.url);
        return false;
      }
      if (classification === 'bachs_return') {
        visitedBachsReturn.current = true;
        return true;
      }
      if (classification === 'return_destination') {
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
      if (!nav.url) return;
      const classification = classifyRedirectUrl(nav.url, returnUrlPrefix);
      if (classification === 'bachs_return') {
        visitedBachsReturn.current = true;
      } else if (classification === 'return_destination') {
        safeClose(true);
      }
    },
    [returnUrlPrefix, safeClose],
  );

  if (!url) return null;

  const config = resolveRedirectSheetConfig(appearance, style);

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
              height: config.sheetHeight,
              backgroundColor: config.bg,
              borderTopLeftRadius: config.radius,
              borderTopRightRadius: config.radius,
              transform: [{ translateY: sheetTranslateY }],
            },
          ]}
        >
          <RedirectSheetHeader
            config={config}
            headerBuilder={style?.headerBuilder}
            loading={loading}
            canGoBack={canGoBack}
            onClose={manualClose}
            onGoBack={() => {
              if (canGoBack) webViewRef.current?.goBack();
            }}
          />

          <GlossyProgressBar
            loading={loading}
            progress={loadProgress}
            accentColor={config.accent}
            trackColor={config.divider}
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
                if (
                  visitedBachsReturn.current &&
                  finishedUrl &&
                  classifyRedirectUrl(finishedUrl, returnUrlPrefix) === 'bachs_return'
                ) {
                  safeClose(true);
                }
              }}
              onError={(event) => {
                setLoading(false);
                // If Bachs' return URL failed to load (e.g. unreachable return host),
                // close anyway so the underlying checkout refreshes the charge status.
                if (
                  visitedBachsReturn.current ||
                  isFailedReturnUrl(event.nativeEvent.url, returnUrlPrefix)
                ) {
                  safeClose(true);
                }
              }}
              onNavigationStateChange={handleNavChange}
              onShouldStartLoadWithRequest={handleShouldStart}
              style={{ backgroundColor: config.bg }}
            />
            {!firstLoadDone && (
              <RedirectLoadingOverlay backgroundColor={config.bg} accentColor={config.accent} />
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
  webWrap: {
    flex: 1,
  },
});
