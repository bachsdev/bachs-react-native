import assert from 'node:assert/strict';
import test from 'node:test';
import { BachsEnvironment } from '../src/environment';
import { contrastForeground, isDarkAppearance, isEmptyAppearance, toAppearancePayload } from '../src/appearance';
import { BachsCheckoutController } from '../src/controller';
import { formatBachsPrice, paymentButtonLabel } from '../src/format';
import {
  BACHS_MOBILE_PROTOCOL,
  extractIntentFallbackUrl,
  isBachsReturnPath,
  isReturnDestination,
  parseBridgeMessage,
} from '../src/protocol';

test('BachsEnvironment builds mobileElementsUrl and validates origin', () => {
  assert.equal(BachsEnvironment.live.mobileElementsUrl, 'https://checkout.bachs.io/elements/mobile');
  assert.equal(BachsEnvironment.sandbox.mobileElementsUrl, 'https://sandbox-checkout.bachs.io/elements/mobile');

  const local = BachsEnvironment.custom('http://127.0.0.1:4243');
  assert.equal(local.mobileElementsUrl, 'http://127.0.0.1:4243/elements/mobile');
  assert.equal(local.matchesOrigin('http://127.0.0.1:4243/elements/mobile'), true);
  assert.equal(local.matchesOrigin('https://evil.example/elements/mobile'), false);

  assert.throws(() => BachsEnvironment.custom('http://insecure.example.com'));
});

test('BachsAppearance serialization and contrast helpers', () => {
  assert.equal(isEmptyAppearance(undefined), true);
  assert.equal(isEmptyAppearance({}), true);
  assert.equal(isDarkAppearance({ theme: 'night' }), true);
  assert.equal(isDarkAppearance({ theme: 'bachs' }), false);

  const payload = toAppearancePayload({
    theme: 'bachs',
    variables: { colorPrimary: '#B8502A', borderRadius: '12px' },
    rules: { '.Tab--selected': { borderColor: '#B8502A' } },
  });
  assert.deepEqual(payload, {
    theme: 'bachs',
    variables: { colorPrimary: '#B8502A', borderRadius: '12px' },
    rules: { '.Tab--selected': { borderColor: '#B8502A' } },
  });

  assert.equal(contrastForeground('#141414'), '#FFFFFF');
  assert.equal(contrastForeground('#FAF7F2'), '#141414');
});

test('BachsCheckoutController updates state from bridge events and resolves confirm()', async () => {
  const sent: string[] = [];
  const controller = new BachsCheckoutController();
  controller.attach({ injectJavaScript: (script) => sent.push(script) });

  controller.handleWebEvent('ready', { amount: '25000.00', currency: 'NGN' });
  assert.equal(controller.state.ready, true);
  assert.equal(controller.state.amount, '25000.00');
  assert.equal(controller.state.currency, 'NGN');

  controller.handleWebEvent('change', {
    complete: true,
    method: 'NGN_OPAY',
    status: 'requires_action',
    verification: { type: 'pin', canResend: false },
  });
  assert.equal(controller.state.complete, true);
  assert.equal(controller.state.method, 'NGN_OPAY');
  assert.equal(controller.state.verification?.type, 'pin');

  const confirmPromise = controller.confirm({ email: 'ngozi@example.com' });
  assert.equal(controller.state.busy, true);
  assert.equal(sent.length, 1);
  assert.match(sent[0]!, /"type":"confirm"/);

  controller.handleResponse({
    id: 'req_1',
    result: { paymentIntent: { status: 'succeeded', id: 'chg_123' } },
  });
  const result = await confirmPromise;
  assert.equal(result.status, 'succeeded');
  assert.equal(result.chargeId, 'chg_123');
  assert.equal(controller.state.busy, false);

  controller.handleWebEvent('succeeded', { chargeId: 'chg_123' });
  assert.equal(controller.state.status, 'succeeded');
  assert.equal(controller.state.verification, undefined);
  controller.dispose();
});

test('BachsCheckoutController keeps crypto currency while quote reloads', () => {
  const controller = new BachsCheckoutController();

  controller.handleWebEvent('change', {
    method: 'CRYPTO',
    currency: 'NGN',
    amount: '15.625',
    amountCurrency: 'USDT_BEP20',
    status: 'processing',
  });
  assert.equal(controller.state.amount, '15.625');
  assert.equal(controller.state.currency, 'USDT_BEP20');

  controller.handleWebEvent('change', {
    method: 'CRYPTO',
    currency: 'NGN',
    amount: null,
    amountCurrency: null,
  });
  assert.equal(controller.state.status, 'open');
  assert.equal(controller.state.amount, '15.625');
  assert.equal(controller.state.currency, 'USDT_BEP20');

  controller.handleWebEvent('change', {
    method: 'NGN_BANK_TRANSFER',
    currency: 'NGN',
    amount: '25000.00',
    amountCurrency: 'NGN',
  });
  assert.equal(controller.state.amount, '25000.00');
  assert.equal(controller.state.currency, 'NGN');
  controller.dispose();
});

test('Protocol helpers detect Bachs return URLs, intent fallbacks, and bridge messages', () => {
  assert.equal(
    isBachsReturnPath('https://api.bachs.io/v1/public/checkouts/tok_123/charges/chg_456/return'),
    true,
  );
  assert.equal(isBachsReturnPath('https://checkout.opayweb.com/pay/abc'), false);

  assert.equal(
    isReturnDestination('https://merchant.example/done?checkout_id=chk_123&redirect_status=succeeded'),
    true,
  );
  assert.equal(
    isReturnDestination('https://merchant.example/custom?ok=1', 'https://merchant.example/custom'),
    true,
  );
  assert.equal(isReturnDestination('https://checkout.opayweb.com/pay/abc'), false);

  assert.equal(
    extractIntentFallbackUrl(
      'intent://pay#Intent;scheme=opay;S.browser_fallback_url=https%3A%2F%2Fcheckout.opayweb.com%2Ffallback;end',
    ),
    'https://checkout.opayweb.com/fallback',
  );

  const parsed = parseBridgeMessage(JSON.stringify({ protocol: BACHS_MOBILE_PROTOCOL, type: 'hello' }));
  assert.equal(parsed?.type, 'hello');
  assert.equal(parseBridgeMessage('{"type":"hello"}'), null);
});

test('Price and Pay button label formatting', () => {
  assert.equal(formatBachsPrice('NGN', '25000'), 'NGN 25,000.00');
  assert.equal(formatBachsPrice('USD', '16.02'), 'USD 16.02');
  assert.equal(formatBachsPrice('USDT_BEP20', '15.625'), '15.625 USDT');
  assert.equal(
    paymentButtonLabel(
      { ready: true, complete: true, dirty: false, busy: false, status: 'open', method: 'NGN_OPAY' },
      'NGN 25,000.00',
    ),
    'Continue to OPay',
  );
  assert.equal(
    paymentButtonLabel(
      {
        ready: true,
        complete: true,
        dirty: false,
        busy: false,
        status: 'open',
        verification: { type: 'pin', canResend: false },
      },
      'NGN 25,000.00',
    ),
    'Submit PIN',
  );
});

test('BachsCheckoutController forwards layout updates and redirect return refresh', () => {
  const sent: string[] = [];
  const controller = new BachsCheckoutController();
  controller.attach({ injectJavaScript: (script) => sent.push(script) });

  controller.updateAppearance({ theme: 'night' }, { layout: 'tabs' });
  assert.match(sent[0]!, /"type":"appearance"/);
  assert.match(sent[0]!, /"layout":"tabs"/);

  controller.refresh({ returned: true });
  assert.match(sent[1]!, /"type":"refresh"/);
  assert.match(sent[1]!, /"returned":true/);

  controller.refresh();
  assert.doesNotMatch(sent[2]!, /"returned"/);
  controller.dispose();
});
