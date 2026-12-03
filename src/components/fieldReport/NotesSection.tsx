/**
 * Onglet Notes : pour chaque culture, ce qu'il faut surveiller puis les conseils.
 */
import React, { useState } from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { colors, radius, spacing } from '@theme';
import type { IdealCropItem } from '@hooks/useDiagnosticReport';
import type { MatchingResult } from '@services/agronomy/matchingEngine';
import { PLANTS_REQUIREMENTS } from '@constants/plants';
import { Icon } from '@components/common/Icon';
import { PressableScale } from '@components/common/PressableScale';
import { getVerdict } from '@utils/verdict';

interface NotesSectionProps {
  idealCrops: IdealCropItem[];
  matchingByCrop: Record<string, MatchingResult>;
  selectedCrops: string[];
  style?: ViewStyle;
}

const Line: React.FC<{ text: string; kind: 'alert' | 'tip' }> = ({ text, kind }) => (
  <View style={styles.line}>
    <Icon
      name={kind === 'alert' ? 'alert' : 'check'}
      size={18}
      color={kind === 'alert' ? colors.warning : colors.success}
      strokeWidth={kind === 'alert' ? 2 : 3}
    />
    <Text style={styles.lineText}>{text}</Text>
  </View>
);

export const NotesSection: React.FC<NotesSectionProps> = ({
  idealCrops,
  matchingByCrop,
  selectedCrops,
  style,
}) => {
  // Cultures choisies qui ont une fiche, sinon les mieux adaptées
  const mine = selectedCrops.filter((k) => matchingByCrop[k]);
  const items = mine.length
    ? mine.map((key) => ({ key, result: matchingByCrop[key] }))
    : idealCrops.map(({ key, result }) => ({ key, result }));
  const missing = selectedCrops.filter((k) => !matchingByCrop[k]);
  const [open, setOpen] = useState<string | null>(items[0]?.key ?? null);

  if (!items.length) {
    return <Text style={styles.empty}>Aucune note pour ce terrain.</Text>;
  }

  return (
    <View style={[styles.container, style]}>
      {!mine.length && selectedCrops.length > 0 && (
        <Text style={styles.info}>
          Pas encore de fiche détaillée pour vos cultures : voici les notes des cultures les mieux adaptées.
        </Text>
      )}

      {items.map(({ key, result }) => {
        const name = PLANTS_REQUIREMENTS[key]?.name ?? key;
        const verdict = getVerdict(result.score);
        const isOpen = open === key;
        const nothing = !result.alerts.length && !result.recommendations.length;
        return (
          <View key={key} style={styles.card}>
            <PressableScale
              style={styles.head}
              scaleTo={0.98}
              onPress={() => setOpen(isOpen ? null : key)}
              accessibilityState={{ expanded: isOpen }}
            >
              <View style={styles.flex}>
                <Text style={styles.name}>{name}</Text>
                <Text style={styles.meta}>
                  {verdict.label}
                  {result.alerts.length
                    ? ` · ${result.alerts.length} point${result.alerts.length > 1 ? 's' : ''} à surveiller`
                    : ''}
                </Text>
              </View>
              <Icon name={isOpen ? 'close' : 'down'} size={18} color={colors.text.secondary} />
            </PressableScale>

            {isOpen && (
              <View style={styles.body}>
                {nothing && <Text style={styles.meta}>Rien de particulier à signaler pour ce terrain.</Text>}
                {result.alerts.length > 0 && (
                  <View style={styles.block}>
                    <Text style={styles.blockTitle}>À surveiller</Text>
                    {result.alerts.map((a) => <Line key={a} text={a} kind="alert" />)}
                  </View>
                )}
                {result.recommendations.length > 0 && (
                  <View style={styles.block}>
                    <Text style={styles.blockTitle}>Conseils</Text>
                    {result.recommendations.map((r) => <Line key={r} text={r} kind="tip" />)}
                  </View>
                )}
              </View>
            )}
          </View>
        );
      })}

      {mine.length > 0 && missing.length > 0 && (
        <Text style={styles.info}>
          {missing.length} de vos cultures n’ont pas encore de fiche détaillée : pas de notes pour elles.
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  flex: { flex: 1 },
  empty: { fontSize: 16, color: colors.text.secondary, textAlign: 'center', paddingVertical: spacing.xl },
  info: {
    padding: spacing.md,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.tint,
    color: colors.primary,
    fontSize: 14,
    lineHeight: 20,
  },
  card: { borderRadius: radius.lg, backgroundColor: colors.white, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, minHeight: 64 },
  name: { fontSize: 17, fontWeight: '700', color: colors.text.primary },
  meta: { fontSize: 14, lineHeight: 20, color: colors.text.secondary },
  body: { gap: spacing.md, padding: spacing.md, borderTopWidth: 1, borderTopColor: colors.gray[200] },
  block: { gap: spacing.sm },
  blockTitle: { fontSize: 15, fontWeight: '700', color: colors.text.primary },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  lineText: { flex: 1, fontSize: 15, lineHeight: 22, color: colors.text.primary },
});
