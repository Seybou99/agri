import React, { useState, useCallback, useMemo, useEffect } from 'react';
import { View, StyleSheet, ScrollView, ActivityIndicator, Text, Alert } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { colors, radius, spacing } from '@theme';
import { Button, Icon, PressableScale, ScreenHeader } from '@components/common';
import type { AppNavigationProp } from '@navigation/AppNavigator';
import {
  ReportTabs,
  GrowthChart,
  NotesSection,
} from '@components/fieldReport';
import { AnalysisSection } from '@components/fieldReport/AnalysisSection';
import { CalendarGuideSection } from '@components/fieldReport/CalendarGuideSection';
import type { ReportTabId } from '@components/fieldReport';
import type { GrowthPeriod } from '@components/fieldReport';
import type { KPICardData } from '@components/fieldReport';
import type { GrowthChartData } from '@components/fieldReport';
import { PLANTS_REQUIREMENTS, getMoisRecolte } from '@constants/plants';
import { CALENDAR_CATEGORIES_MALI } from '@/data/calendarGuideMali';
import { persistReportOffline } from '@services/persistReportOffline';
import { loadOfflineReport } from '@services/offlineReportCache';
import { useDiagnosticReport } from '@hooks/useDiagnosticReport';
import type { ApiRecommendationRow } from '@models/ParcelHistory';
import { isDefaultSoilData, type SoilData } from '@services/agronomy/soilService';
import { isDefaultClimateData } from '@services/agronomy/climateService';
import { useRecommendationsFromApi } from '../hooks/useRecommendationsFromApi';
import { getCropProfit, formatCfa } from '@/data/rentabiliteMali';
import { useAgroData } from '../hooks/useAgroData';
import { API_URL } from 'react-native-dotenv';
import { triggerHaptic } from '@utils/haptics';
import { getVerdict } from '@utils/verdict';
import { SLOW_NETWORK_MESSAGE, UPLOAD_TIMEOUT_MS } from '@utils/fetchTimeout';

const MOCK_PARCEL_DEFAULT = {
  name: 'Parcelle oignon',
  id: 'ML-BGD-2026-089',
  culture: 'Oignon',
  stage: 'Bulbaison',
  surfaceHa: 5.2,
};

const MONTHS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun', 'Jui', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'];

type FieldReportParams = {
  parcelId?: string;
  crops?: string[];
  surface?: number;
  lat?: number;
  lng?: number;
  locationName?: string;
  irrigated?: boolean;
};

function formatDecimalFr(n: number, digits = 1): string {
  return n.toFixed(digits).replace('.', ',');
}

function formatTextureLabel(texture: string): string {
  const t = texture.trim();
  if (!t) return '—';
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function buildKpis(
  soil: SoilData | null,
  climate: { averageTemperature: number; annualRainfall: number } | null,
  agroData?: { humidity?: number; temp?: number } | null
): KPICardData[] {
  const temp = climate?.averageTemperature ?? 28;
  const rainRaw = climate?.annualRainfall ?? 800;
  const rain = rainRaw > 0 ? rainRaw : 800;
  let humidityLabel = 'Modérée';
  if (rain < 500) humidityLabel = 'Faible';
  else if (rain > 1000) humidityLabel = 'Élevée';
  const moistureValue =
    agroData?.humidity != null
      ? `${humidityLabel} • ${agroData.humidity} % (Agro)`
      : humidityLabel;
  const tempValue =
    agroData?.temp != null
      ? `${temp} °C • ${agroData.temp} °C (Agro)`
      : `${temp} °C`;

  const ph = soil?.ph;
  const phValue = ph != null ? formatDecimalFr(ph) : '—';

  const textureValue = soil?.texture ? formatTextureLabel(soil.texture) : '—';

  const clay = soil?.clay;
  const sand = soil?.sand;
  const silt = soil?.silt;
  const compositionValue =
    clay != null && sand != null && silt != null
      ? `Argile ${Math.round(clay)} % · Sable ${Math.round(sand)} % · Limon ${Math.round(silt)} %`
      : '—';

  const oc = soil?.organicCarbon;
  const organicValue = oc != null ? `${formatDecimalFr(oc)} g/kg C organique` : '—';

  return [
    { id: 'moisture', label: 'Humidité', value: moistureValue, icon: '💧' },
    { id: 'temp', label: 'Température', value: tempValue, icon: '🌡️' },
    { id: 'ph', label: 'pH', value: phValue, icon: 'pH' },
    { id: 'texture', label: 'Texture', value: textureValue, icon: '🌍' },
    { id: 'composition', label: 'Type de sol', value: compositionValue, icon: '⛰️' },
    { id: 'organic', label: 'Organique', value: organicValue, icon: '🍃' },
  ];
}

/** Période de récolte du calendrier Mali (ex. « Février à mars ») */
function calendarHarvest(cropKey: string): string | null {
  for (const cat of CALENDAR_CATEGORIES_MALI) {
    const culture = cat.cultures.find((c) => c.id === cropKey);
    const step = culture?.etapes.find((e) => e.phase.toLowerCase().startsWith('récolte'));
    if (step) return step.fin && step.fin !== step.debut ? `${step.debut} à ${step.fin.toLowerCase()}` : step.debut;
  }
  return null;
}

function cropName(key: string): string {
  return (
    PLANTS_REQUIREMENTS[key]?.name ??
    CALENDAR_CATEGORIES_MALI.flatMap((c) => c.cultures).find((c) => c.id === key)?.nom ??
    key
  );
}

function buildYieldFromReport(
  parcel: { name: string; id: string; culture: string },
  crops: string[],
  matchingByCrop: Record<string, { score: number }>
): { parcelName: string; parcelId: string; expectedHarvest: string; yieldKgHa: string } {
  const first = crops[0];
  const harvest = first ? calendarHarvest(first) : null;

  // Rendement seulement pour les cultures qui ont une fiche (fourchette × aptitude)
  const parts = crops.slice(0, 2).flatMap((k) => {
    const p = PLANTS_REQUIREMENTS[k];
    if (!p) return [];
    const m = matchingByCrop[k];
    const f = m ? Math.max(0.5, Math.min(1, m.score / 10)) : 1;
    const avg = ((p.yieldRange.min + p.yieldRange.max) / 2) * f * 1000;
    const value = `~${Math.round(avg).toLocaleString('fr-FR')} kg/ha`;
    return [crops.length > 1 ? `${p.name} : ${value}` : value];
  });

  return {
    parcelName: parcel.name,
    parcelId: parcel.id,
    expectedHarvest: harvest ? `Récolte ${harvest}` : 'Selon semis',
    yieldKgHa: parts.length ? parts.join(' • ') : 'Non disponible pour cette culture',
  };
}

function buildGrowthFromClimate(climate: { monthlyRainfall: number[] } | null, period: GrowthPeriod): GrowthChartData {
  const monthly = climate?.monthlyRainfall ?? new Array(12).fill(67);
  const take = period === 'Y' ? 12 : period === 'M' ? 6 : 4;
  const bars = monthly.slice(-take);
  const max = Math.max(...bars, 1);
  const normalized = bars.map((v) => (v / max) * 100);
  const avg = bars.reduce((s, v) => s + v, 0) / bars.length;
  const recent = bars.slice(-2).reduce((s, v) => s + v, 0) / 2;
  const older = bars.slice(0, -2).length ? bars.slice(0, -2).reduce((s, v) => s + v, 0) / (bars.length - 2) : recent;
  const trend: 'up' | 'down' = recent >= older ? 'up' : 'down';
  const labels = bars.length >= 2 ? [MONTHS[12 - bars.length] ?? '', MONTHS[11]] : [];

  return {
    value: `${Math.round(avg)} mm/mois`,
    trend,
    period,
    bars: normalized,
    labels,
  };
}

export const FieldReportScreen: React.FC = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const route = useRoute();
  const params = route.params as FieldReportParams | undefined;
  const [activeTab, setActiveTab] = useState<ReportTabId>('Résumé');
  const [growthPeriod, setGrowthPeriod] = useState<GrowthPeriod>('M');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  const lat = params?.lat;
  const lng = params?.lng;
  const crops = params?.crops ?? [];
  const { soil, climate, matchingByCrop, idealCrops, otherCrops, loading, error, fromCache, cachedAt, staleClimate, refetch } =
    useDiagnosticReport(lat, lng, crops, { parcelId: params?.parcelId, irrigated: params?.irrigated });
  const [cachedRecommendations, setCachedRecommendations] = useState<ApiRecommendationRow[]>([]);
  const { recommendations: apiRecommendations } = useRecommendationsFromApi({
    pluviometrieMm: climate?.annualRainfall,
    region: params?.locationName,
  });
  const agroData = useAgroData(lat, lng);

  useEffect(() => {
    if (!params?.parcelId) return;
    void loadOfflineReport(params.parcelId).then((cached) => {
      if (cached?.apiRecommendations?.length) {
        setCachedRecommendations(cached.apiRecommendations);
      }
    });
  }, [params?.parcelId]);

  const displayRecommendations =
    apiRecommendations.length > 0 ? apiRecommendations : fromCache ? cachedRecommendations : [];

  const parcel = useMemo(() => {
    if (!params?.parcelId && !crops.length) return MOCK_PARCEL_DEFAULT;
    const names = crops.map(cropName);
    const culture = names.length ? names.join(', ') : MOCK_PARCEL_DEFAULT.culture;
    return {
      name: params?.locationName ?? 'Ma parcelle',
      id: params?.parcelId ?? 'ML-xxx',
      culture,
      surfaceHa: params?.surface ?? MOCK_PARCEL_DEFAULT.surfaceHa,
    };
  }, [params?.parcelId, params?.locationName, params?.surface, crops]);

  const kpis = useMemo(
    () =>
      buildKpis(soil, climate, agroData.weather ? { humidity: agroData.weather.humidity, temp: agroData.weather.temp } : null),
    [soil, climate, agroData.weather]
  );
  const yieldData = useMemo(
    () => buildYieldFromReport(parcel, crops, matchingByCrop),
    [parcel, crops, matchingByCrop]
  );
  const growthData = useMemo(
    () => buildGrowthFromClimate(climate, growthPeriod),
    [climate, growthPeriod]
  );

  useEffect(() => {
    if (loading || fromCache || !params?.parcelId || !soil || !climate || idealCrops.length === 0) return;
    const top = idealCrops[0];
    const gs = top.key ? PLANTS_REQUIREMENTS[top.key]?.growingSeason : undefined;
    const harvestLabel =
      gs?.cycleLengthMonths != null && gs.start
        ? `Récolte ${getMoisRecolte(gs.start, gs.cycleLengthMonths)}`
        : undefined;

    void persistReportOffline({
      parcelId: params.parcelId,
      locationName: params.locationName ?? 'Ma parcelle',
      crops,
      surfaceHa: params.surface ?? parcel.surfaceHa,
      lat: lat!,
      lng: lng!,
      soil,
      climate,
      matchingByCrop,
      idealCrops,
      otherCrops,
      apiRecommendations: apiRecommendations.map((r) => ({
        culture: r.culture,
        culture_id: r.culture_id,
        score: r.score,
      })),
      topCropKey: top.key,
      topCropName: top.name,
      aptitudeScore: top.result.score,
      harvestLabel,
    });
  }, [
    loading,
    fromCache,
    params?.parcelId,
    params?.locationName,
    params?.surface,
    lat,
    lng,
    crops,
    soil,
    climate,
    idealCrops,
    otherCrops,
    matchingByCrop,
    apiRecommendations,
    parcel.surfaceHa,
  ]);

  const handleBack = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
  }, [navigation]);

  const handleFinish = useCallback(() => {
    triggerHaptic();
    navigation.navigate('MainTabs', { screen: 'Home' });
  }, [navigation]);

  const handleExportPdf = useCallback(async () => {
    const baseUrl = typeof API_URL === 'string' && API_URL && !API_URL.includes('example.com') ? API_URL.trim() : null;
    if (!baseUrl) {
      Alert.alert(
        'Export PDF',
        'Configurez API_URL dans .env (URL de votre API Vercel) pour activer l\'export PDF.',
        [{ text: 'OK' }]
      );
      return;
    }
    setExportingPdf(true);
    try {
      const payload = {
        parcel: { ...parcel, surfaceHa: parcel.surfaceHa },
        kpis,
        yield: yieldData,
        growth: { value: growthData.value, trend: growthData.trend, period: growthData.period },
        recommendations: idealCrops.slice(0, 5).map((c) => (typeof c === 'string' ? c : (c as { name?: string }).name) || String(c)),
      };
      const url = `${baseUrl.replace(/\/$/, '')}/api/v1/report-pdf`;
      const arrayBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', url);
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.responseType = 'arraybuffer';
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300 && xhr.response) {
            resolve(xhr.response);
            return;
          }
          if (xhr.status >= 400) {
            try {
              const raw = xhr.response ? new TextDecoder().decode(new Uint8Array(xhr.response)) : '';
              const err = raw ? JSON.parse(raw) : {};
              reject(new Error((err as { message?: string }).message || `Erreur ${xhr.status}`));
            } catch {
              reject(new Error(`Erreur ${xhr.status}`));
            }
            return;
          }
          reject(new Error('Réponse vide'));
        };
        xhr.onerror = () => reject(new Error('Erreur réseau'));
        xhr.timeout = UPLOAD_TIMEOUT_MS;
        xhr.ontimeout = () => reject(new Error(SLOW_NETWORK_MESSAGE));
        xhr.send(JSON.stringify(payload));
      });
      const bytes = new Uint8Array(arrayBuffer);
      const base64 =
        typeof Buffer !== 'undefined'
          ? Buffer.from(bytes).toString('base64')
          : (() => {
              let b = '';
              const chunk = 0x8000;
              for (let i = 0; i < bytes.length; i += chunk) {
                b += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk) as unknown as number[]);
              }
              return (global as any).btoa ? (global as any).btoa(b) : b;
            })();
      const filename = `rapport-senegundo-${parcel.id}-${Date.now()}.pdf`;
      const path = `${FileSystem.cacheDirectory}${filename}`;
      await FileSystem.writeAsStringAsync(path, base64, { encoding: FileSystem.EncodingType.Base64 });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(path, { mimeType: 'application/pdf', dialogTitle: 'Exporter le rapport' });
      } else {
        Alert.alert('PDF généré', `Fichier enregistré : ${path}`, [{ text: 'OK' }]);
      }
    } catch (e) {
      Alert.alert('Export PDF', e instanceof Error ? e.message : 'Impossible de générer le PDF.', [{ text: 'OK' }]);
    } finally {
      setExportingPdf(false);
    }
  }, [parcel, kpis, yieldData, growthData, idealCrops]);

  const handleBuySeeds = useCallback(
    (cropKey: string) => {
      // Naviguer vers le Marketplace avec filtre sur les semences de cette culture
      navigation.navigate('MainTabs', {
        screen: 'Marketplace',
        params: { filterCategory: 'Semences', filterCrop: cropKey },
      });
    },
    [navigation]
  );

  const insets = useSafeAreaInsets();
  const hasCoords = lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng);
  // Des données déjà là (cache ou chargement précédent) restent affichées pendant l'actualisation
  const ready = soil != null || (!loading && (!hasCoords || !error));
  const showOverviewContent = activeTab === 'Résumé' && ready;

  // Les cultures choisies, de la mieux adaptée à la moins adaptée
  const ranked = crops
    .filter((key) => matchingByCrop[key])
    .sort((a, b) => matchingByCrop[b].score - matchingByCrop[a].score);
  const bestKey = ranked[0];
  const best = bestKey ? getVerdict(matchingByCrop[bestKey].score) : null;
  const kpi = (id: string) => kpis.find((k) => k.id === id)?.value ?? '—';

  const facts = [
    { label: 'Récolte', value: yieldData.expectedHarvest.replace(/^Récolte /, '') },
    { label: 'Rendement estimé', value: yieldData.yieldKgHa.split(' • ').join('\n') },
    { label: 'Pluie', value: climate ? `${Math.round(climate.annualRainfall)} mm par an` : '—' },
    { label: 'Sol', value: kpi('texture') },
  ];

  const details = [
    { label: 'pH', value: kpi('ph') },
    { label: 'Composition', value: kpi('composition') },
    { label: 'Matière organique', value: kpi('organic') },
    { label: 'Température', value: kpi('temp') },
    { label: 'Humidité', value: kpi('moisture') },
  ];

  const renderRows = (rows: { label: string; value: string }[]) => (
    <View style={styles.card}>
      {rows.map((row, i) => (
        <View key={row.label} style={[styles.row, i > 0 && styles.rowBorder]}>
          <Text style={styles.rowLabel}>{row.label}</Text>
          <Text style={styles.rowValue}>{row.value}</Text>
        </View>
      ))}
    </View>
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ScreenHeader
        onBack={handleBack}
        title={parcel.name.split(',')[0]}
        right={
          <PressableScale style={styles.done} onPress={handleFinish} accessibilityLabel="Terminer et retourner à l'accueil">
            <Text style={styles.doneText}>Terminer</Text>
          </PressableScale>
        }
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <ReportTabs active={activeTab} onSelect={setActiveTab} />

        {fromCache && !loading && (
          <View style={styles.offlineBox}>
            <Text style={styles.notice}>
              Hors ligne : rapport enregistré
              {cachedAt ? ` le ${new Date(cachedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}
              . Les verdicts suivent les règles actuelles.
              {staleClimate
                ? ' La pluie et les températures datent de l’ancienne méthode de calcul : ouvrez ce rapport avec Internet pour les mettre à jour.'
                : ''}
            </Text>
            <Button title="Mettre à jour" variant="outline" onPress={refetch} />
          </View>
        )}

        {error && hasCoords && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
            <Button title="Réessayer" variant="outline" onPress={refetch} />
          </View>
        )}

        {loading && !soil && hasCoords && (
          <View style={styles.skeletons} accessibilityLabel="Chargement du rapport">
            <View style={[styles.skeleton, { height: 190 }]} />
            <View style={[styles.skeleton, { height: 220 }]} />
          </View>
        )}

        {showOverviewContent && (
          <>
            <View style={styles.verdict}>
              <Text style={styles.verdictCrop}>
                {bestKey ? cropName(bestKey) : parcel.culture} · {String(parcel.surfaceHa).replace('.', ',')} ha
              </Text>
              {best ? (
                <>
                  <Text style={styles.verdictLabel}>{best.label}</Text>
                  <View style={styles.verdictTrack}>
                    <View style={[styles.verdictFill, { width: `${best.percent}%` }]} />
                  </View>
                  <Text style={styles.verdictPercent}>Adapté à {best.percent} % à votre terrain</Text>
                  <Text style={styles.verdictNote}>
                    {params?.irrigated ? 'Avec irrigation' : 'Sans irrigation'} · Fiche de culture en attente de validation par un agronome
                  </Text>
                </>
              ) : (
                <Text style={styles.verdictLabel}>Rapport de parcelle</Text>
              )}
            </View>

            {soil != null && isDefaultSoilData(soil) && (
              <Text style={styles.warning}>
                Données estimées : le sol réel de cette parcelle n&apos;a pas pu être chargé.
              </Text>
            )}

            {climate != null && isDefaultClimateData(climate) && (
              <Text style={styles.warning}>
                Pluie et température estimées : les données climatiques n&apos;ont pas pu être chargées.
              </Text>
            )}

            {ranked.length > 1 && (
              <>
                <Text style={styles.sectionTitle}>Vos autres cultures</Text>
                {renderRows(
                  ranked.slice(1).map((key) => {
                    const v = getVerdict(matchingByCrop[key].score);
                    return { label: cropName(key), value: `${v.label} · ${v.percent} %` };
                  })
                )}
              </>
            )}

            <Text style={styles.sectionTitle}>L&apos;essentiel</Text>
            {renderRows(facts)}

            <Button
              title={showDetails ? 'Masquer le détail' : 'Voir le détail du sol'}
              variant="outline"
              onPress={() => setShowDetails((v) => !v)}
              fullWidth
            />

            {showDetails && (
              <>
                <Text style={styles.sectionTitle}>Sol et climat</Text>
                {renderRows(details)}

                {agroData.available && agroData.weather && (
                  <>
                    <Text style={styles.sectionTitle}>En ce moment sur la parcelle</Text>
                    {renderRows([
                      { label: 'Température', value: `${agroData.weather.temp} °C` },
                      { label: 'Humidité', value: `${agroData.weather.humidity} %` },
                      { label: 'Vent', value: `${agroData.weather.windSpeed.toFixed(1)} m/s` },
                    ])}
                  </>
                )}

                {displayRecommendations.length > 0 && (
                  <>
                    <Text style={styles.sectionTitle}>Cultures recommandées</Text>
                    {renderRows(
                      displayRecommendations
                        .slice(0, 5)
                        .map((r) => ({ label: r.culture, value: `${r.score}/100` }))
                    )}
                  </>
                )}

                {crops.some((id) => getCropProfit(id)) && (
                  <>
                    <Text style={styles.sectionTitle}>Revenu brut indicatif par hectare</Text>
                    {renderRows(
                      crops.flatMap((id) => {
                        const p = getCropProfit(id);
                        if (!p) return [];
                        const value = p.min === p.max ? formatCfa(p.min) : `${formatCfa(p.min)} à ${formatCfa(p.max)}`;
                        return [{ label: cropName(id), value: p.verified ? value : `${value} (à confirmer)` }];
                      })
                    )}
                    <Text style={styles.footnote}>Détail du calcul et sources : onglet Calendrier.</Text>
                  </>
                )}

                <GrowthChart data={growthData} onPeriodChange={setGrowthPeriod} />
              </>
            )}
          </>
        )}

        {activeTab === 'Analyse' && ready && (
          <AnalysisSection
            idealCrops={idealCrops}
            otherCrops={otherCrops}
            selectedCrops={crops}
            soil={soil}
            annualRainfallMm={climate?.annualRainfall}
            onBuySeeds={handleBuySeeds}
          />
        )}
        {activeTab === 'Notes' && ready && (
          <NotesSection
            idealCrops={idealCrops}
            matchingByCrop={matchingByCrop}
            selectedCrops={crops}
          />
        )}
        {activeTab === 'Calendrier' && (
          <CalendarGuideSection selectedCrops={crops} />
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
        <PressableScale style={styles.pdfButton} onPress={handleExportPdf} disabled={exportingPdf} accessibilityLabel="Exporter en PDF">
          {exportingPdf ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <Text style={styles.pdfText}>PDF</Text>
          )}
        </PressableScale>
        <PressableScale
          style={styles.seedsButton}
          onPress={() => (bestKey ? handleBuySeeds(bestKey) : handleFinish())}
        >
          <Icon name={bestKey ? 'bag' : 'check'} color={colors.white} />
          <Text style={styles.seedsText}>{bestKey ? 'Voir les semences' : 'Terminer'}</Text>
        </PressableScale>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.lg, gap: spacing.md },
  done: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.xs },
  doneText: { fontSize: 16, fontWeight: '600', color: colors.primary },
  offlineBox: { gap: spacing.sm },
  notice: {
    alignSelf: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: colors.tint,
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
  },
  errorBox: {
    gap: spacing.sm,
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.white,
  },
  errorText: { fontSize: 15, color: colors.error, textAlign: 'center' },
  skeletons: { gap: spacing.md },
  skeleton: { borderRadius: radius.xl, backgroundColor: colors.gray[200] },
  verdict: { padding: spacing.lg, borderRadius: radius.xl, backgroundColor: colors.primary },
  verdictCrop: { fontSize: 16, color: '#D5E5DA' },
  verdictLabel: { fontSize: 32, fontWeight: '700', letterSpacing: -0.6, color: colors.white, marginTop: 4 },
  verdictTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,0.22)',
    marginTop: spacing.md,
    overflow: 'hidden',
  },
  verdictFill: { height: 10, borderRadius: 5, backgroundColor: colors.accent },
  verdictNote: { fontSize: 13, color: '#C9DCCF', marginTop: spacing.xs },
  verdictPercent: { fontSize: 15, color: '#D5E5DA', marginTop: spacing.sm },
  warning: {
    padding: spacing.md,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: '#FFF1D6',
    color: '#6B4408',
    fontSize: 14,
    lineHeight: 20,
  },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: colors.text.primary, marginBottom: -spacing.sm },
  card: { paddingHorizontal: spacing.md, borderRadius: radius.lg, backgroundColor: colors.white },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: spacing.md },
  footnote: { fontSize: 13, color: colors.text.secondary, marginTop: -spacing.sm },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.gray[200] },
  rowLabel: { fontSize: 16, color: colors.text.secondary },
  rowValue: { flex: 1, textAlign: 'right', fontSize: 16, fontWeight: '700', color: colors.text.primary },
  footer: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  pdfButton: {
    width: 88,
    minHeight: 56,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pdfText: { fontSize: 16, fontWeight: '700', color: colors.primary },
  seedsButton: {
    flex: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    minHeight: 56,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seedsText: { fontSize: 17, fontWeight: '700', color: colors.white },
});
