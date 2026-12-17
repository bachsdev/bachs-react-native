import type { BachsCheckoutState } from './controller';

const FIAT_CURRENCIES = new Set([
  'NGN',
  'USD',
  'GHS',
  'KES',
  'GBP',
  'EUR',
  'ZAR',
  'XOF',
  'XAF',
  'TZS',
  'UGX',
  'RWF',
  'MWK',
  'ZMW',
]);

/**
 * Formats fiat (`NGN 25,000.00`) vs crypto (`15.625 USDT`) prices cleanly
 * for the Payment Sheet headline and Pay button.
 */
export function formatBachsPrice(currency: string, amount: string): string {
  const upper = currency.trim().toUpperCase();
  const baseCode = upper.includes('_') ? upper.split('_')[0]! : upper;
  const numeric = Number(amount.replace(/,/g, ''));

  if (!FIAT_CURRENCIES.has(baseCode)) {
    const cleanAmount = Number.isFinite(numeric)
      ? numeric.toLocaleString('en-US', { maximumFractionDigits: 8 })
      : amount;
    return `${cleanAmount} ${baseCode}`;
  }

  const formatted = Number.isFinite(numeric)
    ? numeric.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : amount;
  return `${baseCode} ${formatted}`;
}

export function paymentButtonLabel(state: BachsCheckoutState, headlineAmount: string): string {
  if (state.busy) return 'Processing…';
  switch (state.verification?.type) {
    case 'pin':
      return 'Submit PIN';
    case 'otp':
      return 'Verify code';
    case 'address':
      return 'Verify address';
  }
  if (state.method === 'opay' || state.method === 'NGN_OPAY') {
    return 'Continue to OPay';
  }
  return headlineAmount ? `Pay ${headlineAmount}` : 'Pay';
}
