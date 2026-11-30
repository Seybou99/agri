import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { colors, radius, spacing } from '@theme';
import { PressableScale } from './PressableScale';

interface Props<T extends string> {
  options: readonly { key: T; label: string }[];
  value: T | null;
  onChange: (key: T) => void;
  style?: StyleProp<ViewStyle>;
}

export function Segmented<T extends string>({ options, value, onChange, style }: Props<T>) {
  return (
    <View style={[styles.wrap, style]}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <PressableScale
            key={o.key}
            style={[styles.item, on && styles.itemOn]}
            onPress={() => onChange(o.key)}
            accessibilityState={{ selected: on }}
          >
            <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit>
              {o.label}
            </Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    gap: spacing.xs,
    padding: spacing.xs,
    borderRadius: radius.md,
    backgroundColor: colors.gray[200],
  },
  item: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemOn: {
    backgroundColor: colors.white,
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 2,
  },
  label: { fontSize: 15, fontWeight: '600', color: colors.text.primary },
});
