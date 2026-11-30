import React from 'react';
import { Text, StyleSheet, ActivityIndicator, ViewStyle, TextStyle } from 'react-native';
import { colors, radius, spacing } from '@theme';
import { PressableScale } from './PressableScale';

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline';
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  style?: ViewStyle;
}

export const Button: React.FC<ButtonProps> = ({
  title,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  fullWidth = false,
  style,
}) => {
  const container: ViewStyle[] = [styles.button];
  const text: TextStyle[] = [styles.text];

  if (variant === 'primary') {
    container.push(styles.buttonPrimary);
    text.push(styles.textLight);
  } else if (variant === 'secondary') {
    container.push(styles.buttonSecondary);
    text.push(styles.textLight);
  } else {
    container.push(styles.buttonOutline);
    text.push(styles.textOutline);
  }
  if (disabled) container.push(styles.buttonDisabled);
  if (fullWidth) container.push(styles.fullWidth);
  if (style) container.push(style);

  return (
    <PressableScale style={container} onPress={onPress} disabled={disabled || loading}>
      {loading ? (
        <ActivityIndicator color={variant === 'outline' ? colors.primary : colors.white} />
      ) : (
        <Text style={text}>{title}</Text>
      )}
    </PressableScale>
  );
};

const styles = StyleSheet.create({
  button: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 56,
  },
  buttonPrimary: { backgroundColor: colors.primary },
  buttonSecondary: { backgroundColor: colors.secondary },
  buttonOutline: { backgroundColor: colors.white, borderWidth: 2, borderColor: colors.primary },
  buttonDisabled: { opacity: 0.45 },
  fullWidth: { width: '100%' },
  text: { fontSize: 17, lineHeight: 24, fontWeight: '700', textAlign: 'center' },
  textLight: { color: colors.white },
  textOutline: { color: colors.primary },
});
