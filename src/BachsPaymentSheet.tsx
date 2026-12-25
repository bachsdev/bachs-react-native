import { useCallback, useEffect, useState } from 'react';
import {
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
import { BachsConfirmOverlay } from './ConfirmOverlay';
import type { BachsCheckoutController, BachsPaymentSheetResult } from './controller';
import { BachsEnvironment } from './environment';
import { formatBachsPrice, paymentButtonLabel } from './format';
import { useBachsCheckoutController, useBachsCheckoutState } from './hooks';
import {
  FrostedClosePill,
  PaymentSheetHeader,
  PaymentSheetPayButton,
} from './PaymentSheetChrome';
import { usePaymentSheetDismiss } from './usePaymentSheetDismiss';

export { BachsConfirmOverlay } from './ConfirmOverlay';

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

  const {
    modalMounted,
    keyboardTop,
    formHeight,
    prevClampedHeightRef,
    animatedHeight,
    scrimOpacity,
    sheetTranslateY,
    paySlotAnim,
    nudgeY,
    pillAnim,
    showBackdropPill,
    showLeaveConfirm,
    setShowLeaveConfirm,
    dismissCurrent,
    requestExplicitDismiss,
    handleScrimTap,
    handleFormHeight,
    handleSucceeded,
  } = usePaymentSheetDismiss({
    visible,
    clientSecret,
    controller,
    externalController,
    layout,
    outlineExtra,
    onDismiss,
  });

  const dismissAllKeyboards = useCallback(() => {
    Keyboard.dismiss();
    controller.dismissKeyboard();
  }, [controller]);

  // Newer Android draws the app behind the keyboard, so the sheet has to move up by itself.
  // Older Android shrinks the window instead, and the overlap is then zero.
  const [windowHeight, setWindowHeight] = useState(0);
  const keyboardOverlap =
    Platform.OS === 'android' && keyboardTop !== null ? Math.max(0, windowHeight - keyboardTop) : 0;

  const maxSheetHeight = Math.round(Dimensions.get('window').height * 0.88);
  const showPay =
    state.ready &&
    Boolean(state.method) &&
    state.status !== 'succeeded' &&
    state.status !== 'processing' &&
    state.verification?.type !== '3ds';
  // Reserve room for the drag handle, header, and optional Pay button so the scroll box stays bounded.
  const chromeHeight = (Platform.OS === 'ios' ? 148 : 140) + (showPay ? 64 : 0);
  const clampedFormHeight = Math.min(formHeight, Math.max(180, maxSheetHeight - chromeHeight));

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
  }, [animatedHeight, clampedFormHeight, prevClampedHeightRef]);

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
  const headlineAmount =
    state.currency && state.amount ? formatBachsPrice(state.currency, state.amount) : '';

  return (
    <Modal
      visible={modalMounted}
      transparent
      animationType="none"
      presentationStyle="overFullScreen"
      onRequestClose={() =>
        showLeaveConfirm ? setShowLeaveConfirm(false) : requestExplicitDismiss()
      }
    >
      <KeyboardAvoidingView
        style={[styles.backdrop, { paddingBottom: keyboardOverlap }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        onLayout={(event) => setWindowHeight(event.nativeEvent.layout.height)}
      >
        <Animated.View style={[styles.scrim, { opacity: scrimOpacity }]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={handleScrimTap}
            accessibilityLabel="Close payment sheet"
          />
        </Animated.View>

        <Animated.View
          style={{
            width: '100%',
            alignItems: 'center',
            transform: [{ translateY: Animated.add(sheetTranslateY, nudgeY) }],
          }}
        >
          {showBackdropPill ? (
            <FrostedClosePill pillAnim={pillAnim} onPress={requestExplicitDismiss} />
          ) : null}

          <View style={[styles.sheet, { backgroundColor: bg, maxHeight: maxSheetHeight }]}>
            <PaymentSheetHeader
              merchantName={merchantName}
              headlineAmount={headlineAmount}
              textColor={fg}
              mutedColor={sub}
              placeholderColor={placeholder}
              canDismiss={!state.busy}
              onDismissKeyboard={dismissAllKeyboards}
              onClose={requestExplicitDismiss}
            />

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

            <PaymentSheetPayButton
              visible={showPay}
              busy={state.busy}
              label={paymentButtonLabel(state, headlineAmount)}
              primaryColor={primary}
              onPrimaryColor={onPrimary}
              paySlotAnim={paySlotAnim}
              onPress={() => {
                dismissAllKeyboards();
                void controller.confirm({ email });
              }}
            />
          </View>
        </Animated.View>

        {showLeaveConfirm ? (
          <BachsConfirmOverlay
            title="Leave this payment?"
            message="Your payment is still in progress. Leaving now may cancel it."
            stayLabel="Keep paying"
            leaveLabel="Leave"
            isDark={isDark}
            surfaceColor={bg}
            textColor={fg}
            mutedColor={sub}
            primaryColor={primary}
            onPrimaryColor={onPrimary}
            onStay={() => setShowLeaveConfirm(false)}
            onLeave={() => {
              setShowLeaveConfirm(false);
              dismissCurrent();
            }}
          />
        ) : null}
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
});
