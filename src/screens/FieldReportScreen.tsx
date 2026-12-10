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
  ParcelShapeSketch,
  NdviCard,
  SowingCard,
  ParcelPhotos,
  CloudParcelCard,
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
import { OutOfZoneReport } from '@screens/OutOfZoneReport';
import { isCovered } from '@utils/coverage';
import { isDefaultSoilData, type SoilData } from '@services/agronomy/soilService';
import { isDefaultClimateData } from '@services/agronomy/climateService';
import { useRecommendationsFromApi } from '../hooks/useRecommendationsFromApi';
import { getCropProfit, formatCfa } from '@/data/rentabiliteMali';
import { useAgroData } from '../hooks/useAgroData';
import { triggerHaptic } from '@utils/haptics';
import { getParcelStableKey } from '@utils/parcelSeason';
import { cloudParcelId } from '@services/cloud/parcelQueue';
import { getVerdict } from '@utils/verdict';
import * as Print from 'expo-print';
import { buildReportHtml } from '@services/report/reportHtml';
import type { ParcelShape } from '@models/ParcelShape';
import type { MatchingResult } from '@services/agronomy/matchingEngine';
import { phaseMonths } from '@utils/calendarMonths';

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
  parcelShape?: ParcelShape;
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
  const params = useRoute().params as FieldReportParams | undefined;
  // Hors zone, rien du rapport malien n'est calculé, enregistré ni envoyé
  if (params?.lat != null && params.lng != null && !isCovered(params.lat, params.lng)) {
    return <OutOfZoneReport lat={params.lat} lng={params.lng} locationName={params.locationName} />;
  }
  return <FieldReport />;
};

const FieldReport: React.FC = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const route = useRoute();
  const params = route.params as FieldReportParams | undefined;
  const [activeTab, setActiveTab] = useState<ReportTabId>('Résumé');
  const [growthPeriod, setGrowthPeriod] = useState<GrowthPeriod>('Y');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  const lat = params?.lat;
  const lng = params?.lng;
  const crops = params?.crops ?? [];
  // Champ tracé et irrigation : passés à l'ouverture, sinon relus dans le rapport enregistré
  const [cachedShape, setCachedShape] = useState<ParcelShape | undefined>();
  const [cachedIrrigated, setCachedIrrigated] = useState<boolean | undefined>();
  const parcelShape = params?.parcelShape ?? cachedShape;
  const irrigated = params?.irrigated ?? cachedIrrigated ?? false;
  const { soil, climate, matchingByCrop, idealCrops, otherCrops, loading, error, fromCache, cachedAt, staleClimate, refetch } =
    useDiagnosticReport(lat, lng, crops, { parcelId: params?.parcelId, irrigated });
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
      if (cached?.parcelShape) setCachedShape(cached.parcelShape);
      if (cached?.irrigated != null) setCachedIrrigated(cached.irrigated);
    });
  }, [params?.parcelId]);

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
      parcelShape,
      irrigated,
    });
  }, [
    parcelShape,
    irrigated,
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
    if (lat == null || lng == null) {
      Alert.alert('Export PDF', 'Ce rapport n’a pas de localisation.');
      return;
    }
    triggerHaptic();
    setExportingPdf(true);
    try {
      const toReportCrop = (item: { key: string; name: string; result: MatchingResult }) => ({
        ...item,
        chosen: crops.includes(item.key),
        seeds: PLANTS_REQUIREMENTS[item.key]?.seedTypes,
        tips: PLANTS_REQUIREMENTS[item.key]?.practicalTips,
      });
      const chosen = crops
        .filter((key) => matchingByCrop[key])
        .sort((a, b) => matchingByCrop[b].score - matchingByCrop[a].score)
        .map((key) => toReportCrop({ key, name: cropName(key), result: matchingByCrop[key] }));
      const allCultures = CALENDAR_CATEGORIES_MALI.flatMap((c) => c.cultures);

      const html = buildReportHtml({
        generatedAt: new Date(),
        placeName: params?.locationName ?? 'Ma parcelle',
        lat,
        lng,
        surfaceHa: parcel.surfaceHa,
        irrigated,
        parcelShape,
        chosen,
        ranking: [...idealCrops, ...otherCrops].map(toReportCrop),
        soil,
        soilEstimated: soil != null && isDefaultSoilData(soil),
        climate,
        climateEstimated: climate != null && isDefaultClimateData(climate),
        harvest: yieldData.expectedHarvest.replace(/^Récolte /, ''),
        yieldText: yieldData.yieldKgHa,
        profits: crops.flatMap((id) => {
          const profit = getCropProfit(id);
          return profit ? [{ name: cropName(id), profit }] : [];
        }),
        calendars: crops.flatMap((id) => {
          const culture = allCultures.find((c) => c.id === id);
          return culture
            ? [{ name: culture.nom, phases: culture.etapes.map((e) => ({ phase: e.phase, months: phaseMonths(e.debut, e.fin) })) }]
            : [];
        }),
        weatherNow: agroData.available ? agroData.weather : null,
        offlineSince: fromCache ? cachedAt : null,
      });

      // A4 en points (sinon iOS prend le format lettre américain), marges du rapport
      const { uri } = await Print.printToFileAsync({
        html,
        base64: false,
        width: 595,
        height: 842,
        margins: { left: 36, right: 36, top: 40, bottom: 44 },
      });
      // Nom lisible : rapport-senegundo-<lieu>-<date>.pdf
      const slug = (params?.locationName ?? 'parcelle')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .toLowerCase()
        .slice(0, 40);
      const target = `${FileSystem.cacheDirectory}rapport-senegundo-${slug || 'parcelle'}-${new Date().toISOString().slice(0, 10)}.pdf`;
      await FileSystem.deleteAsync(target, { idempotent: true });
      await FileSystem.moveAsync({ from: uri, to: target });

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(target, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Exporter le rapport' });
      } else {
        Alert.alert('PDF généré', `Fichier enregistré : ${target}`);
      }
    } catch (e) {
      Alert.alert('Export PDF', e instanceof Error ? e.message : 'Impossible de générer le PDF.');
    } finally {
      setExportingPdf(false);
    }
  }, [
    lat,
    lng,
    crops,
    matchingByCrop,
    params?.locationName,
    parcel.surfaceHa,
    irrigated,
    parcelShape,
    idealCrops,
    otherCrops,
    soil,
    climate,
    yieldData,
    agroData.available,
    agroData.weather,
    fromCache,
    cachedAt,
  ]);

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

  // Fiche envoyée si l'agriculteur le demande : un sol par défaut n'est pas une mesure, on ne l'envoie pas
  const areaHa = parcelShape?.areaHa ?? params?.surface;
  const onlineItem =
    lat != null && lng != null && params?.parcelId && soil && climate && areaHa && areaHa > 0 && areaHa <= 10000
      ? {
          parcelId: cloudParcelId(parcelShape?.corners ?? [], getParcelStableKey(lat, lng, params.locationName)),
          parcel: {
            name: (params.locationName ?? 'Ma parcelle').slice(0, 80),
            locality: (params.locationName ?? '').slice(0, 120),
            crop: crops[0] ?? '',
            areaHa,
            irrigated,
            polygon: parcelShape?.corners.map(({ lat: a, lng: b }) => ({ lat: a, lng: b })) ?? [],
            center: { lat, lng },
            ...(parcelShape?.plan ? { plan: parcelShape.plan.map(({ x, y }) => ({ x, y })) } : {}),
            ...(parcelShape?.utmZone ? { utmZone: parcelShape.utmZone } : {}),
            ...(isDefaultSoilData(soil)
              ? {}
              : { soil: { texture: soil.texture, ph: soil.ph, organicMatter: null } }), // le mobile mesure le carbone, pas la matière organique
          },
          report: {
            id: params.parcelId,
            data: {
              locationName: params.locationName ?? 'Ma parcelle',
              crops,
              ...(idealCrops[0] ? { topCrop: idealCrops[0].key, aptitudeScore: idealCrops[0].result.score } : {}),
              ...(isDefaultClimateData(climate)
                ? {}
                : { annualRainfall: climate.annualRainfall, averageTemperature: climate.averageTemperature }),
            },
          },
        }
      : null;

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
                    {irrigated ? 'Avec irrigation' : 'Sans irrigation'} · Fiche de culture en attente de validation par un agronome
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

            {lat != null && lng != null && (
              <>
                <Text style={styles.sectionTitle}>A-t-il assez plu pour semer ?</Text>
                <View style={styles.card}>
                  <SowingCard lat={lat} lng={lng} irrigated={irrigated} />
                </View>
              </>
            )}

            <Text style={styles.sectionTitle}>L&apos;essentiel</Text>
            <View style={styles.card}>
              {facts.map((row, i) => (
                <React.Fragment key={row.label}>
                  <View style={[styles.row, i > 0 && styles.rowBorder]}>
                    <Text style={styles.rowLabel}>{row.label}</Text>
                    <Text style={styles.rowValue}>{row.value}</Text>
                  </View>
                  {/* Champ tracé avec les bornes du plan, juste sous la pluie */}
                  {row.label === 'Pluie' && parcelShape && (
                    <View style={[styles.shapeBlock, styles.rowBorder]}>
                      <View style={styles.shapeHead}>
                        <Text style={styles.rowLabel}>Champ tracé</Text>
                        <Text style={styles.shapeMeta}>
                          {String(parcelShape.areaHa).replace('.', ',')} ha · {parcelShape.corners.length} bornes
                        </Text>
                      </View>
                      <ParcelShapeSketch shape={parcelShape} />
                    </View>
                  )}
                </React.Fragment>
              ))}
            </View>

            {/* Suivi satellite : seulement pour un champ tracé avec ses bornes */}
            <Text style={styles.sectionTitle}>Suivi satellite</Text>
            <View style={styles.card}>
              {parcelShape ? (
                <NdviCard shape={parcelShape} irrigated={irrigated} />
              ) : (
                <Text style={styles.ndviHint}>
                  Tracez votre champ avec les bornes du plan (carte → coordonnées X/Y) pour suivre sa verdure par
                  satellite, passage après passage.
                </Text>
              )}
            </View>

            {lat != null && lng != null && (
              <>
                <Text style={styles.sectionTitle}>Mes photos du champ</Text>
                <View style={styles.card}>
                  <ParcelPhotos parcelKey={getParcelStableKey(lat, lng, params?.locationName)} />
                </View>
              </>
            )}

            {onlineItem && (
              <>
                <Text style={styles.sectionTitle}>Mon exploitation en ligne</Text>
                <View style={styles.card}>
                  <CloudParcelCard item={onlineItem} ready={!loading && idealCrops.length > 0} />
                </View>
              </>
            )}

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
  shapeBlock: { paddingVertical: spacing.md, gap: spacing.sm },
  shapeHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  ndviHint: { fontSize: 15, color: colors.text.secondary, paddingVertical: spacing.md, lineHeight: 21 },
  shapeMeta: { fontSize: 16, fontWeight: '700', color: colors.text.primary },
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
