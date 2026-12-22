# @bachs/react-native

Official React Native & Expo SDK for **Bachs Mobile Elements**, backed by Bachs' PCI-isolated `/elements/mobile` runtime (`bachs:mobile:v1`).

Works out of the box in **Expo Go**, **Expo Dev Builds (EAS / `expo prebuild`)**, and **Bare React Native** (including New Architecture / Fabric) — `react-native-webview` is the only native peer dependency.

## Installation

### Expo (Expo Go & Dev Builds)

```bash
npm install @bachs/react-native
npx expo install react-native-webview
```

### Bare React Native

```bash
npm install @bachs/react-native react-native-webview
cd ios && pod install
```

## Three Integration Tiers

### 1. Drop-in Payment Sheet (`<BachsPaymentSheet />`)

```tsx
import { useState } from 'react';
import {
  BachsEnvironment,
  BachsPaymentSheet,
  BachsWebViewPrewarmer,
  prefetchBachsCheckout,
} from '@bachs/react-native';

export function CheckoutScreen({ clientSecret }: { clientSecret: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {/* Optional: prewarm the mobile runtime while the buyer reviews their cart */}
      <BachsWebViewPrewarmer environment={BachsEnvironment.sandbox} />

      <BachsPaymentSheet
        visible={open}
        clientSecret={clientSecret}
        environment={BachsEnvironment.sandbox}
        layout="tabs"
        merchantName="Acme Studio"
        currency="NGN"
        email="ada@example.com"
        name="Ada Okafor"
        returnUrlPrefix="https://shop.example.com/orders/"
        onDismiss={(result) => {
          setOpen(false);
          if (result.completed) {
            console.log('Paid:', result.chargeId);
          }
        }}
      />
    </>
  );
}
```

### 2. Inline Payment Element (`<BachsPaymentElement />`)

```tsx
import {
  BachsEnvironment,
  BachsPaymentElement,
  useBachsCheckoutController,
  useBachsCheckoutState,
} from '@bachs/react-native';

const controller = useBachsCheckoutController();
const state = useBachsCheckoutState(controller);

<BachsPaymentElement
  clientSecret={clientSecret}
  controller={controller}
  environment={BachsEnvironment.sandbox}
  layout="tabs"
  appearance={{
    theme: 'bachs',
    variables: { colorPrimary: '#B8502A', borderRadius: '12px' },
  }}
  onSucceeded={(chargeId) => console.log('Paid:', chargeId)}
/>;
```

### 3. Composable Card Box (`<BachsCardElement />`)

```tsx
<BachsCardElement
  clientSecret={clientSecret}
  controller={controller}
  environment={BachsEnvironment.sandbox}
  onSucceeded={(chargeId) => console.log('Paid:', chargeId)}
/>
```

## Prewarming & Prefetching

- Mount `<BachsWebViewPrewarmer environment={BachsEnvironment.live} />` on your cart screen to warm the WebView cache ahead of checkout.
- Call `prefetchBachsCheckout(clientSecret, BachsEnvironment.live)` as soon as your backend returns `client_secret` to eliminate bootstrap latency when the sheet opens.

## Documentation

Full integration guide, webhook verification, and Appearance API reference: [docs.bachs.io/guides/checkout/elements-mobile](https://docs.bachs.io/guides/checkout/elements-mobile).

## License

MIT — see [LICENSE](LICENSE).
