# Changelog

All notable changes to `@bachs/react-native` will be documented in this file.

## 0.1.0

* Initial release of `@bachs/react-native` for Expo Go, Expo Dev Builds, and Bare React Native (including New Architecture / Fabric).
* Added `BachsPaymentSheet` modal sheet with merchant header, formatted price, contextual Pay CTA, frosted backdrop close pill, and confirmation overlay for active payments.
* Added inline `BachsPaymentElement` and compact `BachsCardElement` backed by Bachs' PCI-isolated `/elements/mobile` WebView runtime and `BachsCheckoutController`.
* Added `BachsWebViewPrewarmer` and `prefetchBachsCheckout` for low-latency sheet opens.
* Added customizable `BachsRedirectSheet` for 3D Secure and OPay redirects with `/return` auto-close, glossy progress bar, and external wallet handoff.
* Full `BachsAppearance` theming support (`bachs`, `night`, `flat`, custom CSS variables, and rules).
