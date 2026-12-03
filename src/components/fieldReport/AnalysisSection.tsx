/**
 * Onglet Analyse : cultures classées de la mieux à la moins adaptée.
 * Toucher une culture ouvre le détail (sol, climat, eau, semences, conseils).
 */
import React, { useState } from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { colors, radius, spacing } from '@theme';
import { PLANTS_REQUIREMENTS } from '@constants/plants';
import type { IdealCropItem } from '@hooks/useDiagnosticReport';
import type { SoilData } from '@services/agronomy/soilService';
import { isDefaultSoilData } from '@services/agronomy/soilService';
import { Button } from '@components/common/Button';
import { Icon } from '@components/common/Icon';
import { PressableScale } from '@components/common/PressableScale';
import { SearchField } from '@components/common/SearchField';
import { getVerdict } from '@utils/verdict';
import { normalizeSearch } from '@utils/search';

export interface AnalysisSectionProps {
  idealCrops: IdealCropItem[];
  otherCrops: IdealCropItem[];
  /** Cultures choisies par l'agriculteur */
  selectedCrops?: string[];
  /** Sol iSDAsoil utilisé pour les scores (même source que l’onglet Résumé). */
  soil?: SoilData | null;
  /** Pluviométrie annuelle (NASA POWER), pour le score eau 20 %. */
  annualRainfallMm?: number;
  onBuySeeds?: (cropKey: string) => void;
  style?: ViewStyle;
}

const OTHERS_PREVIEW = 4;

const formatFr = (n: number) => n.toFixed(1).replace('.', ',');

/** Couleur de la barre (le verdict est aussi écrit en toutes lettres) */
const scoreColor = (score: number) =>
  score >= 6.5 ? colors.success : score >= 5 ? colors.warning : colors.error;

const Bar: React.FC<{ score: number }> = ({ score }) => (
  <View style={styles.track}>
    <View style={[styles.fill, { width: `${getVerdict(score).percent}%`, backgroundColor: scoreColor(score) }]} />
  </View>
);

interface CropCardProps {
  item: IdealCropItem;
  rank: number;
  chosen: boolean;
  open: boolean;
  onToggle: () => void;
  onBuySeeds?: (cropKey: string) => void;
}

const CropCard: React.FC<CropCardProps> = ({ item, rank, chosen, open, onToggle, onBuySeeds }) => {
  const { key, name, result } = item;
  const plant = PLANTS_REQUIREMENTS[key];
  const verdict = getVerdict(result.score);
  const seeds = plant?.seedTypes ?? [];
  const tips = plant?.practicalTips ?? [];
  const parts = [
    { label: 'Sol', score: result.details.soilScore },
    { label: 'Climat', score: result.details.climateScore },
    { label: 'Eau', score: result.details.waterScore },
  ];

  return (
    <View style={[styles.card, chosen && styles.cardChosen]}>
      <PressableScale
        style={styles.cardHead}
        scaleTo={0.98}
        onPress={onToggle}
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${name}, ${verdict.label}, ${verdict.percent} %`}
      >
        <View style={styles.rank}>
          <Text style={styles.rankText}>{rank}</Text>
        </View>
        <View style={styles.flex}>
          <Text style={styles.name}>{name}</Text>
          <Text style={styles.meta}>
            {verdict.label}
            {chosen ? ' · Votre choix' : ''}
          </Text>
          <Bar score={result.score} />
        </View>
        <Text style={styles.percent}>{verdict.percent} %</Text>
        <Icon name={open ? 'close' : 'down'} size={18} color={colors.text.secondary} />
      </PressableScale>

      {open && (
        <View style={styles.detail}>
          {parts.map((p) => (
            <View key={p.label} style={styles.partRow}>
              <Text style={styles.partLabel}>{p.label}</Text>
              <View style={styles.flex}>
                <Bar score={p.score} />
              </View>
              <Text style={styles.partValue}>{getVerdict(p.score).percent} %</Text>
            </View>
          ))}

          {seeds.length > 0 && (
            <View style={styles.block}>
              <Text style={styles.blockTitle}>Semences conseillées</Text>
              <Text style={styles.blockText}>{seeds.join(' · ')}</Text>
            </View>
          )}
          {tips.length > 0 && (
            <View style={styles.block}>
              <Text style={styles.blockTitle}>Conseils</Text>
              {tips.map((tip) => (
                <View key={tip} style={styles.tipRow}>
                  <Icon name="check" size={16} color={colors.success} strokeWidth={3} />
                  <Text style={[styles.blockText, styles.flex]}>{tip}</Text>
                </View>
              ))}
            </View>
          )}
          {onBuySeeds && <Button title="Voir les semences" onPress={() => onBuySeeds(key)} fullWidth />}
        </View>
      )}
    </View>
  );
};

export const AnalysisSection: React.FC<AnalysisSectionProps> = ({
  idealCrops,
  otherCrops,
  selectedCrops = [],
  soil,
  annualRainfallMm,
  style,
  onBuySeeds,
}) => {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showMethod, setShowMethod] = useState(false);
  const [query, setQuery] = useState('');

  const all = [...idealCrops, ...otherCrops];

  if (!all.length) {
    return (
      <Text style={styles.empty}>Choisissez un terrain pour voir les cultures les mieux adaptées.</Text>
    );
  }

  const q = normalizeSearch(query);
  const matches = q ? all.filter((c) => normalizeSearch(c.name).includes(q)) : null;
  const others = showAll ? otherCrops : otherCrops.slice(0, OTHERS_PREVIEW);

  const renderCard = (item: IdealCropItem) => (
    <CropCard
      key={item.key}
      item={item}
      rank={all.indexOf(item) + 1}
      chosen={selectedCrops.includes(item.key)}
      open={openKey === item.key}
      onToggle={() => setOpenKey((k) => (k === item.key ? null : item.key))}
      onBuySeeds={onBuySeeds}
    />
  );

  return (
    <View style={[styles.container, style]}>
      <SearchField value={query} onChangeText={setQuery} placeholder="Chercher une culture" />

      <Text style={styles.validation}>
        Classement calculé à partir de fiches de cultures pas encore validées par un agronome : utilisez-le comme une aide.
      </Text>

      {soil && isDefaultSoilData(soil) && (
        <Text style={styles.warning}>Classement établi avec des valeurs de sol estimées.</Text>
      )}

      {matches ? (
        matches.length ? (
          matches.map(renderCard)
        ) : (
          <Text style={styles.empty}>Aucune culture ne correspond à « {query} ».</Text>
        )
      ) : (
        <>
          <Text style={styles.title}>Les mieux adaptées ici</Text>
          {idealCrops.map(renderCard)}

          {otherCrops.length > 0 && (
            <>
              <Text style={styles.title}>Autres cultures</Text>
              {others.map(renderCard)}
              {otherCrops.length > OTHERS_PREVIEW && (
                <Button
                  title={showAll ? 'Voir moins' : `Voir les ${otherCrops.length} cultures`}
                  variant="outline"
                  onPress={() => setShowAll((v) => !v)}
                  fullWidth
                />
              )}
            </>
          )}
        </>
      )}

      <PressableScale style={styles.link} onPress={() => setShowMethod((v) => !v)}>
        <Text style={styles.linkText}>
          {showMethod ? 'Masquer l’explication' : 'Comment est calculé ce classement ?'}
        </Text>
      </PressableScale>
      {showMethod && (
        <View style={styles.method}>
          <Text style={styles.blockText}>Sol 40 % · Climat 40 % · Eau 20 %</Text>
          {soil && (
            <Text style={styles.meta}>
              pH {formatFr(soil.ph)} · {soil.texture} · Argile {Math.round(soil.clay)} % · Sable{' '}
              {Math.round(soil.sand)} % · Limon {Math.round(soil.silt)} % · Carbone organique{' '}
              {formatFr(soil.organicCarbon)} g/kg · Azote {formatFr(soil.nitrogen)} g/kg
              {annualRainfallMm ? ` · Pluie ${Math.round(annualRainfallMm)} mm par an` : ''}
            </Text>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  flex: { flex: 1 },
  title: { fontSize: 18, fontWeight: '700', color: colors.text.primary, marginTop: spacing.sm },
  empty: { fontSize: 16, color: colors.text.secondary, textAlign: 'center', paddingVertical: spacing.xl },
  validation: { fontSize: 13, lineHeight: 18, color: colors.text.secondary },
  warning: {
    padding: spacing.md,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: '#FFF1D6',
    color: '#6B4408',
    fontSize: 14,
  },
  card: {
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.white,
    backgroundColor: colors.white,
    overflow: 'hidden',
  },
  cardChosen: { borderColor: colors.primary },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md },
  rank: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.tint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: { fontSize: 15, fontWeight: '700', color: colors.primary },
  name: { fontSize: 17, fontWeight: '700', color: colors.text.primary },
  meta: { fontSize: 14, lineHeight: 20, color: colors.text.secondary },
  percent: { fontSize: 17, fontWeight: '700', color: colors.text.primary },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.gray[200], overflow: 'hidden', marginTop: 4 },
  fill: { height: 8, borderRadius: 4 },
  detail: {
    gap: spacing.sm,
    padding: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.gray[200],
  },
  partRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  partLabel: { width: 56, fontSize: 14, color: colors.text.secondary },
  partValue: { width: 48, textAlign: 'right', fontSize: 14, fontWeight: '700', color: colors.text.primary },
  block: { gap: spacing.xs, marginTop: spacing.sm },
  blockTitle: { fontSize: 15, fontWeight: '700', color: colors.text.primary },
  blockText: { fontSize: 15, lineHeight: 22, color: colors.text.primary },
  tipRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  link: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontSize: 15, color: colors.text.secondary, textDecorationLine: 'underline' },
  method: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.white },
});
