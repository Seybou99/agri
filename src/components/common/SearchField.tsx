import React from 'react';
import { StyleProp, StyleSheet, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { colors, radius, spacing } from '@theme';
import { Icon } from './Icon';
import { PressableScale } from './PressableScale';

type Props = Omit<TextInputProps, 'style' | 'value' | 'onChangeText'> & {
  value: string;
  onChangeText: (text: string) => void;
  style?: StyleProp<ViewStyle>;
};

export const SearchField: React.FC<Props> = ({ value, onChangeText, style, ...rest }) => (
  <View style={[styles.wrap, style]}>
    <Icon name="search" size={20} color={colors.text.secondary} />
    <TextInput
      style={styles.input}
      value={value}
      onChangeText={onChangeText}
      placeholderTextColor={colors.gray[600]}
      returnKeyType="search"
      autoCorrect={false}
      accessibilityLabel={rest.placeholder}
      {...rest}
    />
    {value.length > 0 && (
      <PressableScale
        onPress={() => onChangeText('')}
        style={styles.clear}
        accessibilityLabel="Effacer la recherche"
      >
        <Icon name="close" size={18} color={colors.text.secondary} />
      </PressableScale>
    )}
  </View>
);

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 52,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    borderRadius: radius.md,
    backgroundColor: colors.field,
  },
  input: { flex: 1, fontSize: 16, color: colors.text.primary, paddingVertical: spacing.sm },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
