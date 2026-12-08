import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, Keyframe } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useTheme } from '@/hooks/use-theme';

const DURATION = 600;
const FALLBACK_HIDE_MS = DURATION + 400;
const INITIAL_FALLBACK_HIDE_MS = 3000;

const splashKeyframe = new Keyframe({
  0: {
    transform: [{ scale: 1 }],
    opacity: 1,
  },
  20: {
    opacity: 1,
  },
  70: {
    opacity: 0,
    easing: Easing.elastic(0.7),
  },
  100: {
    opacity: 0,
    transform: [{ scale: 1 }],
    easing: Easing.elastic(0.7),
  },
});

/** Continues the native splash (same Tinir tile, same background) and fades it out once the app has drawn. */
export function AnimatedSplashOverlay() {
  const theme = useTheme();
  const [animate, setAnimate] = useState(false);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => setVisible(false), animate ? FALLBACK_HIDE_MS : INITIAL_FALLBACK_HIDE_MS);
    return () => clearTimeout(timer);
  }, [animate, visible]);

  if (!visible) return null;

  const image = <Image style={styles.splashImage} source={require('@/assets/images/splash-icon.png')} />;
  const overlay = [styles.splashOverlay, { backgroundColor: theme.background }];

  return animate ? (
    <Animated.View
      pointerEvents="none"
      entering={splashKeyframe.duration(DURATION).withCallback(() => {
        'worklet';
        scheduleOnRN(setVisible, false);
      })}
      style={overlay}>
      {image}
    </Animated.View>
  ) : (
    <View
      pointerEvents="none"
      onLayout={() => {
        SplashScreen.hideAsync().finally(() => {
          setAnimate(true);
        });
      }}
      style={overlay}>
      {image}
    </View>
  );
}

const styles = StyleSheet.create({
  // Matches imageWidth in the expo-splash-screen config (app.json).
  splashImage: {
    width: 100,
    height: 100,
  },
  splashOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
});
