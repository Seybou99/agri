/**
 * Bloc « Que faire ? » sous un diagnostic photo.
 * Volontairement sans nom de produit ni dose : un pesticide doit être homologué au Mali (CSP)
 * et conseillé par un agent agricole.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing } from '@theme';
import { Icon } from '@components/common/Icon';
import type { PlantDiseaseTreatment } from '@models/PlantDisease';

/** Gestes sûrs, valables pour la plupart des maladies des feuilles et des fruits */
const GENERAL_STEPS = [
  'Retirez et brûlez (ou enterrez loin du champ) les feuilles et fruits malades.',
  'Arrosez au pied des plantes, de préférence le matin, sans mouiller les feuilles.',
  'Nettoyez vos outils après avoir touché une plante malade.',
  'Ne replantez pas la même culture au même endroit la saison suivante.',
];

const Steps: React.FC<{ title: string; items: string[] }> = ({ title, items }) => (
  <View style={styles.block}>
    <Text style={styles.blockTitle}>{title}</Text>
    {items.map((item) => (
      <View key={item} style={styles.row}>
        <Icon name="check" size={16} color={colors.success} strokeWidth={3} />
        <Text style={styles.text}>{item}</Text>
      </View>
    ))}
  </View>
);

export const DiseaseAdvice: React.FC<{ treatment?: PlantDiseaseTreatment }> = ({ treatment }) => {
  const prevention = treatment?.prevention.length ? treatment.prevention : GENERAL_STEPS;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Que faire ?</Text>
      <Steps title="Tout de suite" items={prevention} />
      {treatment?.biological.length ? <Steps title="Solutions naturelles" items={treatment.biological} /> : null}
      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>
          {treatment?.chemicalExists ? 'Un traitement en produit existe' : 'Besoin d’un produit ?'}
        </Text>
        <Text style={styles.noticeText}>
          Montrez ce résultat et la plante à votre conseiller agricole ou à un vendeur d’intrants agréé.
          N’utilisez qu’un produit homologué au Mali (liste du Comité Sahélien des Pesticides), à la dose
          indiquée sur l’étiquette, avec gants et masque.
        </Text>
      </View>
      {treatment ? null : (
        <Text style={styles.source}>
          Conseils généraux : ce service n’a pas fourni de traitement propre à cette maladie.
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.xl, backgroundColor: colors.white },
  title: { fontSize: 20, fontWeight: '700', color: colors.text.primary },
  block: { gap: spacing.sm },
  blockTitle: { fontSize: 16, fontWeight: '700', color: colors.text.primary },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  text: { flex: 1, fontSize: 15, lineHeight: 22, color: colors.text.primary },
  notice: { gap: 4, padding: spacing.md, borderRadius: radius.md, backgroundColor: '#FFF1D6' },
  noticeTitle: { fontSize: 15, fontWeight: '700', color: '#6B4408' },
  noticeText: { fontSize: 14, lineHeight: 20, color: '#6B4408' },
  source: { fontSize: 13, color: colors.text.secondary },
});
