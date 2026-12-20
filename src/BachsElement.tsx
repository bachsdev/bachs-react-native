import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Keyboard, StyleSheet, View } from 'react-native';
import WebView, { type WebViewMessageEvent } from 'react-native-webview';
import {
  isDarkAppearance,
  isEmptyAppearance,
  toAppearancePayload,
  type BachsAppearance,
  type BachsLayout,
  type BachsRedirectSheetStyle,
  type BachsVerificationLayout,
} from './appearance';
import type { BachsCheckoutController } from './controller';
import { BachsEnvironment } from './environment';
import { BachsLoadErrorView } from './LoadErrorView';
import { BachsLoadingSkeleton, skeletonHeightFor } from './LoadingSkeleton';
import { parseBridgeMessage } from './protocol';
import { BachsRedirectSheet } from './RedirectSheet';

const PREFETCH_TTL_MS = 15_000;
const prefetchedBootstrap = new Map<string, { data: Record<string, unknown>; fetchedAt: number }>();
const inflightBootstrap = new Map<string, Promise<Record<string, unknown> | null>>();

function prefetchKey(clientSecret: string, mode: string, layout: BachsLayout, currency?: string): string {
  return `${clientSecret}|${mode}|${layout}|${(currency ?? '').toUpperCase()}`;
}

/**
 * Prefetches `/api/checkouts/{clientSecret}/elements-bootstrap` natively in JS so
 * `<BachsPaymentElement>` / `<BachsPaymentSheet>` can skip the WebView bootstrap
 * network round-trip as soon as the WebView boots.
 */
export function prefetchBachsCheckout(options: {
  clientSecret: string;
  environment?: BachsEnvironment;
  mode?: 'payment' | 'card';
  layout?: BachsLayout;
  currency?: string;
  email?: string;
  name?: string;
}): void {
  const { clientSecret, environment = BachsEnvironment.sandbox, mode = 'payment', layout = 'accordion', currency, email, name } = options;
  if (!clientSecret) return;
  const key = prefetchKey(clientSecret, mode, layout, currency);
  const cached = prefetchedBootstrap.get(key);
  if (cached && Date.now() - cached.fetchedAt < PREFETCH_TTL_MS) return;
  if (inflightBootstrap.has(key)) return;

  const base = environment.origin.replace(/\/$/, '');
  const endpoint = `${base}/api/checkouts/${encodeURIComponent(clientSecret)}/elements-bootstrap`;
  const promise = fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({
      mode,
      layout,
      collapsed: mode !== 'card' && layout === 'accordion',
      ...(currency ? { currency: currency.toUpperCase() } : {}),
      ...(email ? { email } : {}),
      ...(name ? { name } : {}),
    }),
  })
    .then(async (res) => {
      if (!res.ok) return null;
      const json = (await res.json()) as Record<string, unknown>;
      if (json && typeof json === 'object' && 'checkout' in json && 'payment' in json) {
        prefetchedBootstrap.set(key, { data: json, fetchedAt: Date.now() });
        return json;
      }
      return null;
    })
    .catch(() => null)
    .finally(() => {
      inflightBootstrap.delete(key);
    });
  inflightBootstrap.set(key, promise);
}

function consumePrefetchedBootstrap(
  clientSecret: string,
  mode: string,
  layout: BachsLayout,
  currency?: string,
): Record<string, unknown> | null {
  const key = prefetchKey(clientSecret, mode, layout, currency);
  const cached = prefetchedBootstrap.get(key);
  if (!cached) return null;
  prefetchedBootstrap.delete(key);
  if (Date.now() - cached.fetchedAt >= PREFETCH_TTL_MS) return null;
  return cached.data;
}

export type BachsPaymentElementProps = {
  /** Pass `null` while creating the checkout session to pre-boot the WebView in parallel. */
  clientSecret: string | null;
  controller: BachsCheckoutController;
  environment?: BachsEnvironment;
  appearance?: BachsAppearance;
  layout?: BachsLayout;
  currency?: string;
  email?: string;
  name?: string;
  cardLabel?: string;
  hideCurrencySelector?: boolean;
  returnUrlPrefix?: string;
  redirectSheetStyle?: BachsRedirectSheetStyle;
  onSucceeded?: (chargeId: string) => void;
  onHeightChanged?: (height: number) => void;
  showDebugOutline?: boolean;
  /** Set false when an outer container (like BachsPaymentSheet) already animates height. */
  animateHeight?: boolean;
};

export type BachsCardElementProps = {
  /** Pass `null` while creating the checkout session to pre-boot the WebView in parallel. */
  clientSecret: string | null;
  controller: BachsCheckoutController;
  environment?: BachsEnvironment;
  appearance?: BachsAppearance;
  verificationLayout?: BachsVerificationLayout;
  currency?: string;
  email?: string;
  name?: string;
  cardLabel?: string;
  returnUrlPrefix?: string;
  redirectSheetStyle?: BachsRedirectSheetStyle;
  onSucceeded?: (chargeId: string) => void;
  onHeightChanged?: (height: number) => void;
  showDebugOutline?: boolean;
  animateHeight?: boolean;
};

type InternalProps = {
  clientSecret: string | null;
  controller: BachsCheckoutController;
  environment: BachsEnvironment;
  mode: 'payment' | 'card';
  appearance?: BachsAppearance;
  layout: BachsLayout;
  verificationLayout: BachsVerificationLayout;
  currency?: string;
  email?: string;
  name?: string;
  cardLabel?: string;
  hideCurrencySelector: boolean;
  returnUrlPrefix?: string;
  redirectSheetStyle?: BachsRedirectSheetStyle;
  onSucceeded?: (chargeId: string) => void;
  onHeightChanged?: (height: number) => void;
  showDebugOutline: boolean;
  animateHeight: boolean;
};

function BachsMobileWebView({
  clientSecret,
  controller,
  environment,
  mode,
  appearance,
  layout,
  verificationLayout,
  currency,
  email,
  name,
  cardLabel,
  hideCurrencySelector,
  returnUrlPrefix,
  redirectSheetStyle,
  onSucceeded,
  onHeightChanged,
  showDebugOutline,
  animateHeight,
}: InternalProps) {
  const cardOnly = mode === 'card';
  const outlineExtra = showDebugOutline ? 15 : 0;
  const initialSkeleton = skeletonHeightFor(layout, cardOnly);

  const webViewRef = useRef<WebView<object>>(null);
  const originTrusted = useRef(false);
  const helloReceived = useRef(false);
  const loadFailedRef = useRef(false);
  const readyRef = useRef(false);
  const shownRef = useRef(false);
  const showFallbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const uncoverRaf = useRef<number | null>(null);
  const animatedHeight = useRef(new Animated.Value(initialSkeleton)).current;
  const coverOpacity = useRef(new Animated.Value(1)).current;

  const [reloadNonce, setReloadNonce] = useState(0);
  const [measuredHeight, setMeasuredHeight] = useState(initialSkeleton);
  const [webHeight, setWebHeight] = useState(initialSkeleton);
  const [shown, setShown] = useState(false);
  const [coverGone, setCoverGone] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadErrorMessage, setLoadErrorMessage] = useState<string | null>(null);
  const [redirectUrl, setRedirectUrl] = useState<string | null>(null);
  const [redirectDone, setRedirectDone] = useState(false);

  const appearanceKey = useMemo(
    () =>
      JSON.stringify({
        a: toAppearancePayload(appearance) ?? null,
        f: appearance?.fonts ?? null,
      }),
    [appearance],
  );

  const clearTimers = useCallback(() => {
    if (showFallbackTimer.current) {
      clearTimeout(showFallbackTimer.current);
      showFallbackTimer.current = null;
    }
    if (uncoverRaf.current !== null) {
      cancelAnimationFrame(uncoverRaf.current);
      uncoverRaf.current = null;
    }
  }, []);

  const sendInit = useCallback(() => {
    if (!originTrusted.current || !clientSecret) return;
    const dispatch = (bootstrap: Record<string, unknown> | null) => {
      controller.sendMessage({
        type: 'init',
        clientSecret,
        mode,
        layout,
        verificationLayout,
        hideCurrencySelector,
        ...(cardLabel ? { cardLabel } : {}),
        ...(!isEmptyAppearance(appearance) ? { appearance: toAppearancePayload(appearance) } : {}),
        ...(appearance?.fonts?.length ? { fonts: appearance.fonts } : {}),
        ...(currency ? { currency } : {}),
        ...(email ? { email } : {}),
        ...(name ? { name } : {}),
        ...(bootstrap ? { bootstrap } : {}),
      });
    };

    const cached = consumePrefetchedBootstrap(clientSecret, mode, layout, currency);
    if (cached) {
      dispatch(cached);
      return;
    }
    const inflight = inflightBootstrap.get(prefetchKey(clientSecret, mode, layout, currency));
    if (inflight) {
      const targetSecret = clientSecret;
      void inflight.then((result) => {
        if (prevSecretRef.current !== targetSecret) return;
        dispatch(result ?? consumePrefetchedBootstrap(targetSecret, mode, layout, currency));
      });
      return;
    }
    dispatch(null);
  }, [
    appearance,
    cardLabel,
    clientSecret,
    controller,
    currency,
    email,
    hideCurrencySelector,
    layout,
    mode,
    name,
    verificationLayout,
  ]);

  // Kick off native elements-bootstrap prefetch in parallel while the WebView is booting.
  useEffect(() => {
    if (!clientSecret || helloReceived.current) return;
    prefetchBachsCheckout({
      clientSecret,
      environment,
      mode,
      layout,
      currency,
      email,
      name,
    });
  }, [clientSecret, currency, email, environment, layout, mode, name]);

  const sendInitRef = useRef(sendInit);
  sendInitRef.current = sendInit;

  const reveal = useCallback(
    (heightToReport: number) => {
      if (shownRef.current) return;
      shownRef.current = true;
      if (showFallbackTimer.current) {
        clearTimeout(showFallbackTimer.current);
        showFallbackTimer.current = null;
      }
      setShown(true);
      onHeightChanged?.(heightToReport + outlineExtra);
      uncoverRaf.current = requestAnimationFrame(() => {
        uncoverRaf.current = null;
        Animated.timing(coverOpacity, {
          toValue: 0,
          duration: 110,
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (finished) setCoverGone(true);
        });
      });
    },
    [coverOpacity, onHeightChanged, outlineExtra],
  );

  const markLoadFailed = useCallback(
    (message: string) => {
      clearTimers();
      loadFailedRef.current = true;
      setLoadFailed(true);
      setLoadErrorMessage(message);
      setCoverGone(true);
      coverOpacity.setValue(0);
    },
    [clearTimers, coverOpacity],
  );

  const retryLoad = useCallback(() => {
    clearTimers();
    readyRef.current = false;
    shownRef.current = false;
    originTrusted.current = false;
    helloReceived.current = false;
    loadFailedRef.current = false;
    setShown(false);
    setCoverGone(false);
    setLoadFailed(false);
    setLoadErrorMessage(null);
    coverOpacity.setValue(1);
    setReloadNonce((n) => n + 1);
  }, [clearTimers, coverOpacity]);

  const dismissKeyboard = useCallback(() => {
    Keyboard.dismiss();
    webViewRef.current?.injectJavaScript(
      'try { const el = document.activeElement; if (el && typeof el.blur === "function") el.blur(); if (window && typeof window.focus === "function") window.focus(); } catch (_) {} true;',
    );
  }, []);

  // Attach controller transport to the WebView.
  useEffect(() => {
    controller.attach({
      injectJavaScript: (script) => {
        webViewRef.current?.injectJavaScript(script);
      },
      dismissKeyboard,
    });
    return () => {
      clearTimers();
      controller.detach();
    };
  }, [clearTimers, controller, dismissKeyboard]);

  // Animate container height smoothly whenever target height changes (skipped when an outer sheet animates it).
  const targetHeight = loadFailed ? (cardOnly ? 148 : 210) : shown ? measuredHeight : initialSkeleton;
  const prevTargetHeightRef = useRef(initialSkeleton);
  useEffect(() => {
    const delta = Math.abs(targetHeight - prevTargetHeightRef.current);
    prevTargetHeightRef.current = targetHeight;
    if (!animateHeight) {
      animatedHeight.setValue(targetHeight);
      setWebHeight(targetHeight);
      return;
    }
    const duration = Math.round(Math.min(380, Math.max(260, 240 + delta * 0.4)));
    Animated.timing(animatedHeight, {
      toValue: targetHeight,
      duration,
      easing: Easing.bezier(0.32, 0.72, 0, 1),
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished) {
        setWebHeight(targetHeight);
      }
    });
  }, [animateHeight, animatedHeight, targetHeight]);

  // Re-init (or reset) whenever clientSecret changes without reloading the WebView.
  const prevSecretRef = useRef(clientSecret);
  useEffect(() => {
    if (prevSecretRef.current === clientSecret) return;
    prevSecretRef.current = clientSecret;
    clearTimers();
    readyRef.current = false;
    shownRef.current = false;
    const wasFailed = loadFailedRef.current;
    loadFailedRef.current = false;
    setShown(false);
    setCoverGone(false);
    setLoadFailed(false);
    setLoadErrorMessage(null);
    coverOpacity.setValue(1);
    if (!clientSecret) {
      if (originTrusted.current && helloReceived.current) {
        controller.resetFrame();
      }
      return;
    }
    if (originTrusted.current && helloReceived.current) {
      sendInitRef.current();
    } else if (wasFailed || (helloReceived.current && !originTrusted.current)) {
      helloReceived.current = false;
      originTrusted.current = false;
      setReloadNonce((n) => n + 1);
    }
    // Otherwise the WebView is still in its initial load; `hello` will call sendInitRef.current().
  }, [clearTimers, clientSecret, controller, coverOpacity]);

  // Live-update appearance & layout without reloading the WebView.
  const prevStyleKeyRef = useRef(`${appearanceKey}|${layout}|${verificationLayout}`);
  useEffect(() => {
    const nextKey = `${appearanceKey}|${layout}|${verificationLayout}`;
    if (prevStyleKeyRef.current === nextKey) return;
    prevStyleKeyRef.current = nextKey;
    if (readyRef.current) {
      controller.updateAppearance(appearance, { layout, verificationLayout });
    }
  }, [appearance, appearanceKey, controller, layout, verificationLayout]);

  // Live-update currency when changed externally.
  const prevCurrencyRef = useRef(currency);
  useEffect(() => {
    if (prevCurrencyRef.current === currency) return;
    prevCurrencyRef.current = currency;
    if (readyRef.current && currency) {
      controller.updateCurrency(currency);
    }
  }, [controller, currency]);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      const msg = parseBridgeMessage(event.nativeEvent.data);
      if (!msg) return;

      if (msg.type === 'hello') {
        originTrusted.current = true;
        helloReceived.current = true;
        sendInitRef.current();
        return;
      }

      if (msg.type === 'resize') {
        const raw = msg.height;
        if (typeof raw === 'number' && raw > 24) {
          setWebHeight((prev) => Math.max(prev, raw));
          setMeasuredHeight(raw);
          if (readyRef.current && !shownRef.current) {
            reveal(raw);
          } else if (shownRef.current) {
            onHeightChanged?.(raw + outlineExtra);
          }
        }
        return;
      }

      if (msg.type === 'navigate') {
        const rawUrl = typeof msg.url === 'string' ? msg.url : '';
        if (rawUrl.startsWith('https://') || rawUrl.startsWith('http://')) {
          dismissKeyboard();
          setRedirectDone(false);
          setRedirectUrl(rawUrl);
        }
        return;
      }

      if (msg.type === 'closeRedirect') {
        setRedirectDone(true);
        return;
      }

      if (msg.type === 'response') {
        controller.handleResponse(msg);
        return;
      }

      if (msg.type === 'event') {
        const eventName = typeof msg.event === 'string' ? msg.event : '';
        const detail =
          msg.detail && typeof msg.detail === 'object' ? (msg.detail as Record<string, unknown>) : {};
        if (eventName === 'ready') {
          readyRef.current = true;
          showFallbackTimer.current = setTimeout(() => reveal(measuredHeight), 500);
        }
        if (eventName === 'error' || eventName === 'failed') {
          readyRef.current = true;
          reveal(measuredHeight);
        }
        if (eventName === 'change') {
          const nextMethod = typeof detail.method === 'string' ? detail.method : '';
          if (nextMethod && nextMethod !== 'card' && nextMethod !== 'NGN_CARD' && nextMethod !== 'USD_CARD') {
            dismissKeyboard();
          }
        }
        controller.handleWebEvent(eventName, detail);
        if (eventName === 'succeeded') {
          dismissKeyboard();
          onSucceeded?.(typeof detail.chargeId === 'string' ? detail.chargeId : '');
        }
      }
    },
    [controller, dismissKeyboard, measuredHeight, onHeightChanged, onSucceeded, outlineExtra, reveal],
  );

  const handleShouldStart = useCallback(
    (request: { url: string; isTopFrame?: boolean }) => {
      const url = request.url;
      if (!url) return false;
      if (request.isTopFrame === false || environment.matchesOrigin(url)) {
        return true;
      }
      if (url.startsWith('https://') || url.startsWith('http://')) {
        setRedirectDone(false);
        setRedirectUrl(url);
      }
      return false;
    },
    [environment],
  );

  const isDark = isDarkAppearance(appearance);
  const background = appearance?.variables?.colorBackground ?? (isDark ? '#181818' : '#FFFFFF');
  const fg = appearance?.variables?.colorText ?? (isDark ? '#EDEDED' : '#141414');
  const sub = appearance?.variables?.colorTextSecondary ?? (isDark ? '#9CA3AF' : '#6B7280');
  const primary = appearance?.variables?.colorPrimary ?? fg;

  const box = (
    <Animated.View style={[styles.clipBox, { height: animatedHeight }]}>
      <View style={{ height: Math.max(targetHeight, webHeight), width: '100%' }}>
        <WebView<object>
          key={reloadNonce}
          ref={webViewRef}
          source={{ uri: environment.mobileElementsUrl }}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          hideKeyboardAccessoryView
          keyboardDisplayRequiresUserAction={false}
          style={styles.webView}
          onMessage={handleMessage}
          onLoadStart={(e) => {
            if (e.nativeEvent.url && environment.matchesOrigin(e.nativeEvent.url)) {
              originTrusted.current = true;
            }
          }}
          onError={() => {
            if (!readyRef.current) {
              markLoadFailed('Check your internet connection and try again.');
            }
          }}
          onHttpError={(e) => {
            if (!readyRef.current && e.nativeEvent.statusCode >= 500) {
              markLoadFailed('Checkout is temporarily unavailable. Try again in a moment.');
            }
          }}
          onShouldStartLoadWithRequest={handleShouldStart}
        />

        {loadFailed && (
          <View style={[styles.overlay, { backgroundColor: background }]}>
            <BachsLoadErrorView
              message={loadErrorMessage ?? 'Check your internet connection and try again.'}
              textColor={fg}
              mutedColor={sub}
              buttonColor={primary}
              compact={cardOnly}
              onRetry={retryLoad}
            />
          </View>
        )}

        {!coverGone && (
          <Animated.View
            pointerEvents="none"
            style={[styles.overlay, { backgroundColor: background, opacity: coverOpacity }]}
          >
            <BachsLoadingSkeleton layout={layout} cardOnly={cardOnly} isDark={isDark} />
          </Animated.View>
        )}
      </View>

      <BachsRedirectSheet
        url={redirectUrl}
        done={redirectDone}
        returnUrlPrefix={returnUrlPrefix}
        appearance={appearance}
        style={redirectSheetStyle}
        onReturning={() => {
          controller.refresh({ returned: true });
        }}
        onClose={(returned) => {
          setRedirectUrl(null);
          setRedirectDone(false);
          if (!returned) {
            controller.refresh({ returned: false });
          }
        }}
        onExternalAppReturn={() => controller.refresh({ returned: true })}
      />
    </Animated.View>
  );

  if (!showDebugOutline) return box;

  return <View style={styles.debugOutline}>{box}</View>;
}

/**
 * Inline drop-in Payment Element (`mode: 'payment'`) backed by Bachs'
 * PCI-isolated `/elements/mobile` runtime.
 */
export function BachsPaymentElement({
  environment = BachsEnvironment.sandbox,
  layout = 'accordion',
  hideCurrencySelector = false,
  showDebugOutline = false,
  animateHeight = true,
  ...rest
}: BachsPaymentElementProps) {
  return (
    <BachsMobileWebView
      {...rest}
      environment={environment}
      mode="payment"
      layout={layout}
      verificationLayout="expand"
      hideCurrencySelector={hideCurrencySelector}
      showDebugOutline={showDebugOutline}
      animateHeight={animateHeight}
    />
  );
}

/**
 * Composable bare Card + Verification Element (`mode: 'card'`) backed by
 * `/elements/mobile`. Keeps raw PAN, CVC, and PIN isolated on Bachs' origin
 * while the merchant owns the rest of the checkout screen.
 */
export function BachsCardElement({
  environment = BachsEnvironment.sandbox,
  verificationLayout = 'expand',
  showDebugOutline = false,
  animateHeight = true,
  ...rest
}: BachsCardElementProps) {
  return (
    <BachsMobileWebView
      {...rest}
      environment={environment}
      mode="card"
      layout="accordion"
      verificationLayout={verificationLayout}
      hideCurrencySelector
      showDebugOutline={showDebugOutline}
      animateHeight={animateHeight}
    />
  );
}

const styles = StyleSheet.create({
  clipBox: {
    width: '100%',
    overflow: 'hidden',
  },
  webView: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
  },
  debugOutline: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(47, 75, 245, 0.75)',
    borderRadius: 10,
    padding: 6,
  },
});
