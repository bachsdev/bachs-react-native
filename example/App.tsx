import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  BachsCardElement,
  BachsEnvironment,
  BachsPaymentElement,
  BachsPaymentSheet,
  formatBachsPrice,
  paymentButtonLabel,
  useBachsCheckoutController,
  useBachsCheckoutState,
  type BachsAppearance,
  type BachsLayout,
} from '@bachs/react-native';

const LOCAL_HOST = Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1';
const LOCAL_ENV = BachsEnvironment.custom(`http://${LOCAL_HOST}:4243`);

const AMOUNTS: Record<string, string> = {
  NGN: '25000.00',
  USD: '20.00',
  GHS: '250.00',
  KES: '2500.00',
};

const CURRENCIES = ['NGN', 'USD', 'GHS', 'KES'] as const;
type ThemePreset = 'default' | 'night' | 'branded';
type DemoTab = 'sheet' | 'inline' | 'card';

const APPEARANCES: Record<ThemePreset, BachsAppearance> = {
  default: {},
  night: { theme: 'night' },
  branded: {
    theme: 'bachs',
    variables: {
      colorPrimary: '#B8502A',
      colorBackground: '#FAF7F2',
      colorText: '#231C16',
      colorTextSecondary: '#6F6358',
      borderRadius: '10px',
    },
    rules: {
      '.Tab--selected': {
        borderColor: '#B8502A',
        backgroundColor: '#FFFDF9',
      },
    },
  },
};

async function createDemoClientSecret(currency: string): Promise<string> {
  const response = await fetch(`http://${LOCAL_HOST}:4242/create-checkout`, {
    method: 'POST',
    headers: {
      Origin: 'http://localhost:4242',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      currency,
      amount: AMOUNTS[currency] ?? '25000.00',
    }),
  });
  const body = (await response.json()) as { client_secret?: string; error?: string };
  if (!response.ok || !body.client_secret) {
    throw new Error(body.error ?? `Could not create checkout (HTTP ${response.status})`);
  }
  return body.client_secret;
}

function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
        {selected ? `✓ ${label}` : label}
      </Text>
    </Pressable>
  );
}

function PaymentSheetTab({ outline }: { outline: boolean }) {
  const [layout, setLayout] = useState<BachsLayout>('tabs');
  const [theme, setTheme] = useState<ThemePreset>('default');
  const [currency, setCurrency] = useState<string>('NGN');
  const [opening, setOpening] = useState(false);
  const [sheetSecret, setSheetSecret] = useState<string | null>(null);
  const [lastChargeId, setLastChargeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const openSheet = useCallback(async () => {
    setOpening(true);
    setError(null);
    try {
      const secret = await createDemoClientSecret(currency);
      setSheetSecret(secret);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOpening(false);
    }
  }, [currency]);

  return (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>Layout</Text>
        <View style={styles.chipRow}>
          <Chip label="Tabs" selected={layout === 'tabs'} onPress={() => setLayout('tabs')} />
          <Chip label="Accordion" selected={layout === 'accordion'} onPress={() => setLayout('accordion')} />
        </View>

        <Text style={[styles.sectionLabel, styles.sectionGap]}>Theme</Text>
        <View style={styles.chipRow}>
          <Chip label="Default" selected={theme === 'default'} onPress={() => setTheme('default')} />
          <Chip label="Night" selected={theme === 'night'} onPress={() => setTheme('night')} />
          <Chip label="Branded" selected={theme === 'branded'} onPress={() => setTheme('branded')} />
        </View>

        <Text style={[styles.sectionLabel, styles.sectionGap]}>Currency</Text>
        <View style={styles.chipRow}>
          {CURRENCIES.map((code) => (
            <Chip
              key={code}
              label={code}
              selected={currency === code}
              onPress={() => setCurrency(code)}
            />
          ))}
        </View>
      </View>

      <Pressable
        disabled={opening}
        onPress={() => void openSheet()}
        accessibilityRole="button"
        style={({ pressed }) => [styles.primaryBtn, (opening || pressed) && styles.pressed]}
      >
        {opening ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <Text style={styles.primaryBtnText}>Open Bachs Payment Sheet</Text>
        )}
      </Pressable>

      {lastChargeId ? (
        <View style={styles.successBanner}>
          <Text style={styles.successText}>Completed · {lastChargeId}</Text>
        </View>
      ) : null}

      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <BachsPaymentSheet
        visible={sheetSecret !== null}
        clientSecret={sheetSecret}
        environment={LOCAL_ENV}
        appearance={APPEARANCES[theme]}
        layout={layout}
        merchantName="Bachs Demo Merchant"
        currency={currency}
        email="ngozi@example.com"
        name="Ngozi Okafor"
        returnUrlPrefix="http://localhost:4242/return"
        showDebugOutline={outline}
        onDismiss={(result) => {
          setSheetSecret(null);
          if (result.completed && result.chargeId) {
            setLastChargeId(result.chargeId);
          }
        }}
      />
    </ScrollView>
  );
}

function InlineElementTab({ outline }: { outline: boolean }) {
  const controller = useBachsCheckoutController();
  const state = useBachsCheckoutState(controller);
  const [layout, setLayout] = useState<BachsLayout>('tabs');
  const [theme, setTheme] = useState<ThemePreset>('default');
  const [currency, setCurrency] = useState<string>('NGN');
  const [secret, setSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSession = useCallback(async (curr: string) => {
    setSecret(null);
    setError(null);
    controller.reset();
    try {
      const next = await createDemoClientSecret(curr);
      setSecret(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [controller]);

  useEffect(() => {
    void loadSession(currency);
  }, [currency, loadSession]);

  const headline = state.currency && state.amount ? formatBachsPrice(state.currency, state.amount) : '';
  const hasMethod = Boolean(state.method);
  const showPay =
    state.ready &&
    hasMethod &&
    state.status !== 'succeeded' &&
    state.status !== 'processing' &&
    state.verification?.type !== '3ds';
  const isDark = theme === 'night';
  const surfaceBg =
    APPEARANCES[theme].variables?.colorBackground ?? (isDark ? '#181818' : '#FFFFFF');

  return (
    <View style={styles.flex}>
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.compactControls}>
          <View style={styles.chipRow}>
            <Chip label="Tabs" selected={layout === 'tabs'} onPress={() => setLayout('tabs')} />
            <Chip label="Accordion" selected={layout === 'accordion'} onPress={() => setLayout('accordion')} />
            <Chip label="Default" selected={theme === 'default'} onPress={() => setTheme('default')} />
            <Chip label="Night" selected={theme === 'night'} onPress={() => setTheme('night')} />
            <Chip label="Branded" selected={theme === 'branded'} onPress={() => setTheme('branded')} />
          </View>
          <View style={styles.chipRow}>
            {CURRENCIES.map((code) => (
              <Chip
                key={code}
                label={code}
                selected={currency === code}
                onPress={() => setCurrency(code)}
              />
            ))}
          </View>
        </View>

        {error ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : secret ? (
          <View style={[styles.elementCard, { backgroundColor: surfaceBg }]}>
            <BachsPaymentElement
              clientSecret={secret}
              controller={controller}
              environment={LOCAL_ENV}
              appearance={APPEARANCES[theme]}
              layout={layout}
              currency={currency}
              email="ngozi@example.com"
              name="Ngozi Okafor"
              returnUrlPrefix="http://localhost:4242/return"
              showDebugOutline={outline}
            />
          </View>
        ) : (
          <View style={styles.centerSpinner}>
            <ActivityIndicator size="small" color="#2F4BF5" />
          </View>
        )}
      </ScrollView>

      {showPay ? (
        <View style={styles.stickyFooter}>
          <Pressable
            disabled={state.busy}
            onPress={() => void controller.confirm({ email: 'ngozi@example.com' })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.primaryBtn, (state.busy || pressed) && styles.pressed]}
          >
            {state.busy ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>{paymentButtonLabel(state, headline)}</Text>
            )}
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function CardBoxTab({ outline }: { outline: boolean }) {
  const controller = useBachsCheckoutController();
  const state = useBachsCheckoutState(controller);
  const [secret, setSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        setSecret(await createDemoClientSecret('NGN'));
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);

  const headline = state.currency && state.amount ? formatBachsPrice(state.currency, state.amount) : 'NGN 25,000.00';

  return (
    <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>Composable Card Element</Text>
        <Text style={styles.subtitle}>
          Only the card fields & verification step sit inside Bachs&apos; PCI-isolated WebView.
        </Text>
        {error ? (
          <Text style={styles.errorText}>{error}</Text>
        ) : secret ? (
          <BachsCardElement
            clientSecret={secret}
            controller={controller}
            environment={LOCAL_ENV}
            currency="NGN"
            email="ngozi@example.com"
            name="Ngozi Okafor"
            cardLabel="Card details"
            returnUrlPrefix="http://localhost:4242/return"
            showDebugOutline={outline}
          />
        ) : (
          <View style={styles.centerSpinner}>
            <ActivityIndicator size="small" color="#2F4BF5" />
          </View>
        )}
      </View>

      {state.ready && state.status !== 'succeeded' ? (
        <Pressable
          disabled={state.busy}
          onPress={() => void controller.confirm({ email: 'ngozi@example.com' })}
          accessibilityRole="button"
          style={({ pressed }) => [styles.primaryBtn, (state.busy || pressed) && styles.pressed]}
        >
          {state.busy ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.primaryBtnText}>{paymentButtonLabel(state, headline)}</Text>
          )}
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

export default function App() {
  const [tab, setTab] = useState<DemoTab>('sheet');
  const [outline, setOutline] = useState(false);

  const tabTitle =
    tab === 'sheet' ? 'Payment Sheet' : tab === 'inline' ? 'Inline Element' : 'Card Box';

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <StatusBar style="dark" />
        <View style={styles.topBar}>
          <View style={styles.flex}>
            <Text style={styles.appTitle}>@bachs/react-native · {tabTitle}</Text>
            <Text style={styles.appSub}>Direct /elements/mobile · Zero nested iframe</Text>
          </View>
          <Pressable
            onPress={() => setOutline((v) => !v)}
            accessibilityRole="button"
            style={[styles.outlineBtn, outline && styles.outlineBtnActive]}
          >
            <Text style={[styles.outlineText, outline && styles.outlineTextActive]}>
              {outline ? 'Outline ON' : 'Outline OFF'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.flex}>
          {tab === 'sheet' ? (
            <PaymentSheetTab outline={outline} />
          ) : tab === 'inline' ? (
            <InlineElementTab outline={outline} />
          ) : (
            <CardBoxTab outline={outline} />
          )}
        </View>

        <View style={styles.bottomBar}>
          {(
            [
              ['sheet', 'Payment Sheet'],
              ['inline', 'Inline Element'],
              ['card', 'Card Box'],
            ] as const
          ).map(([id, label]) => {
            const active = tab === id;
            return (
              <Pressable
                key={id}
                onPress={() => setTab(id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.navItem, active && styles.navItemActive]}
              >
                <Text style={[styles.navText, active && styles.navTextActive]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F6F7FB' },
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E7EB',
    gap: 12,
  },
  appTitle: { fontSize: 15, fontWeight: '700', color: '#141414' },
  appSub: { fontSize: 11.5, color: '#6B7280', marginTop: 2 },
  outlineBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
  },
  outlineBtnActive: {
    borderColor: '#2F4BF5',
    backgroundColor: '#EEF2FF',
  },
  outlineText: { fontSize: 12, fontWeight: '600', color: '#374151' },
  outlineTextActive: { color: '#2F4BF5' },
  scrollContent: { padding: 16, gap: 14 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E5E7EB',
  },
  elementCard: {
    borderRadius: 14,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E5E7EB',
  },
  compactControls: { gap: 8 },
  sectionLabel: { fontSize: 13, fontWeight: '700', color: '#141414', marginBottom: 8 },
  sectionGap: { marginTop: 14 },
  subtitle: { fontSize: 13, color: '#6B7280', marginBottom: 12 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
  },
  chipSelected: {
    borderColor: '#2F4BF5',
    backgroundColor: '#EEF2FF',
  },
  chipText: { fontSize: 13, fontWeight: '600', color: '#374151' },
  chipTextSelected: { color: '#2F4BF5' },
  primaryBtn: {
    height: 50,
    borderRadius: 12,
    backgroundColor: '#141414',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.8 },
  primaryBtnText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  stickyFooter: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E7EB',
  },
  centerSpinner: { paddingVertical: 32, alignItems: 'center' },
  successBanner: {
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  successText: { color: '#065F46', fontSize: 13, fontWeight: '600' },
  errorBanner: {
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorText: { color: '#991B1B', fontSize: 13, fontWeight: '500' },
  bottomBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E7EB',
    paddingHorizontal: 8,
    paddingVertical: 8,
    gap: 6,
  },
  navItem: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
  },
  navItemActive: {
    backgroundColor: '#EEF2FF',
  },
  navText: { fontSize: 12.5, fontWeight: '600', color: '#6B7280' },
  navTextActive: { color: '#2F4BF5' },
});
