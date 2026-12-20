import { useCallback, useEffect, useRef } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, View, type ViewStyle } from 'react-native';
import { contrastForeground } from './appearance';

const SHEEN_WIDTH = 124;
const MAX_STALL_NUDGES = 4;

/**
 * Safari/Chrome-style URL progress bar:
 * - Starts immediately at 18% and tracks real WebView load progress.
 * - While waiting on slow bank/3DS responses, runs a calm choreographed loop:
 *   a smooth native linear-gradient sheen glides from the left edge to the
 *   current tip of the bar, and right as it reaches the tip it gently pushes
 *   the bar forward a step (a few calm nudges total, never frantic).
 * - Finishes cleanly to 100% and fades out down to a hairline divider.
 */
export function GlossyProgressBar({
  loading,
  progress,
  accentColor,
  trackColor,
}: {
  loading: boolean;
  progress: number;
  accentColor: string;
  trackColor: string;
}) {
  const trackWidthRef = useRef(0);
  const displayProgressRef = useRef(0);
  const nudgesRef = useRef(0);
  const progressAnim = useRef(new Animated.Value(0)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const sheenX = useRef(new Animated.Value(-SHEEN_WIDTH)).current;

  const animateProgressTo = useCallback(
    (target: number, duration: number) => {
      displayProgressRef.current = target;
      Animated.timing(progressAnim, {
        toValue: target,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
    },
    [progressAnim],
  );

  // Choreographed lifecycle: sheen glides to current tip → nudges bar forward.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let activeSheen: Animated.CompositeAnimation | null = null;

    const clearScheduled = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (activeSheen) {
        activeSheen.stop();
        activeSheen = null;
      }
    };

    const runSweepCycle = () => {
      if (cancelled) return;
      const trackW = trackWidthRef.current || Dimensions.get('window').width;
      const filledPx = Math.max(56, trackW * Math.max(0.18, displayProgressRef.current));
      // Keep visual speed consistent whether the bar is short or long.
      const sweepMs = Math.round(Math.min(980, Math.max(680, 560 + filledPx * 1.05)));
      const tipArrivalX = Math.max(-24, filledPx - SHEEN_WIDTH * 0.42);
      const exitX = filledPx + 18;

      sheenX.setValue(-SHEEN_WIDTH);
      activeSheen = Animated.timing(sheenX, {
        toValue: tipArrivalX,
        duration: sweepMs,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      });

      activeSheen.start(({ finished }) => {
        if (cancelled || !finished) return;

        // Right as the glossy peak reaches the current loading tip, nudge the
        // bar smoothly forward (a few calm times max).
        const cur = displayProgressRef.current;
        const canNudge = nudgesRef.current < MAX_STALL_NUDGES && cur < 0.88;
        if (canNudge) {
          nudgesRef.current += 1;
          const next = Math.min(0.88, cur + (0.9 - cur) * 0.26);
          animateProgressTo(next, 440);
        }

        // Let the tail of the sheen glide smoothly past the tip.
        activeSheen = Animated.timing(sheenX, {
          toValue: exitX,
          duration: 210,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        });

        activeSheen.start(({ finished: exitDone }) => {
          if (cancelled || !exitDone) return;
          const pauseMs = nudgesRef.current < MAX_STALL_NUDGES ? 760 : 1400;
          timer = setTimeout(runSweepCycle, pauseMs);
        });
      });
    };

    if (loading) {
      nudgesRef.current = 0;
      const startAt = Math.max(displayProgressRef.current, 0.18);
      opacityAnim.setValue(1);
      sheenX.setValue(-SHEEN_WIDTH);
      animateProgressTo(startAt, 220);

      // Give fast loads a brief beat before starting the first glossy sweep.
      timer = setTimeout(runSweepCycle, 340);
    } else {
      clearScheduled();
      if (displayProgressRef.current > 0) {
        displayProgressRef.current = 1;
        Animated.sequence([
          Animated.timing(progressAnim, {
            toValue: 1,
            duration: 190,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false,
          }),
          Animated.timing(opacityAnim, {
            toValue: 0,
            duration: 240,
            easing: Easing.out(Easing.quad),
            useNativeDriver: false,
          }),
        ]).start(({ finished }) => {
          if (finished && !cancelled) {
            displayProgressRef.current = 0;
            progressAnim.setValue(0);
            sheenX.setValue(-SHEEN_WIDTH);
          }
        });
      }
    }

    return () => {
      cancelled = true;
      clearScheduled();
    };
  }, [loading, animateProgressTo, opacityAnim, progressAnim, sheenX]);

  // Advance immediately whenever real WebView load progress moves ahead.
  useEffect(() => {
    if (!loading) return;
    const clamped = Math.min(0.95, Math.max(0.18, progress));
    if (clamped > displayProgressRef.current + 0.015) {
      animateProgressTo(clamped, 260);
    }
  }, [loading, progress, animateProgressTo]);

  const fillWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });
  const lightAccent = contrastForeground(accentColor) === '#141414';
  const sheenGradient = lightAccent
    ? 'linear-gradient(90deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.10) 26%, rgba(0,0,0,0.28) 50%, rgba(0,0,0,0.10) 74%, rgba(0,0,0,0) 100%)'
    : 'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.24) 26%, rgba(255,255,255,0.72) 50%, rgba(255,255,255,0.24) 74%, rgba(255,255,255,0) 100%)';
  const sheenStyle = {
    experimental_backgroundImage: sheenGradient,
  } as ViewStyle;

  return (
    <View
      style={styles.progressTrack}
      onLayout={(e) => {
        trackWidthRef.current = e.nativeEvent.layout.width;
      }}
    >
      <View style={[styles.progressHairline, { backgroundColor: trackColor }]} />
      <Animated.View
        style={[
          styles.progressFill,
          { width: fillWidth, opacity: opacityAnim, backgroundColor: accentColor },
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.progressSheenWrap,
            sheenStyle,
            { transform: [{ translateX: sheenX }] },
          ]}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  progressTrack: {
    height: 3,
    width: '100%',
    overflow: 'hidden',
    position: 'relative',
  },
  progressHairline: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
  },
  progressFill: {
    height: '100%',
    overflow: 'hidden',
    borderTopRightRadius: 1.5,
    borderBottomRightRadius: 1.5,
    position: 'relative',
  },
  progressSheenWrap: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: SHEEN_WIDTH,
  },
});
