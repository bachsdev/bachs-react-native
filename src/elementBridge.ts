import {
  isEmptyAppearance,
  toAppearancePayload,
  type BachsAppearance,
  type BachsLayout,
  type BachsVerificationLayout,
} from './appearance';
import { BachsEnvironment } from './environment';
import type { BridgeMessage } from './protocol';

const PREFETCH_TTL_MS = 15_000;
const prefetchedBootstrap = new Map<string, { data: Record<string, unknown>; fetchedAt: number }>();
const inflightBootstrap = new Map<string, Promise<Record<string, unknown> | null>>();

export const DISMISS_KEYBOARD_SCRIPT =
  'try { const el = document.activeElement; if (el && typeof el.blur === "function") el.blur(); if (window && typeof window.focus === "function") window.focus(); } catch (_) {} true;';

const CARD_METHODS = new Set(['card', 'NGN_CARD', 'USD_CARD']);

function prefetchKey(
  clientSecret: string,
  mode: string,
  layout: BachsLayout,
  currency?: string,
): string {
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
  const {
    clientSecret,
    environment = BachsEnvironment.sandbox,
    mode = 'payment',
    layout = 'accordion',
    currency,
    email,
    name,
  } = options;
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

export function consumePrefetchedBootstrap(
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

export function getInflightBootstrap(
  clientSecret: string,
  mode: string,
  layout: BachsLayout,
  currency?: string,
): Promise<Record<string, unknown> | null> | undefined {
  return inflightBootstrap.get(prefetchKey(clientSecret, mode, layout, currency));
}

export function buildElementInitMessage(params: {
  clientSecret: string;
  mode: 'payment' | 'card';
  layout: BachsLayout;
  verificationLayout: BachsVerificationLayout;
  hideCurrencySelector: boolean;
  cardLabel?: string;
  appearance?: BachsAppearance;
  currency?: string;
  email?: string;
  name?: string;
  bootstrap: Record<string, unknown> | null;
}): Record<string, unknown> {
  const {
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
  } = params;

  return {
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
  };
}

/**
 * The page sends `change` on every key press, so only a move to a different
 * method may close the keyboard. Otherwise it closes after each digit typed.
 */
export function shouldDismissKeyboardForMethod(method: string, previousMethod?: string): boolean {
  return Boolean(method) && method !== previousMethod && !CARD_METHODS.has(method);
}

export function computeHeightDuration(delta: number): number {
  return Math.round(Math.min(380, Math.max(260, 240 + delta * 0.4)));
}

export function dispatchElementBridgeMessage(
  msg: BridgeMessage,
  handlers: {
    onHello: () => void;
    onResize: (height: number) => void;
    onNavigate: (url: string) => void;
    onCloseRedirect: () => void;
    onResponse: (msg: BridgeMessage) => void;
    onEvent: (eventName: string, detail: Record<string, unknown>) => void;
  },
): void {
  if (msg.type === 'hello') {
    handlers.onHello();
    return;
  }

  if (msg.type === 'resize') {
    const raw = msg.height;
    if (typeof raw === 'number' && raw > 24) {
      handlers.onResize(raw);
    }
    return;
  }

  if (msg.type === 'navigate') {
    const rawUrl = typeof msg.url === 'string' ? msg.url : '';
    if (rawUrl.startsWith('https://') || rawUrl.startsWith('http://')) {
      handlers.onNavigate(rawUrl);
    }
    return;
  }

  if (msg.type === 'closeRedirect') {
    handlers.onCloseRedirect();
    return;
  }

  if (msg.type === 'response') {
    handlers.onResponse(msg);
    return;
  }

  if (msg.type === 'event') {
    const eventName = typeof msg.event === 'string' ? msg.event : '';
    const detail =
      msg.detail && typeof msg.detail === 'object' ? (msg.detail as Record<string, unknown>) : {};
    handlers.onEvent(eventName, detail);
  }
}
