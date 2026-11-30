/**
 * Bouton de base : se réduit dès que le doigt se pose (opacité si « réduire les animations »).
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Pressable,
  PressableProps,
  StyleProp,
  ViewStyle,
} from 'react-native';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
  scaleTo?: number;
};

export const PressableScale: React.FC<Props> = ({
  style,
  children,
  scaleTo = 0.97,
  onPressIn,
  onPressOut,
  disabled,
  ...rest
}) => {
  const press = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => sub.remove();
  }, []);

  const animate = (toValue: number) =>
    Animated.spring(press, {
      toValue,
      speed: 40,
      bounciness: 0,
      useNativeDriver: true,
    }).start();

  const feedback = reduceMotion
    ? { opacity: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.7] }) }
    : { transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, scaleTo] }) }] };

  return (
    <AnimatedPressable
      accessibilityRole="button"
      {...rest}
      disabled={disabled}
      onPressIn={(e) => {
        animate(1);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        animate(0);
        onPressOut?.(e);
      }}
      style={[style, disabled ? null : feedback]}
    >
      {children}
    </AnimatedPressable>
  );
};
