# Changelog

All notable changes to `@bachs/react-native` will be documented in this file.

## 0.1.1

* Fixed: the keyboard closed after every digit when typing a mobile money number.
* Fixed (Android): the keyboard covered the card fields and the Pay button in the Payment Sheet.
* Fixed: after moving to a new `clientSecret`, Pay could still charge the previous order until the new one loaded. The old form now clears at once, and `confirm()` returns an error until the new order is ready.
* Fixed: a reused `BachsCheckoutController` could report a new, unpaid order as paid, with the previous order's charge id.
* Fixed (Android): links to wallet apps such as OPay did nothing. Both `opay://` and `intent://` links now open the app, with no manifest changes needed.
* Changed: closing the sheet during a payment asks "Leave this payment?" with side-by-side buttons, and Leave is red.

## 0.1.0

* Initial release of `@bachs/react-native` for Expo Go, Expo Dev Builds, and Bare React Native (including New Architecture / Fabric).
* Added `BachsPaymentSheet` modal sheet with merchant header, formatted price, contextual Pay CTA, frosted backdrop close pill, and confirmation overlay for active payments.
* Added inline `BachsPaymentElement` and compact `BachsCardElement` backed by Bachs' PCI-isolated `/elements/mobile` WebView runtime and `BachsCheckoutController`.
* Added `BachsWebViewPrewarmer` and `prefetchBachsCheckout` for low-latency sheet opens.
* Added customizable `BachsRedirectSheet` for 3D Secure and OPay redirects with `/return` auto-close, glossy progress bar, and external wallet handoff.
* Full `BachsAppearance` theming support (`bachs`, `night`, `flat`, custom CSS variables, and rules).
