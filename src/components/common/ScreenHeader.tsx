import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, spacing } from '@theme';
import { Icon, IconName } from './Icon';
import { PressableScale } from './PressableScale';

interface Props {
  onBack: () => void;
  title?: string;
  icon?: IconName;
  right?: React.ReactNode;
}

export const ScreenHeader: React.FC<Props> = ({ onBack, title, icon = 'back', right }) => (
  <View style={styles.row}>
    <PressableScale
      style={styles.btn}
      onPress={onBack}
      accessibilityLabel={icon === 'close' ? 'Fermer' : 'Retour'}
    >
      <Icon name={icon} strokeWidth={2.5} />
    </PressableScale>
    <Text style={styles.title} numberOfLines={1}>
      {title}
    </Text>
    <View style={styles.right}>{right}</View>
  </View>
);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  btn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, fontSize: 18, fontWeight: '700', color: colors.text.primary },
  right: { minWidth: 48, alignItems: 'flex-end' },
});
