/** Message court avec action, à la place d'une fenêtre d'alerte. */
import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text } from 'react-native';
import { colors, radius, spacing } from '@theme';
import { PressableScale } from './PressableScale';

export interface ToastData {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface Props {
  toast: ToastData | null;
  onHide: () => void;
  bottom: number;
}

export const Toast: React.FC<Props> = ({ toast, onHide, bottom }) => {
  const opacity = useRef(new Animated.Value(0)).current;
  const hideRef = useRef(onHide);
  hideRef.current = onHide;

  useEffect(() => {
    if (!toast) return;
    opacity.setValue(0);
    Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    const timer = setTimeout(() => hideRef.current(), 4000);
    return () => clearTimeout(timer);
  }, [toast, opacity]);

  if (!toast) return null;

  return (
    <Animated.View style={[styles.toast, { bottom, opacity }]} accessibilityLiveRegion="polite">
      <Text style={styles.message}>{toast.message}</Text>
      {toast.actionLabel ? (
        <PressableScale
          style={styles.action}
          onPress={() => {
            toast.onAction?.();
            onHide();
          }}
        >
          <Text style={styles.actionText}>{toast.actionLabel}</Text>
        </PressableScale>
      ) : null}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    minHeight: 56,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    borderRadius: radius.md,
    backgroundColor: colors.text.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  message: { flex: 1, color: colors.white, fontSize: 15 },
  action: { minHeight: 44, paddingHorizontal: spacing.md, justifyContent: 'center' },
  actionText: { color: colors.accent, fontSize: 15, fontWeight: '700' },
});
