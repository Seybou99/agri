// Écran de configuration du diagnostic : cultures par catégorie (multi), surface, proposition sol/climat

import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, spacing } from '@theme';
import { Button, Icon, PressableScale, ScreenHeader, SearchField, Segmented } from '@components/common';
import { normalizeSearch } from '@utils/search';
import { PLANTS_REQUIREMENTS, AVAILABLE_CROPS, getMoisRecolte } from '@constants/plants';
import { triggerHaptic } from '@utils/haptics';
import { fetchSoilData, fetchClimateData, calculateSuitabilityScore } from '@services/agronomy';
import { saveLastReport } from '@services/lastReportStorage';
import { CALENDAR_CATEGORIES_MALI } from '@/data/calendarGuideMali';

import type { ParcelShape } from '@models/ParcelShape';

export type DiagnosticConfigParams = {
  lat: number;
  lng: number;
  locationName?: string;
  /** Surface calculée à partir des bornes du plan */
  surfaceHa?: number;
  /** Champ tracé sur la carte */
  parcelShape?: ParcelShape;
};

type SurfaceId = 'petit' | 'moyen' | 'grand' | 'autre';

const SURFACE_PRESETS = [
  { id: 'petit' as const, label: '0,5 ha', ha: 0.5 },
  { id: 'moyen' as const, label: '2 ha', ha: 2 },
  { id: 'grand' as const, label: '5 ha', ha: 5 },
];

const SURFACE_OPTIONS = [
  ...SURFACE_PRESETS.map((p) => ({ key: p.id as SurfaceId, label: p.label })),
  { key: 'autre' as SurfaceId, label: 'Autre' },
];

const CROP_NAMES: Record<string, string> = Object.fromEntries(
  CALENDAR_CATEGORIES_MALI.flatMap((cat) => cat.cultures.map((c) => [c.id, c.nom]))
);

const PLUVIOMETRY_LOW_MM = 600; // seuil en dessous duquel on recommande l'irrigation

export const DiagnosticConfigScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const route = useRoute();
  const params = route.params as DiagnosticConfigParams | undefined;
  const { lat, lng, locationName } = params ?? { lat: 12.6392, lng: -8.0029 };

  const [selectedCrops, setSelectedCrops] = useState<string[]>([]);
  // Parcelle tracée avec les bornes du plan : sa surface est déjà connue
  const [surfacePreset, setSurfacePreset] = useState<'petit' | 'moyen' | 'grand' | 'autre' | null>(
    params?.surfaceHa ? 'autre' : null
  );
  const [surfaceCustom, setSurfaceCustom] = useState(
    params?.surfaceHa ? String(params.surfaceHa).replace('.', ',') : ''
  );
  const [withIrrigation, setWithIrrigation] = useState(false);
  const [propositionLoading, setPropositionLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [suggested, setSuggested] = useState<string[]>([]);

  const toggleCrop = useCallback((key: string) => {
    triggerHaptic();
    setSelectedCrops((prev) =>
      prev.includes(key) ? prev.filter((c) => c !== key) : [...prev, key]
    );
  }, []);

  const selectSurface = useCallback((id: 'petit' | 'moyen' | 'grand' | 'autre') => {
    triggerHaptic();
    setSurfacePreset(id);
  }, []);

  const goBack = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
  }, [navigation]);

  const getSurfaceHa = useCallback((): number | null => {
    if (surfacePreset === 'autre') {
      const num = parseFloat(surfaceCustom.replace(',', '.').trim());
      return Number.isNaN(num) || num <= 0 ? null : num;
    }
    const p = SURFACE_PRESETS.find((s) => s.id === surfacePreset);
    return p ? p.ha : null;
  }, [surfacePreset, surfaceCustom]);

  const runProposition = useCallback(async () => {
    triggerHaptic();
    setPropositionLoading(true);
    try {
      const [soilData, climateData] = await Promise.all([
        fetchSoilData(lat, lng),
        fetchClimateData(lat, lng),
      ]);
      const scored: { key: string; score: number; name: string }[] = [];
      for (const key of AVAILABLE_CROPS) {
        const plant = PLANTS_REQUIREMENTS[key];
        if (plant) {
          const result = calculateSuitabilityScore(plant, soilData, climateData, { irrigated: withIrrigation });
          scored.push({ key, score: result.score, name: plant.name });
        }
      }
      scored.sort((a, b) => b.score - a.score);
      const top = scored.slice(0, 5).map((s) => s.key);
      setSelectedCrops(top);
      setSuggested(top);

      const rain = climateData.annualRainfall;
      if (rain < PLUVIOMETRY_LOW_MM && !withIrrigation) {
        Alert.alert(
          'Proposition appliquée',
          `Pluviométrie faible (${Math.round(rain)} mm/an) pour cette zone. Cochez « J’irrigue mes cultures » si vous avez un point d’eau.`,
          [{ text: 'OK' }]
        );
      }
    } catch (e) {
      Alert.alert(
        'Erreur',
        'Impossible de charger sol et climat pour la proposition. Vérifiez votre connexion.'
      );
    } finally {
      setPropositionLoading(false);
    }
  }, [lat, lng, withIrrigation]);

  const launchDiagnostic = useCallback(() => {
    if (selectedCrops.length === 0) {
      Alert.alert('Culture(s) requise(s)', 'Sélectionnez au moins une culture.');
      return;
    }
    const surfaceNum = getSurfaceHa();
    if (surfaceNum == null) {
      Alert.alert('Surface requise', 'Choisissez Petit, Moyen, Grand ou indiquez une surface en hectares.');
      return;
    }
    triggerHaptic();
    const parcelId = `diag-${Date.now()}`;
    const firstKey = selectedCrops[0];
    const firstPlant = firstKey ? PLANTS_REQUIREMENTS[firstKey] : null;
    const gs = firstPlant?.growingSeason;
    const harvestLabel =
      gs?.cycleLengthMonths != null && gs.start
        ? getMoisRecolte(gs.start, gs.cycleLengthMonths)
        : gs?.end;

    void saveLastReport({
      parcelId,
      locationName: locationName ?? 'Ma parcelle',
      crops: selectedCrops,
      surfaceHa: surfaceNum,
      lat,
      lng,
      createdAt: Date.now(),
      topCropKey: firstKey,
      topCropName: firstPlant?.name,
      harvestLabel: harvestLabel ? `Récolte ${harvestLabel}` : undefined,
    });

    const rootNav = navigation.getParent?.() ?? navigation;
    (rootNav as any).navigate('FieldReport', {
      irrigated: withIrrigation,
      parcelId,
      crops: selectedCrops,
      surface: surfaceNum,
      lat,
      lng,
      locationName,
      parcelShape: params?.parcelShape,
    });
  }, [selectedCrops, getSurfaceHa, lat, lng, locationName, navigation, withIrrigation, params?.parcelShape]);

  const categories = useMemo(() => {
    const q = normalizeSearch(query);
    if (!q) return CALENDAR_CATEGORIES_MALI;
    return CALENDAR_CATEGORIES_MALI.map((cat) => ({
      ...cat,
      cultures: normalizeSearch(cat.label).includes(q)
        ? cat.cultures
        : cat.cultures.filter((c) => normalizeSearch(c.nom).includes(q)),
    })).filter((cat) => cat.cultures.length > 0);
  }, [query]);

  const count = selectedCrops.length;

  return (
    <KeyboardAvoidingView
      style={[styles.container, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScreenHeader onBack={goBack} title="Étape 2 sur 3" />

      <View style={styles.top}>
        <Text style={styles.title}>Que voulez-vous cultiver ?</Text>
        {locationName ? <Text style={styles.hint}>{locationName}</Text> : null}
        <SearchField value={query} onChangeText={setQuery} placeholder="Chercher une culture" />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        {count > 0 && (
          <View style={styles.selectedRow}>
            {selectedCrops.map((key) => {
              const name = CROP_NAMES[key] ?? PLANTS_REQUIREMENTS[key]?.name ?? key;
              return (
                <PressableScale
                  key={key}
                  style={styles.selectedChip}
                  onPress={() => toggleCrop(key)}
                  accessibilityLabel={`Retirer ${name}`}
                >
                  <Text style={styles.selectedChipText}>{name}</Text>
                  <Icon name="close" size={14} color={colors.primary} strokeWidth={2.5} />
                </PressableScale>
              );
            })}
          </View>
        )}

        {!query && (
          <View style={styles.suggestBox}>
            <PressableScale
              style={styles.checkRow}
              onPress={() => { triggerHaptic(); setWithIrrigation((v) => !v); }}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: withIrrigation }}
            >
              <View style={styles.flex}>
                <Text style={styles.checkLabel}>J’irrigue mes cultures</Text>
                <Text style={styles.hint}>Puits, forage, fleuve… Change le verdict des cultures de saison sèche.</Text>
              </View>
              <View style={[styles.checkbox, withIrrigation && styles.checkboxOn]}>
                {withIrrigation ? <Icon name="check" size={16} color={colors.white} strokeWidth={3} /> : null}
              </View>
            </PressableScale>
            <Button
              title="Conseiller des cultures pour mon sol"
              variant="outline"
              onPress={runProposition}
              loading={propositionLoading}
              fullWidth
            />
          </View>
        )}

        {categories.map((cat) => (
          <View key={cat.id} style={styles.category}>
            <Text style={styles.categoryTitle}>{cat.label}</Text>
            <View style={styles.cropGrid}>
              {cat.cultures.map((c) => {
                const on = selectedCrops.includes(c.id);
                const advised = suggested.includes(c.id);
                return (
                  <PressableScale
                    key={c.id}
                    style={[styles.crop, on && styles.cropOn]}
                    onPress={() => toggleCrop(c.id)}
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.cropName, on && styles.cropTextOn]} numberOfLines={2}>
                      {c.nom}
                    </Text>
                    {advised && <Text style={[styles.advised, on && styles.advisedOn]}>Conseillé</Text>}
                  </PressableScale>
                );
              })}
            </View>
          </View>
        ))}

        {categories.length === 0 && (
          <Text style={styles.empty}>Aucune culture ne correspond à « {query} ».</Text>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
        <Text style={styles.footerLabel}>Taille du champ</Text>
        <Segmented options={SURFACE_OPTIONS} value={surfacePreset} onChange={selectSurface} />
        {surfacePreset === 'autre' && (
          <TextInput
            style={styles.input}
            value={surfaceCustom}
            onChangeText={setSurfaceCustom}
            placeholder="Surface en hectares (ex. 2,5)"
            placeholderTextColor={colors.gray[600]}
            keyboardType="decimal-pad"
          />
        )}
        <Button
          title={count === 0 ? 'Choisissez une culture' : `Voir le résultat (${count})`}
          onPress={launchDiagnostic}
          disabled={count === 0}
          fullWidth
        />
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  top: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm, gap: spacing.sm },
  title: { fontSize: 26, fontWeight: '700', letterSpacing: -0.5, color: colors.text.primary },
  hint: { fontSize: 15, color: colors.text.secondary },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: spacing.md, paddingBottom: spacing.lg, gap: spacing.md },
  selectedRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  selectedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: 20,
    backgroundColor: colors.tint,
  },
  selectedChipText: { fontSize: 14, fontWeight: '600', color: colors.primary },
  suggestBox: { gap: spacing.sm },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.white,
  },
  checkLabel: { fontSize: 16, color: colors.text.primary },
  flex: { flex: 1 },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.gray[400],
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  category: { gap: spacing.sm },
  categoryTitle: { fontSize: 17, fontWeight: '700', color: colors.text.primary },
  cropGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  crop: {
    width: '48.5%',
    minHeight: 68,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  cropOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  cropName: { fontSize: 16, fontWeight: '700', color: colors.text.primary },
  cropTextOn: { color: colors.white },
  advised: { fontSize: 13, color: colors.success, marginTop: 2 },
  advisedOn: { color: colors.accent },
  empty: { fontSize: 15, color: colors.text.secondary, textAlign: 'center', paddingVertical: spacing.lg },
  footer: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: spacing.sm,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  footerLabel: { fontSize: 15, fontWeight: '700', color: colors.text.primary },
  input: {
    minHeight: 52,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.field,
    fontSize: 16,
    color: colors.text.primary,
  },
});
