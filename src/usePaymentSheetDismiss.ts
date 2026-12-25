import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, Keyboard, Platform } from 'react-native';
import type { BachsLayout } from './appearance';
import type {
  BachsCheckoutController,
  BachsCheckoutState,
  BachsPaymentSheetResult,
} from './controller';
import { skeletonHeightFor } from './LoadingSkeleton';

function isActivePayment(s: BachsCheckoutState): boolean {
  return s.status === 'processing' || s.status === 'requires_action' || Boolean(s.verification);
}

function isInputMethod(method?: string): boolean {
  if (!method) return false;
  const upper = method.toUpperCase();
  return (
    upper === 'CARD' ||
    upper.endsWith('_CARD') ||
    upper === 'MOBILE_MONEY' ||
    upper.startsWith('MOMO_')
  );
}

function runSheetCloseAnimation(
  scrimOpacity: Animated.Value,
  sheetTranslateY: Animated.Value,
  onDone: () => void,
) {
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
  ]).start(onDone);
}

export function usePaymentSheetDismiss({
  visible,
  clientSecret,
  controller,
  externalController,
  layout,
  outlineExtra,
  onDismiss,
}: {
  visible: boolean;
  clientSecret: string | null;
  controller: BachsCheckoutController;
  externalController?: BachsCheckoutController;
  layout: BachsLayout;
  outlineExtra: number;
  onDismiss: (result: BachsPaymentSheetResult) => void;
}) {
  const initialHeight = skeletonHeightFor(layout) + outlineExtra;
  const [modalMounted, setModalMounted] = useState(visible);
  const [formHeight, setFormHeight] = useState(initialHeight);
  const prevClampedHeightRef = useRef(initialHeight);
  const animatedHeight = useRef(new Animated.Value(initialHeight)).current;
  const scrimOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(Dimensions.get('window').height)).current;
  const paySlotAnim = useRef(new Animated.Value(0)).current;
  const nudgeY = useRef(new Animated.Value(0)).current;
  const pillAnim = useRef(new Animated.Value(0)).current;
  const [showBackdropPill, setShowBackdropPill] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const pillTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closedRef = useRef(false);
  const [keyboardTop, setKeyboardTop] = useState<number | null>(null);
  const autoCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const onShow = Keyboard.addListener(showEvent, (event) => {
      setKeyboardTop(event.endCoordinates.screenY);
    });
    const onHide = Keyboard.addListener(hideEvent, () => {
      setKeyboardTop(null);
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
      runSheetCloseAnimation(scrimOpacity, sheetTranslateY, () => {
        setModalMounted(false);
      });
    }
    return () => {
      if (autoCloseTimer.current) {
        clearTimeout(autoCloseTimer.current);
        autoCloseTimer.current = null;
      }
      if (pillTimerRef.current) {
        clearTimeout(pillTimerRef.current);
        pillTimerRef.current = null;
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
      setShowBackdropPill(false);
      setShowLeaveConfirm(false);
      if (pillTimerRef.current) {
        clearTimeout(pillTimerRef.current);
        pillTimerRef.current = null;
      }
      Keyboard.dismiss();
      controller.dismissKeyboard();
      if (autoCloseTimer.current) {
        clearTimeout(autoCloseTimer.current);
        autoCloseTimer.current = null;
      }
      runSheetCloseAnimation(scrimOpacity, sheetTranslateY, () => {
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

  const triggerFrostedPill = useCallback(() => {
    setShowBackdropPill(true);
    Animated.timing(pillAnim, {
      toValue: 1,
      duration: 170,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();

    if (pillTimerRef.current) clearTimeout(pillTimerRef.current);
    pillTimerRef.current = setTimeout(() => {
      Animated.timing(pillAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }).start(() => setShowBackdropPill(false));
    }, 3600);

    nudgeY.setValue(0);
    Animated.sequence([
      Animated.timing(nudgeY, {
        toValue: 8,
        duration: 90,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.spring(nudgeY, {
        toValue: 0,
        friction: 5,
        tension: 180,
        useNativeDriver: true,
      }),
    ]).start();
  }, [nudgeY, pillAnim]);

  const requestExplicitDismiss = useCallback(() => {
    const current = controller.state;
    if (current.busy) return;
    setShowBackdropPill(false);
    if (pillTimerRef.current) {
      clearTimeout(pillTimerRef.current);
      pillTimerRef.current = null;
    }
    if (current.status === 'succeeded') {
      finish({ completed: true, chargeId: current.chargeId });
      return;
    }
    if (isActivePayment(current)) {
      Keyboard.dismiss();
      controller.dismissKeyboard();
      setShowLeaveConfirm(true);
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
    if (keyboardTop !== null) {
      Keyboard.dismiss();
      controller.dismissKeyboard();
      return;
    }
    if (
      isActivePayment(current) ||
      current.dirty ||
      (current.complete && isInputMethod(current.method))
    ) {
      triggerFrostedPill();
      return;
    }
    dismissCurrent();
  }, [controller, dismissCurrent, finish, keyboardTop, triggerFrostedPill]);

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

  return {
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
  };
}
