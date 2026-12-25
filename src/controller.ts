import type { BachsAppearance, BachsLayout, BachsVerificationLayout } from './appearance';
import { isEmptyAppearance, toAppearancePayload } from './appearance';
import { buildReceiveScript } from './protocol';

export type BachsVerification = {
  /** `'pin'`, `'otp'`, `'address'`, `'3ds'`, or `'phone'`. */
  type: string;
  canResend: boolean;
  message?: string;
  sentTo?: string;
};

export type BachsError = {
  message: string;
  code?: string;
  declineCode?: string;
};

export type BachsCheckoutState = {
  ready: boolean;
  complete: boolean;
  dirty: boolean;
  busy: boolean;
  amount?: string;
  currency?: string;
  method?: string;
  status: string;
  chargeId?: string;
  verification?: BachsVerification;
  instructions?: Record<string, unknown>;
  error?: BachsError;
};

export type BachsConfirmResult = {
  status: string;
  chargeId?: string;
  error?: BachsError;
  instructions?: Record<string, unknown>;
};

export type BachsPaymentSheetResult = {
  completed: boolean;
  chargeId?: string;
};

export type WebViewTransport = {
  injectJavaScript: (script: string) => void;
  dismissKeyboard?: () => void;
};

type PendingEntry = {
  resolve: (value: Record<string, unknown>) => void;
  timer: ReturnType<typeof setTimeout>;
};

type Listener = (state: BachsCheckoutState) => void;

const INITIAL_STATE: BachsCheckoutState = {
  ready: false,
  complete: false,
  dirty: false,
  busy: false,
  status: 'open',
};

function parseError(raw: Record<string, unknown>): BachsError {
  return {
    message: typeof raw.message === 'string' && raw.message ? raw.message : 'Payment failed.',
    ...(typeof raw.code === 'string' ? { code: raw.code } : {}),
    ...(typeof raw.decline_code === 'string' ? { declineCode: raw.decline_code } : {}),
  };
}

function parseVerification(raw: Record<string, unknown>): BachsVerification {
  return {
    type: typeof raw.type === 'string' ? raw.type : '',
    canResend: raw.canResend === true,
    ...(typeof raw.message === 'string' ? { message: raw.message } : {}),
    ...(typeof raw.sentTo === 'string' ? { sentTo: raw.sentTo } : {}),
  };
}

export class BachsCheckoutController {
  private _state: BachsCheckoutState = { ...INITIAL_STATE };
  private _listeners = new Set<Listener>();
  private _transport: WebViewTransport | null = null;
  private _nextId = 1;
  private _pending = new Map<string, PendingEntry>();
  private _formLoaded = false;

  get state(): BachsCheckoutState {
    return this._state;
  }

  subscribe(listener: Listener): () => void {
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  private setState(next: BachsCheckoutState): void {
    this._state = next;
    for (const listener of this._listeners) {
      listener(next);
    }
  }

  attach(transport: WebViewTransport): void {
    this._transport = transport;
  }

  detach(): void {
    this._transport = null;
    this._formLoaded = false;
    if (this._pending.size === 0) return;
    this.settlePending('Checkout closed.');
    this.setState({ ...this._state, busy: false, error: { message: 'Checkout closed.' } });
  }

  private settlePending(message: string): void {
    for (const entry of this._pending.values()) {
      clearTimeout(entry.timer);
      entry.resolve({ abandoned: true, error: { message } });
    }
    this._pending.clear();
  }

  /**
   * Forgets the previous order. Without this, a reused controller reports the
   * last order's "succeeded" and charge id for an order nobody has paid.
   */
  startCheckout(): void {
    this._formLoaded = false;
    this.settlePending('The checkout changed before this payment finished.');
    this.reset();
  }

  reset(): void {
    this.setState({ ...INITIAL_STATE });
  }

  /** Clears checkout state inside the WebView so a pooled WebView can be reused cleanly. */
  resetFrame(): void {
    this.startCheckout();
    this.sendMessage({ type: 'reset' });
  }

  sendMessage(message: Record<string, unknown>): void {
    if (!this._transport) return;
    this._transport.injectJavaScript(buildReceiveScript(message));
  }

  updateAppearance(
    appearance?: BachsAppearance,
    options?: { layout?: BachsLayout; verificationLayout?: BachsVerificationLayout },
  ): void {
    this.sendMessage({
      type: 'appearance',
      appearance: isEmptyAppearance(appearance) ? null : toAppearancePayload(appearance),
      ...(appearance?.fonts?.length ? { fonts: appearance.fonts } : {}),
      ...(options?.layout ? { layout: options.layout } : {}),
      ...(options?.verificationLayout ? { verificationLayout: options.verificationLayout } : {}),
    });
  }

  updateCurrency(currency: string): void {
    this.sendMessage({
      type: 'updateCurrency',
      currency: currency.toUpperCase(),
    });
  }

  updateEmail(email: string, name?: string): void {
    this.sendMessage({
      type: 'updateEmail',
      email,
      ...(name ? { name } : {}),
    });
  }

  updatePaymentMethod(method: string): void {
    this.sendMessage({ type: 'updatePaymentMethod', method });
  }

  updateCryptoAsset(asset: string): void {
    this.sendMessage({ type: 'updateCryptoAsset', asset });
  }

  updatePhoneNumber(phone: string): void {
    this.sendMessage({ type: 'updatePhoneNumber', phone });
  }

  updateNetwork(network: string): void {
    this.sendMessage({ type: 'updateNetwork', network });
  }

  resendVerification(): void {
    this.sendMessage({ type: 'action', action: 'resend' });
  }

  cancelVerification(): void {
    this.sendMessage({ type: 'action', action: 'cancel' });
  }

  switchBank(): void {
    this.sendMessage({ type: 'action', action: 'switch-bank' });
  }

  refresh(options?: { returned?: boolean }): void {
    this.sendMessage({
      type: 'refresh',
      ...(options?.returned ? { returned: true } : {}),
    });
  }

  dismissKeyboard(): void {
    this._transport?.dismissKeyboard?.();
  }

  /** Confirms the active payment method (or submits active PIN/OTP/address). */
  async confirm(options?: { email?: string }): Promise<BachsConfirmResult> {
    this.dismissKeyboard();
    if (!this._formLoaded) {
      return { status: 'error', error: { message: 'The payment form is still loading.' } };
    }
    const id = `req_${this._nextId++}`;
    this.setState({ ...this._state, busy: true, error: undefined });

    const response = await new Promise<Record<string, unknown>>((resolve) => {
      const timer = setTimeout(() => {
        this._pending.delete(id);
        resolve({ error: { message: 'Timed out waiting for payment response.' } });
      }, 5 * 60_000);
      this._pending.set(id, { resolve, timer });
      this.sendMessage({
        type: 'confirm',
        id,
        ...(options?.email ? { email: options.email } : {}),
      });
    });

    const errJson = response.error as Record<string, unknown> | undefined;
    if (errJson && typeof errJson === 'object') {
      const error = parseError(errJson);
      // An abandoned payment must not write here: the state may belong to the next order by now.
      if (response.abandoned !== true) this.setState({ ...this._state, busy: false, error });
      return { status: 'error', error };
    }

    const pi = response.paymentIntent as Record<string, unknown> | undefined;
    const status =
      (typeof pi?.status === 'string' && pi.status) ||
      (typeof response.status === 'string' && response.status) ||
      this._state.status;
    const chargeId = (typeof pi?.id === 'string' && pi.id) || this._state.chargeId;
    const instructions =
      response.instructions && typeof response.instructions === 'object'
        ? (response.instructions as Record<string, unknown>)
        : undefined;

    this.setState({
      ...this._state,
      busy: false,
      status,
      chargeId,
      instructions,
      error: undefined,
    });

    return { status, chargeId, instructions };
  }

  handleWebEvent(eventName: string, detail: Record<string, unknown>): void {
    if (eventName === 'ready') {
      this._formLoaded = true;
      this.setState({
        ...this._state,
        ready: true,
        amount: detail.amount != null ? String(detail.amount) : this._state.amount,
        currency:
          (typeof detail.activeCurrency === 'string' && detail.activeCurrency) ||
          (typeof detail.currency === 'string' && detail.currency) ||
          this._state.currency,
        error: undefined,
      });
      return;
    }

    if (eventName === 'change') {
      const verJson =
        detail.verification && typeof detail.verification === 'object'
          ? (detail.verification as Record<string, unknown>)
          : undefined;
      const verification = verJson ? parseVerification(verJson) : undefined;
      const instructions =
        detail.instructions && typeof detail.instructions === 'object'
          ? (detail.instructions as Record<string, unknown>)
          : undefined;
      const nextAmount = detail.amount != null ? String(detail.amount) : undefined;
      const nextCurrency = typeof detail.amountCurrency === 'string' ? detail.amountCurrency : undefined;

      this.setState({
        ...this._state,
        complete: detail.complete === true,
        dirty: detail.dirty === true,
        amount: nextAmount ?? this._state.amount,
        currency:
          nextAmount != null
            ? (nextCurrency ?? (typeof detail.currency === 'string' ? detail.currency : undefined) ?? this._state.currency)
            : this._state.currency,
        method: typeof detail.method === 'string' ? detail.method : this._state.method,
        // Page omits status when idle (e.g. after "Change payment method").
        status: typeof detail.status === 'string' ? detail.status : 'open',
        chargeId: typeof detail.chargeId === 'string' ? detail.chargeId : this._state.chargeId,
        verification,
        instructions,
      });
      return;
    }

    if (eventName === 'succeeded') {
      this.setState({
        ...this._state,
        busy: false,
        status: 'succeeded',
        chargeId: typeof detail.chargeId === 'string' ? detail.chargeId : this._state.chargeId,
        verification: undefined,
        error: undefined,
      });
      return;
    }

    if (eventName === 'error' || eventName === 'failed') {
      const errObj =
        detail.error && typeof detail.error === 'object'
          ? (detail.error as Record<string, unknown>)
          : detail;
      this.setState({
        ...this._state,
        busy: false,
        error: parseError(errObj),
      });
    }
  }

  handleResponse(message: Record<string, unknown>): void {
    const id = typeof message.id === 'string' ? message.id : '';
    const entry = this._pending.get(id);
    if (!entry) return;
    this._pending.delete(id);
    clearTimeout(entry.timer);
    if (message.error && typeof message.error === 'object') {
      entry.resolve({ error: message.error });
    } else {
      entry.resolve(
        message.result && typeof message.result === 'object'
          ? (message.result as Record<string, unknown>)
          : {},
      );
    }
  }

  dispose(): void {
    this.detach();
    this._listeners.clear();
  }
}
