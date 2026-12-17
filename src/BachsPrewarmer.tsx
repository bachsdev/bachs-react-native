import { StyleSheet, View } from 'react-native';
import WebView from 'react-native-webview';
import { BachsEnvironment } from './environment';

export type BachsWebViewPrewarmerProps = {
  environment?: BachsEnvironment;
  /** Disable prewarming conditionally without unmounting parent screens. */
  enabled?: boolean;
};

/**
 * Mount once near your app root or cart screen to warm the OS WebView renderer
 * process, TLS connection, and cached `/elements/mobile` JS/CSS/font assets
 * before the buyer taps Pay.
 */
export function BachsWebViewPrewarmer({
  environment = BachsEnvironment.sandbox,
  enabled = true,
}: BachsWebViewPrewarmerProps) {
  if (!enabled) return null;

  return (
    <View style={styles.hidden} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
      <WebView
        source={{ uri: environment.mobileElementsUrl }}
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        onMessage={() => {}}
        onError={() => {}}
        style={styles.webView}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
    left: -9999,
    top: -9999,
    overflow: 'hidden',
  },
  webView: {
    width: 1,
    height: 1,
  },
});
