import { useEffect, useRef, useState } from 'react';
import { BachsCheckoutController, type BachsCheckoutState } from './controller';

/**
 * Creates and disposes a stable `BachsCheckoutController` instance for a component.
 */
export function useBachsCheckoutController(): BachsCheckoutController {
  const ref = useRef<BachsCheckoutController | null>(null);
  if (!ref.current) {
    ref.current = new BachsCheckoutController();
  }
  useEffect(() => {
    const controller = ref.current;
    return () => {
      controller?.dispose();
    };
  }, []);
  return ref.current;
}

/**
 * Subscribes a React component to live `BachsCheckoutState` updates from a controller.
 */
export function useBachsCheckoutState(controller: BachsCheckoutController): BachsCheckoutState {
  const [state, setState] = useState<BachsCheckoutState>(() => controller.state);

  useEffect(() => {
    setState(controller.state);
    return controller.subscribe(setState);
  }, [controller]);

  return state;
}
