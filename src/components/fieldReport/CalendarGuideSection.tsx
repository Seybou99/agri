/**
 * Onglet Calendrier : choisir une culture, voir ses étapes sur une frise de 12 mois.
 */
import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ViewStyle } from 'react-native';
import { colors, radius, spacing } from '@theme';
import {
  CALENDAR_CATEGORIES_MALI,
  getAllCulturesFromCategories,
  type CultureCalendarItem,
} from '@/data/calendarGuideMali';
import { getCropProfit, formatCfa, type SourcedValue } from '@/data/rentabiliteMali';
import { Button } from '@components/common/Button';
import { PressableScale } from '@components/common/PressableScale';
import { SearchField } from '@components/common/SearchField';
import { normalizeSearch } from '@utils/search';
import { MONTH_NAMES, phaseMonths } from '@utils/calendarMonths';

const TOP_PREVIEW = 5;
const ALL_CULTURES = getAllCulturesFromCategories();

interface CalendarGuideSectionProps {
  /** Cultures du diagnostic, proposées en premier */
  selectedCrops?: string[];
  style?: ViewStyle;
}

const fr = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
const range = (v: SourcedValue, unit: string) => `${v.min === v.max ? fr(v.min) : `${fr(v.min)} à ${fr(v.max)}`} ${unit}`;

const Detail: React.FC<{ label: string; value: SourcedValue; unit: string }> = ({ label, value, unit }) => (
  <View style={styles.detailRow}>
    <Text style={styles.detailLabel}>{label}</Text>
    <View style={styles.flex}>
      <Text style={styles.detailValue}>{range(value, unit)}</Text>
      <Text style={value.source ? styles.muted : styles.unsure}>{value.source ?? 'Estimation à confirmer'}</Text>
    </View>
  </View>
);

const Chip: React.FC<{ label: string; on: boolean; onPress: () => void }> = ({ label, on, onPress }) => (
  <PressableScale style={[styles.chip, on && styles.chipOn]} onPress={onPress} accessibilityState={{ selected: on }}>
    <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
  </PressableScale>
);

export const CalendarGuideSection: React.FC<CalendarGuideSectionProps> = ({
  selectedCrops = [],
  style,
}) => {
  const mine = ALL_CULTURES.filter((c) => selectedCrops.includes(c.id));
  const [cultureId, setCultureId] = useState(mine[0]?.id ?? ALL_CULTURES[0].id);
  const [categoryId, setCategoryId] = useState<string | null>(mine.length ? null : CALENDAR_CATEGORIES_MALI[0].id);
  const [query, setQuery] = useState('');
  const [showAllProfit, setShowAllProfit] = useState(false);

  const culture: CultureCalendarItem = ALL_CULTURES.find((c) => c.id === cultureId) ?? ALL_CULTURES[0];
  const month = new Date().getMonth();

  // Revenu brut par hectare, du plus au moins élevé
  const ranking = useMemo(
    () =>
      ALL_CULTURES.flatMap((c) => {
        const p = getCropProfit(c.id);
        return p ? [{ id: c.id, nom: c.nom, ...p }] : [];
      }).sort((a, b) => b.max - a.max),
    []
  );

  const q = normalizeSearch(query);
  const choices = q
    ? ALL_CULTURES.filter((c) => normalizeSearch(c.nom).includes(q))
    : categoryId
      ? CALENDAR_CATEGORIES_MALI.find((c) => c.id === categoryId)?.cultures ?? []
      : mine;

  const rows = culture.etapes.map((e) => ({ ...e, months: phaseMonths(e.debut, e.fin) }));
  const nowPhases = rows.filter((r) => r.months.includes(month)).map((r) => r.phase);
  const profit = ranking.find((p) => p.id === culture.id);

  return (
    <View style={[styles.container, style]}>
      <SearchField value={query} onChangeText={setQuery} placeholder="Chercher une culture" />

      {!q && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categories}>
          {mine.length > 0 && <Chip label="Mes cultures" on={categoryId === null} onPress={() => setCategoryId(null)} />}
          {CALENDAR_CATEGORIES_MALI.map((cat) => (
            <Chip key={cat.id} label={cat.label} on={categoryId === cat.id} onPress={() => setCategoryId(cat.id)} />
          ))}
        </ScrollView>
      )}

      <View style={styles.choices}>
        {choices.map((c) => (
          <Chip key={c.id} label={c.nom} on={c.id === culture.id} onPress={() => setCultureId(c.id)} />
        ))}
        {choices.length === 0 && <Text style={styles.muted}>Aucune culture trouvée.</Text>}
      </View>

      <View style={styles.card}>
        <Text style={styles.name}>{culture.nom}</Text>
        {culture.saison ? <Text style={styles.muted}>{culture.saison}</Text> : null}

        <View style={styles.now}>
          <Text style={styles.nowMonth}>En {MONTH_NAMES[month].toLowerCase()}</Text>
          <Text style={styles.nowText}>{nowPhases.length ? nowPhases.join(' · ') : 'Aucune étape prévue'}</Text>
        </View>

        <View style={styles.months} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {MONTH_NAMES.map((m, i) => (
            <Text key={m} style={[styles.monthLetter, i === month && styles.monthLetterNow]}>
              {m.charAt(0)}
            </Text>
          ))}
        </View>

        {rows.map((r) => {
          const period = r.fin && r.fin !== r.debut ? `${r.debut} à ${r.fin.toLowerCase()}` : r.debut;
          return (
            <View key={r.phase} style={styles.phase} accessible accessibilityLabel={`${r.phase} : ${period}`}>
              <View style={styles.phaseHead}>
                <Text style={styles.phaseName}>{r.phase}</Text>
                <Text style={styles.muted}>{period}</Text>
              </View>
              <View style={styles.months}>
                {MONTH_NAMES.map((m, i) => (
                  <View
                    key={m}
                    style={[styles.cell, r.months.includes(i) && styles.cellOn, i === month && styles.cellNow]}
                  />
                ))}
              </View>
            </View>
          );
        })}
      </View>

      {profit && (
        <View style={styles.card}>
          <View style={styles.profitHead}>
            <Text style={[styles.muted, styles.flex]}>Revenu brut indicatif par hectare</Text>
            <Text style={profit.verified ? styles.badgeOk : styles.badgeUnsure}>
              {profit.verified ? 'Sourcé' : 'À confirmer'}
            </Text>
          </View>
          <Text style={styles.money}>
            {profit.min === profit.max ? formatCfa(profit.min) : `${formatCfa(profit.min)} à ${formatCfa(profit.max)}`}
          </Text>
          {profit.rendement && profit.prix ? (
            <>
              <Detail label="Rendement" value={profit.rendement} unit="t/ha" />
              <Detail label="Prix" value={profit.prix} unit="F CFA/kg" />
            </>
          ) : (
            <Text style={styles.unsure}>Ancienne estimation sans source, à vérifier.</Text>
          )}
          <Text style={styles.muted}>Revenu brut : avant semences, engrais, main-d’œuvre et transport.</Text>
        </View>
      )}

      <Text style={styles.title}>Revenu brut le plus élevé</Text>
      <View style={styles.list}>
        {(showAllProfit ? ranking : ranking.slice(0, TOP_PREVIEW)).map((p, i) => (
          <PressableScale
            key={p.id}
            style={[styles.listRow, i > 0 && styles.listBorder]}
            scaleTo={0.98}
            onPress={() => {
              setQuery('');
              setCultureId(p.id);
              setCategoryId(CALENDAR_CATEGORIES_MALI.find((cat) => cat.cultures.some((c) => c.id === p.id))?.id ?? null);
            }}
          >
            <View style={styles.flex}>
              <Text style={styles.listName}>
                {i + 1}. {p.nom}
              </Text>
              {!p.verified && <Text style={styles.unsure}>À confirmer</Text>}
            </View>
            <Text style={styles.listValue}>jusqu’à {formatCfa(p.max)}</Text>
          </PressableScale>
        ))}
      </View>
      <Button
        title={showAllProfit ? 'Voir moins' : 'Voir tout le classement'}
        variant="outline"
        onPress={() => setShowAllProfit((v) => !v)}
        fullWidth
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  title: { fontSize: 18, fontWeight: '700', color: colors.text.primary, marginTop: spacing.sm },
  muted: { fontSize: 14, color: colors.text.secondary },
  categories: { gap: spacing.sm },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: 22,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 15, fontWeight: '600', color: colors.text.primary },
  chipTextOn: { color: colors.white },
  card: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.white },
  name: { fontSize: 22, fontWeight: '700', color: colors.text.primary },
  now: { padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.tint },
  nowMonth: { fontSize: 14, color: colors.primary },
  nowText: { fontSize: 18, fontWeight: '700', color: colors.primary },
  months: { flexDirection: 'row', gap: 3 },
  monthLetter: { flex: 1, textAlign: 'center', fontSize: 13, color: colors.text.secondary },
  monthLetterNow: { fontWeight: '800', color: colors.text.primary },
  phase: { gap: 4 },
  phaseHead: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  phaseName: { fontSize: 15, fontWeight: '700', color: colors.text.primary },
  cell: { flex: 1, height: 16, borderRadius: 4, backgroundColor: colors.gray[200], borderWidth: 2, borderColor: 'transparent' },
  cellOn: { backgroundColor: colors.success },
  cellNow: { borderColor: colors.text.primary },
  flex: { flex: 1 },
  unsure: { fontSize: 13, color: '#8A5A0A' },
  profitHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  badgeOk: { fontSize: 12, fontWeight: '700', color: colors.success, backgroundColor: colors.tint, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, overflow: 'hidden' },
  badgeUnsure: { fontSize: 12, fontWeight: '700', color: '#6B4408', backgroundColor: '#FFF1D6', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, overflow: 'hidden' },
  detailRow: { flexDirection: 'row', gap: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.gray[200] },
  detailLabel: { width: 92, fontSize: 14, color: colors.text.secondary },
  detailValue: { fontSize: 15, fontWeight: '700', color: colors.text.primary },
  money: { fontSize: 20, fontWeight: '700', color: colors.primary },
  list: { paddingHorizontal: spacing.md, borderRadius: radius.lg, backgroundColor: colors.white },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52 },
  listBorder: { borderTopWidth: 1, borderTopColor: colors.gray[200] },
  listName: { flex: 1, fontSize: 16, color: colors.text.primary },
  listValue: { fontSize: 15, fontWeight: '700', color: colors.primary },
});
