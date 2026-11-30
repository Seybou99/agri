/**
 * Ouverture de l'application : reprend exactement l'écran de démarrage natif,
 * la pousse grandit légèrement puis l'écran s'efface. Une seule fois par lancement.
 * Avec « Réduire les animations », seul le fondu est conservé.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet } from 'react-native';
import { colors } from '@theme';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

export const LaunchAnimation: React.FC = () => {
  const [done, setDone] = useState(false);
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const started = useRef(false);

  const start = useCallback(async () => {
    if (started.current) return;
    started.current = true;
    const reduceMotion = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
    const to = (value: Animated.Value, toValue: number, duration: number) =>
      Animated.timing(value, { toValue, duration, easing: EASE_OUT, useNativeDriver: true });

    Animated.sequence([
      reduceMotion ? Animated.delay(200) : to(scale, 1.08, 250),
      Animated.parallel([to(opacity, 0, 250), to(scale, reduceMotion ? 1 : 1.16, 250)]),
    ]).start(() => setDone(true));
  }, [opacity, scale]);

  // Secours si l'image ne signale pas son chargement
  useEffect(() => {
    const timer = setTimeout(start, 600);
    return () => clearTimeout(timer);
  }, [start]);

  if (done) return null;

  return (
    <Animated.View
      style={[styles.overlay, { opacity }]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.Image
        source={require('../../../assets/splash-screen.png')}
        style={[styles.image, { transform: [{ scale }] }]}
        resizeMode="contain"
        fadeDuration={0}
        onLoadEnd={start}
      />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.primary },
  image: { width: '100%', height: '100%' },
});
