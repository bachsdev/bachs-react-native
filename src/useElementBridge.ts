import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Keyboard } from 'react-native';
import type WebView from 'react-native-webview';
import type { WebViewMessageEvent } from 'react-native-webview';
import {
  toAppearancePayload,
  type BachsAppearance,
  type BachsLayout,
  type BachsVerificationLayout,
} from './appearance';
import type { BachsCheckoutController } from './controller';
import {
  buildElementInitMessage,
  computeHeightDuration,
  consumePrefetchedBootstrap,
  DISMISS_KEYBOARD_SCRIPT,
  dispatchElementBridgeMessage,
  getInflightBootstrap,
  prefetchBachsCheckout,
  shouldDismissKeyboardForMethod,
} from './elementBridge';
import type { BachsEnvironment } from './environment';
import { skeletonHeightFor } from './LoadingSkeleton';
import { parseBridgeMessage } from './protocol';

export function useElementBridge({
  webViewRef,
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
  onSucceeded,
  onHeightChanged,
  showDebugOutline,
  animateHeight,
}: {
  webViewRef: React.RefObject<WebView<object> | null>;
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
  onSucceeded?: (chargeId: string) => void;
  onHeightChanged?: (height: number) => void;
  showDebugOutline: boolean;
  animateHeight: boolean;
}) {
  const cardOnly = mode === 'card';
  const outlineExtra = showDebugOutline ? 15 : 0;
  const initialSkeleton = skeletonHeightFor(layout, cardOnly);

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

  const prevSecretRef = useRef(clientSecret);

  const sendInit = useCallback(() => {
    if (!originTrusted.current || !clientSecret) return;
    const dispatch = (bootstrap: Record<string, unknown> | null) => {
      controller.sendMessage(
        buildElementInitMessage({
          clientSecret,
          mode,
          layout,
          verificationLayout,
          hideCurrencySelector,
          cardLabel,
          appearance,
          currency,
          email,
          name,
          bootstrap,
        }),
      );
    };

    const cached = consumePrefetchedBootstrap(clientSecret, mode, layout, currency);
    if (cached) {
      dispatch(cached);
      return;
    }
    const inflight = getInflightBootstrap(clientSecret, mode, layout, currency);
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
    prefetchBachsCheckout({ clientSecret, environment, mode, layout, currency, email, name });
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
    webViewRef.current?.injectJavaScript(DISMISS_KEYBOARD_SCRIPT);
  }, [webViewRef]);

  useEffect(() => {
    controller.attach({
      injectJavaScript: (script) => {
        webViewRef.current?.injectJavaScript(script);
      },
      dismissKeyboard,
    });
    controller.startCheckout();
    return () => {
      clearTimers();
      controller.detach();
    };
  }, [clearTimers, controller, dismissKeyboard, webViewRef]);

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
    Animated.timing(animatedHeight, {
      toValue: targetHeight,
      duration: computeHeightDuration(delta),
      easing: Easing.bezier(0.32, 0.72, 0, 1),
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished) setWebHeight(targetHeight);
    });
  }, [animateHeight, animatedHeight, targetHeight]);

  // Re-init (or reset) whenever clientSecret changes without reloading the WebView.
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
    // Clear the old order's form now. Left up until the new order loads, Pay would charge the old one.
    controller.resetFrame();
    setRedirectUrl(null);
    setRedirectDone(false);
    if (!clientSecret) return;
    if (originTrusted.current && helloReceived.current) {
      sendInitRef.current();
    } else if (wasFailed || (helloReceived.current && !originTrusted.current)) {
      helloReceived.current = false;
      originTrusted.current = false;
      setReloadNonce((n) => n + 1);
    }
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
    if (readyRef.current && currency) controller.updateCurrency(currency);
  }, [controller, currency]);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      const msg = parseBridgeMessage(event.nativeEvent.data);
      if (!msg) return;

      dispatchElementBridgeMessage(msg, {
        onHello: () => {
          originTrusted.current = true;
          helloReceived.current = true;
          sendInitRef.current();
        },
        onResize: (raw) => {
          setWebHeight((prev) => Math.max(prev, raw));
          setMeasuredHeight(raw);
          if (readyRef.current && !shownRef.current) {
            reveal(raw);
          } else if (shownRef.current) {
            onHeightChanged?.(raw + outlineExtra);
          }
        },
        onNavigate: (rawUrl) => {
          dismissKeyboard();
          setRedirectDone(false);
          setRedirectUrl(rawUrl);
        },
        onCloseRedirect: () => setRedirectDone(true),
        onResponse: (responseMsg) => controller.handleResponse(responseMsg),
        onEvent: (eventName, detail) => {
          // Before `ready`, these can only be the previous order's last messages.
          if (!readyRef.current && (eventName === 'change' || eventName === 'succeeded')) return;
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
            if (shouldDismissKeyboardForMethod(nextMethod, controller.state.method)) {
              dismissKeyboard();
            }
          }
          controller.handleWebEvent(eventName, detail);
          if (eventName === 'succeeded') {
            dismissKeyboard();
            onSucceeded?.(typeof detail.chargeId === 'string' ? detail.chargeId : '');
          }
        },
      });
    },
    [controller, dismissKeyboard, measuredHeight, onHeightChanged, onSucceeded, outlineExtra, reveal],
  );

  const handleShouldStart = useCallback(
    (request: { url: string; isTopFrame?: boolean }) => {
      const url = request.url;
      if (!url) return false;
      if (request.isTopFrame === false || environment.matchesOrigin(url)) return true;
      if (url.startsWith('https://') || url.startsWith('http://')) {
        setRedirectDone(false);
        setRedirectUrl(url);
      }
      return false;
    },
    [environment],
  );

  return {
    cardOnly,
    originTrusted,
    readyRef,
    animatedHeight,
    coverOpacity,
    reloadNonce,
    targetHeight,
    webHeight,
    coverGone,
    loadFailed,
    loadErrorMessage,
    redirectUrl,
    setRedirectUrl,
    redirectDone,
    setRedirectDone,
    markLoadFailed,
    retryLoad,
    handleMessage,
    handleShouldStart,
  };
}
