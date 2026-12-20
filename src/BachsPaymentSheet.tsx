import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  contrastForeground,
  isDarkAppearance,
  type BachsAppearance,
  type BachsLayout,
  type BachsRedirectSheetStyle,
} from './appearance';
import { BachsPaymentElement } from './BachsElement';
import type { BachsCheckoutController, BachsPaymentSheetResult } from './controller';
import { BachsEnvironment } from './environment';
import { formatBachsPrice, paymentButtonLabel } from './format';
import { useBachsCheckoutController, useBachsCheckoutState } from './hooks';
import { skeletonHeightFor } from './LoadingSkeleton';

export type BachsPaymentSheetProps = {
  visible: boolean;
  clientSecret: string | null;
  controller?: BachsCheckoutController;
  environment?: BachsEnvironment;
  appearance?: BachsAppearance;
  layout?: BachsLayout;
  merchantName?: string;
  currency?: string;
  email?: string;
  name?: string;
  returnUrlPrefix?: string;
  redirectSheetStyle?: BachsRedirectSheetStyle;
  showDebugOutline?: boolean;
  onDismiss: (result: BachsPaymentSheetResult) => void;
};

/**
 * Drop-in modal bottom sheet presenting Bachs Mobile Elements with a native
 * merchant header, formatted price, contextual Pay button, smooth bidirectional
 * sheet sizing across tabs/methods, and auto-close on success.
 */
export function BachsPaymentSheet({
  visible,
  clientSecret,
  controller: externalController,
  environment = BachsEnvironment.sandbox,
  appearance,
  layout = 'accordion',
  merchantName,
  currency,
  email,
  name,
  returnUrlPrefix,
  redirectSheetStyle,
  showDebugOutline = false,
  onDismiss,
}: BachsPaymentSheetProps) {
  const internalController = useBachsCheckoutController();
  const controller = externalController ?? internalController;
  const state = useBachsCheckoutState(controller);

  const outlineExtra = showDebugOutline ? 15 : 0;
  const initialHeight = skeletonHeightFor(layout) + outlineExtra;
  const [modalMounted, setModalMounted] = useState(visible);
  const [formHeight, setFormHeight] = useState(initialHeight);
  const prevClampedHeightRef = useRef(initialHeight);
  const animatedHeight = useRef(new Animated.Value(initialHeight)).current;
  const scrimOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(Dimensions.get('window').height)).current;
  const paySlotAnim = useRef(new Animated.Value(0)).current;
  const closedRef = useRef(false);
  const keyboardOpenRef = useRef(false);
  const autoCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const onShow = Keyboard.addListener(showEvent, () => {
      keyboardOpenRef.current = true;
    });
    const onHide = Keyboard.addListener(hideEvent, () => {
      keyboardOpenRef.current = false;
    });
    return () => {
      onShow.remove();
      onHide.remove();
    };
  }, []);

  useEffect(() => {
    if (visible && clientSecret) {
      setModalMounted(true);
      closedRef.current = false;
      const nextInitial = skeletonHeightFor(layout) + outlineExtra;
      setFormHeight(nextInitial);
      prevClampedHeightRef.current = nextInitial;
      animatedHeight.setValue(nextInitial);
      paySlotAnim.setValue(0);
      if (!externalController) {
        controller.reset();
      }
      scrimOpacity.setValue(0);
      sheetTranslateY.setValue(Dimensions.get('window').height);
      Animated.parallel([
        Animated.timing(scrimOpacity, {
          toValue: 1,
          duration: 220,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(sheetTranslateY, {
          toValue: 0,
          duration: 300,
          easing: Easing.bezier(0.32, 0.72, 0, 1),
          useNativeDriver: true,
        }),
      ]).start();
    } else if (!visible && modalMounted) {
      Animated.parallel([
        Animated.timing(scrimOpacity, {
          toValue: 0,
          duration: 180,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(sheetTranslateY, {
          toValue: Dimensions.get('window').height,
          duration: 220,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(() => {
        setModalMounted(false);
      });
    }
    return () => {
      if (autoCloseTimer.current) {
        clearTimeout(autoCloseTimer.current);
        autoCloseTimer.current = null;
      }
    };
  }, [
    visible,
    clientSecret,
    controller,
    externalController,
    layout,
    outlineExtra,
    animatedHeight,
    paySlotAnim,
    scrimOpacity,
    sheetTranslateY,
    modalMounted,
  ]);

  const finish = useCallback(
    (result: BachsPaymentSheetResult) => {
      if (closedRef.current) return;
      closedRef.current = true;
      Keyboard.dismiss();
      controller.dismissKeyboard();
      if (autoCloseTimer.current) {
        clearTimeout(autoCloseTimer.current);
        autoCloseTimer.current = null;
      }
      Animated.parallel([
        Animated.timing(scrimOpacity, {
          toValue: 0,
          duration: 180,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(sheetTranslateY, {
          toValue: Dimensions.get('window').height,
          duration: 220,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(() => {
        setModalMounted(false);
        onDismiss(result);
      });
    },
    [controller, onDismiss, scrimOpacity, sheetTranslateY],
  );

  const dismissCurrent = useCallback(() => {
    const current = controller.state;
    if (current.status === 'succeeded') {
      finish({ completed: true, chargeId: current.chargeId });
    } else {
      finish({ completed: false });
    }
  }, [controller, finish]);

  const isActivePayment = (s: typeof controller.state) =>
    s.status === 'processing' || s.status === 'requires_action' || Boolean(s.verification);

  const isInputMethod = (method?: string) => {
    if (!method) return false;
    const upper = method.toUpperCase();
    return (
      upper === 'CARD' ||
      upper.endsWith('_CARD') ||
      upper === 'MOBILE_MONEY' ||
      upper.startsWith('MOMO_')
    );
  };

  const requestExplicitDismiss = useCallback(() => {
    const current = controller.state;
    if (current.busy) return;
    if (current.status === 'succeeded') {
      finish({ completed: true, chargeId: current.chargeId });
      return;
    }
    if (isActivePayment(current)) {
      Keyboard.dismiss();
      controller.dismissKeyboard();
      Alert.alert(
        'Leave payment?',
        'Your payment is still in progress. Are you sure you want to close checkout?',
        [
          { text: 'Stay', style: 'cancel' },
          { text: 'Leave', style: 'destructive', onPress: dismissCurrent },
        ],
      );
      return;
    }
    dismissCurrent();
  }, [controller, dismissCurrent, finish]);

  const handleScrimTap = useCallback(() => {
    const current = controller.state;
    if (current.busy) return;
    if (current.status === 'succeeded') {
      finish({ completed: true, chargeId: current.chargeId });
      return;
    }
    if (keyboardOpenRef.current) {
      Keyboard.dismiss();
      controller.dismissKeyboard();
      return;
    }
    if (isActivePayment(current) || (current.complete && isInputMethod(current.method))) {
      return;
    }
    dismissCurrent();
  }, [controller, dismissCurrent, finish]);

  const handleFormHeight = useCallback((height: number) => {
    setFormHeight((current) => (Math.abs(height - current) < 0.5 ? current : height));
  }, []);

  const handleSucceeded = useCallback(
    (chargeId: string) => {
      if (autoCloseTimer.current) return;
      autoCloseTimer.current = setTimeout(() => {
        finish({ completed: true, chargeId: chargeId || undefined });
      }, 900);
    },
    [finish],
  );

  const maxSheetHeight = Math.round(Dimensions.get('window').height * 0.88);
  const hasMethod = Boolean(state.method);
  const showPay =
    state.ready &&
    hasMethod &&
    state.status !== 'succeeded' &&
    state.status !== 'processing' &&
    state.verification?.type !== '3ds';
  // Reserve room for the drag handle, header, and optional Pay button so the scroll box stays bounded.
  const chromeHeight = (Platform.OS === 'ios' ? 148 : 140) + (showPay ? 64 : 0);
  const maxFormHeight = Math.max(180, maxSheetHeight - chromeHeight);
  const clampedFormHeight = Math.min(formHeight, maxFormHeight);

  useEffect(() => {
    const delta = Math.abs(clampedFormHeight - prevClampedHeightRef.current);
    prevClampedHeightRef.current = clampedFormHeight;
    // Scale duration gently with height delta so large Crypto -> OPay shrinks glide smoothly
    // instead of snapping abruptly.
    const duration = Math.round(Math.min(380, Math.max(260, 240 + delta * 0.4)));
    Animated.timing(animatedHeight, {
      toValue: clampedFormHeight,
      duration,
      easing: Easing.bezier(0.32, 0.72, 0, 1),
      useNativeDriver: false,
    }).start();
  }, [animatedHeight, clampedFormHeight]);

  useEffect(() => {
    Animated.timing(paySlotAnim, {
      toValue: showPay ? 1 : 0,
      duration: 240,
      easing: Easing.bezier(0.32, 0.72, 0, 1),
      useNativeDriver: false,
    }).start();
  }, [paySlotAnim, showPay]);

  if (!modalMounted || !clientSecret) return null;

  const isDark = isDarkAppearance(appearance);
  const bg = appearance?.variables?.colorBackground ?? (isDark ? '#181818' : '#FFFFFF');
  const fg = appearance?.variables?.colorText ?? (isDark ? '#EDEDED' : '#141414');
  const sub = appearance?.variables?.colorTextSecondary ?? (isDark ? '#9CA3AF' : '#6B7280');
  const primary = appearance?.variables?.colorPrimary ?? fg;
  const onPrimary = contrastForeground(primary);
  const placeholder = isDark ? '#262626' : '#F1F1F4';

  const canDismiss = !state.busy;
  const headlineAmount =
    state.currency && state.amount ? formatBachsPrice(state.currency, state.amount) : '';

  const paySlotHeight = paySlotAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 62],
  });

  return (
    <Modal
      visible={modalMounted}
      transparent
      animationType="none"
      presentationStyle="overFullScreen"
      onRequestClose={requestExplicitDismiss}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Animated.View style={[styles.scrim, { opacity: scrimOpacity }]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={handleScrimTap}
            accessibilityLabel="Close payment sheet"
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: bg,
              maxHeight: maxSheetHeight,
              transform: [{ translateY: sheetTranslateY }],
            },
          ]}
        >
          <Pressable
            onPress={() => {
              Keyboard.dismiss();
              controller.dismissKeyboard();
            }}
            accessible={false}
          >
            <View style={[styles.handle, { backgroundColor: sub, opacity: 0.35 }]} />

            <View style={styles.headerRow}>
              <View style={styles.headerText}>
                {merchantName ? (
                  <Text style={[styles.merchantName, { color: sub }]} numberOfLines={1}>
                    {merchantName}
                  </Text>
                ) : null}
                <View style={styles.headlineSlot}>
                  {headlineAmount ? (
                    <Text style={[styles.headlineAmount, { color: fg }]} numberOfLines={1}>
                      {headlineAmount}
                    </Text>
                  ) : (
                    <View style={[styles.headlineSkeleton, { backgroundColor: placeholder }]} />
                  )}
                </View>
              </View>

              <Pressable
                disabled={!canDismiss}
                onPress={requestExplicitDismiss}
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={({ pressed }) => [
                  styles.closeButton,
                  { opacity: !canDismiss ? 0.3 : pressed ? 0.6 : 1 },
                ]}
              >
                <Text style={[styles.closeGlyph, { color: sub }]}>✕</Text>
              </Pressable>
            </View>
          </Pressable>

          <Animated.View style={{ height: animatedHeight }}>
            <ScrollView
              bounces={false}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <BachsPaymentElement
                clientSecret={clientSecret}
                controller={controller}
                environment={environment}
                appearance={appearance}
                layout={layout}
                currency={currency}
                email={email}
                name={name}
                returnUrlPrefix={returnUrlPrefix}
                redirectSheetStyle={redirectSheetStyle}
                showDebugOutline={showDebugOutline}
                animateHeight={false}
                onHeightChanged={handleFormHeight}
                onSucceeded={handleSucceeded}
              />
            </ScrollView>
          </Animated.View>

          <Animated.View
            pointerEvents={showPay ? 'auto' : 'none'}
            style={{ height: paySlotHeight, opacity: paySlotAnim, overflow: 'hidden' }}
          >
            <Pressable
              disabled={!showPay || state.busy}
              onPress={() => {
                Keyboard.dismiss();
                controller.dismissKeyboard();
                void controller.confirm({ email });
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.payButton,
                {
                  backgroundColor: primary,
                  opacity: state.busy ? 0.7 : pressed ? 0.88 : 1,
                },
              ]}
            >
              {state.busy ? (
                <ActivityIndicator size="small" color={onPrimary} />
              ) : (
                <Text style={[styles.payButtonText, { color: onPrimary }]}>
                  {paymentButtonLabel(state, headlineAmount)}
                </Text>
              )}
            </Pressable>
          </Animated.View>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  sheet: {
    width: '100%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 12,
    paddingHorizontal: 18,
    paddingBottom: Platform.OS === 'ios' ? 30 : 22,
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 999,
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  headerText: {
    flex: 1,
    paddingRight: 12,
  },
  merchantName: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 2,
  },
  headlineSlot: {
    height: 28,
    justifyContent: 'center',
  },
  headlineAmount: {
    fontSize: 21,
    fontWeight: '800',
  },
  headlineSkeleton: {
    width: 128,
    height: 20,
    borderRadius: 6,
  },
  closeButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeGlyph: {
    fontSize: 18,
    fontWeight: '500',
  },
  payButton: {
    marginTop: 12,
    height: 50,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  payButtonText: {
    fontSize: 15.5,
    fontWeight: '700',
  },
});
