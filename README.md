# @bachs/react-native

Bachs Mobile Elements SDK for **React Native** and **Expo**, backed by Bachs' PCI-isolated `/elements/mobile` runtime (`bachs:mobile:v1`).

Works in both **Expo** and **bare React Native** with zero custom native Swift/Kotlin plugins required.

## Install

```bash
npm install @bachs/react-native react-native-webview
```

## Three Integration Tiers

### 1. Drop-in Payment Sheet (`<BachsPaymentSheet />`)

```tsx
import { useState } from 'react';
import { BachsEnvironment, BachsPaymentSheet } from '@bachs/react-native';

export function CheckoutScreen({ clientSecret }: { clientSecret: string }) {
  const [open, setOpen] = useState(false);

  return (
    <BachsPaymentSheet
      visible={open}
      clientSecret={clientSecret}
      environment={BachsEnvironment.sandbox}
      layout="tabs"
      merchantName="Acme Studio"
      email="buyer@example.com"
      name="Ngozi Okafor"
      onDismiss={(result) => {
        setOpen(false);
        if (result.completed) {
          console.log('Paid:', result.chargeId);
        }
      }}
    />
  );
}
```

### 2. Inline Payment Element (`<BachsPaymentElement />`)

```tsx
import {
  BachsPaymentElement,
  useBachsCheckoutController,
  useBachsCheckoutState,
} from '@bachs/react-native';

const controller = useBachsCheckoutController();
const state = useBachsCheckoutState(controller);

<BachsPaymentElement
  clientSecret={clientSecret}
  controller={controller}
  appearance={{ theme: 'bachs', variables: { colorPrimary: '#B8502A', borderRadius: '12px' } }}
  onSucceeded={(chargeId) => console.log('Paid:', chargeId)}
/>
```

### 3. Composable Card Box (`<BachsCardElement />`)

```tsx
<BachsCardElement
  clientSecret={clientSecret}
  controller={controller}
  onSucceeded={(chargeId) => console.log('Paid:', chargeId)}
/>
```
