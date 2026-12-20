import type {
  BachsAppearance,
  BachsLayout,
  BachsRedirectSheetStyle,
  BachsVerificationLayout,
} from './appearance';
import type { BachsCheckoutController } from './controller';
import { BachsMobileWebView } from './ElementWebView';
import { BachsEnvironment } from './environment';

export { prefetchBachsCheckout } from './elementBridge';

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
