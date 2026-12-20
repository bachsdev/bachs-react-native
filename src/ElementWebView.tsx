import { useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import WebView from 'react-native-webview';
import {
  isDarkAppearance,
  type BachsAppearance,
  type BachsLayout,
  type BachsRedirectSheetStyle,
  type BachsVerificationLayout,
} from './appearance';
import type { BachsCheckoutController } from './controller';
import type { BachsEnvironment } from './environment';
import { BachsLoadErrorView } from './LoadErrorView';
import { BachsLoadingSkeleton } from './LoadingSkeleton';
import { BachsRedirectSheet } from './RedirectSheet';
import { useElementBridge } from './useElementBridge';

export type ElementWebViewProps = {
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

export function BachsMobileWebView({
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
}: ElementWebViewProps) {
  const webViewRef = useRef<WebView<object>>(null);
  const {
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
  } = useElementBridge({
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
  });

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
        onReturning={() => controller.refresh({ returned: true })}
        onClose={(returned) => {
          setRedirectUrl(null);
          setRedirectDone(false);
          if (!returned) controller.refresh({ returned: false });
        }}
        onExternalAppReturn={() => controller.refresh({ returned: true })}
      />
    </Animated.View>
  );

  return showDebugOutline ? <View style={styles.debugOutline}>{box}</View> : box;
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
