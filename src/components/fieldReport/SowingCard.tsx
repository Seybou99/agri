/**
 * « A-t-il assez plu pour semer ? » : verdict, explication et pluie jour par jour
 * (14 derniers jours + 7 jours de prévision).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import { colors, radius, spacing } from '@theme';
import { Button } from '@components/common';
import {
  fetchRainData,
  loadCachedRain,
  sowingAdvice,
  todayInBamako,
  type RainData,
  type SowingStatus,
} from '@services/weather/sowingAdvice';

const TONE: Record<SowingStatus, { bg: string; fg: string }> = {
  sow: { bg: '#E3F1E4', fg: colors.success },
  irrigated: { bg: '#E3F1E4', fg: colors.success },
  'false-start': { bg: '#FDF3E1', fg: colors.warning },
  dried: { bg: '#FDF3E1', fg: colors.warning },
  'too-dry': { bg: '#FBE7E7', fg: colors.error },
  'dry-season': { bg: colors.gray[100], fg: colors.text.secondary },
};

const CHART_H = 110;
const RAIN_BLUE = '#2F80C2';

const RainBars: React.FC<{ data: RainData; today: string }> = ({ data, today }) => {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const days = [...data.past.slice(-14), ...data.forecast.slice(0, 7)];
  const top = Math.max(30, ...days.map((d) => d.mm));
  const innerH = CHART_H - 24;
  const slot = width / Math.max(days.length, 1);
  const y = (mm: number) => 6 + innerH - (mm / top) * innerH;
  const todayIdx = days.findIndex((d) => d.date === today);

  return (
    <View onLayout={onLayout} style={{ height: CHART_H }}>
      {width > 0 && (
        <Svg width={width} height={CHART_H}>
          {/* Seuil de la pluie utile */}
          <Line x1={0} x2={width} y1={y(20)} y2={y(20)} stroke={colors.gray[300]} strokeDasharray="3 3" />
          <SvgText x={width - 2} y={y(20) - 3} fontSize={9} fill={colors.text.secondary} textAnchor="end">
            20 mm
          </SvgText>
          {days.map((d, i) => {
            const future = d.date > today;
            const h = Math.max(d.mm > 0 ? 2 : 0, innerH - (y(d.mm) - 6));
            return (
              <Rect
                key={d.date}
                x={i * slot + slot * 0.18}
                y={6 + innerH - h}
                width={slot * 0.64}
                height={h}
                rx={2}
                fill={RAIN_BLUE}
                opacity={future ? 0.4 : 1}
              />
            );
          })}
          <Line x1={0} x2={width} y1={6 + innerH} y2={6 + innerH} stroke={colors.gray[300]} />
          {todayIdx >= 0 && (
            <>
              <Line
                x1={(todayIdx + 1) * slot}
                x2={(todayIdx + 1) * slot}
                y1={4}
                y2={6 + innerH}
                stroke={colors.text.secondary}
                strokeWidth={1}
              />
              <SvgText x={(todayIdx + 1) * slot - 4} y={CHART_H - 4} fontSize={10} fill={colors.text.secondary} textAnchor="end">
                14 derniers jours
              </SvgText>
              <SvgText x={(todayIdx + 1) * slot + 4} y={CHART_H - 4} fontSize={10} fill={colors.text.secondary}>
                Prévision
              </SvgText>
            </>
          )}
        </Svg>
      )}
    </View>
  );
};

export const SowingCard: React.FC<{
  lat: number;
  lng: number;
  irrigated?: boolean;
  /** Accueil : verdict et chiffres, sans le graphique */
  compact?: boolean;
}> = ({ lat, lng, irrigated, compact }) => {
  const [data, setData] = useState<RainData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchRainData(lat, lng));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Météo indisponible');
    } finally {
      setLoading(false);
    }
  }, [lat, lng]);

  useEffect(() => {
    let alive = true;
    loadCachedRain(lat, lng).then((cached) => {
      if (alive && cached) setData((cur) => cur ?? cached);
    });
    load();
    return () => {
      alive = false;
    };
  }, [lat, lng, load]);

  if (!data) {
    return (
      <View style={styles.block}>
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.muted}>Lecture de la pluie récente…</Text>
          </View>
        ) : (
          <>
            <Text style={styles.muted}>{error ?? 'Météo indisponible.'}</Text>
            <Button title="Réessayer" variant="outline" onPress={load} fullWidth />
          </>
        )}
      </View>
    );
  }

  // Données anciennes (hors ligne) : on raisonne au dernier jour connu
  const realToday = todayInBamako();
  const lastKnown = data.past[data.past.length - 1]?.date ?? realToday;
  const today = lastKnown < realToday ? lastKnown : realToday;
  const stale = today !== realToday;
  const advice = sowingAdvice(data, today, lat, irrigated);
  const tone = TONE[advice.status];

  return (
    <View style={[styles.block, compact && styles.blockCompact]}>
      <View style={[styles.verdict, { backgroundColor: tone.bg }]}>
        <Text style={[styles.verdictTitle, { color: tone.fg }]}>{advice.title}</Text>
        <Text style={styles.message}>{advice.message}</Text>
      </View>

      {advice.status !== 'irrigated' && (
        <>
          {!compact && <RainBars data={data} today={today} />}
          <View style={styles.facts}>
            <Fact label="Meilleur cumul (3 j)" value={`${Math.round(advice.best3Mm)} mm`} />
            <Fact
              label="Dernière pluie"
              value={advice.daysSinceRain == null ? '+ de 14 j' : advice.daysSinceRain === 0 ? "aujourd'hui" : `il y a ${advice.daysSinceRain} j`}
            />
            <Fact label="Prévu (7 j)" value={`${Math.round(advice.forecast7Mm)} mm`} />
          </View>
        </>
      )}

      {stale && (
        <Text style={styles.warn}>
          Hors ligne : données du {new Date(data.fetchedAt).toLocaleDateString('fr-FR')}. Reconnectez-vous avant de
          décider.
        </Text>
      )}
      <Text style={styles.source}>
        {compact
          ? 'Pluie estimée (Open-Meteo), pas mesurée au champ.'
          : 'Pluie estimée par modèle météo (Open-Meteo), pas mesurée au champ. Si vous avez un pluviomètre, fiez-vous à lui. Règle : semer après au moins 20 mm en 1 à 3 jours.'}
      </Text>
    </View>
  );
};

const Fact: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <View style={styles.fact}>
    <Text style={styles.factValue}>{value}</Text>
    <Text style={styles.factLabel}>{label}</Text>
  </View>
);

const styles = StyleSheet.create({
  block: { paddingVertical: spacing.md, gap: spacing.sm },
  blockCompact: { paddingVertical: 0 },
  center: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  muted: { fontSize: 14, color: colors.text.secondary },
  verdict: { padding: spacing.md, borderRadius: radius.sm, gap: spacing.xs },
  verdictTitle: { fontSize: 18, fontWeight: '700' },
  message: { fontSize: 15, lineHeight: 21, color: colors.text.primary },
  facts: { flexDirection: 'row', gap: spacing.sm },
  fact: { flex: 1, padding: spacing.sm, borderRadius: radius.sm, backgroundColor: colors.background },
  factValue: { fontSize: 16, fontWeight: '700', color: colors.text.primary },
  factLabel: { fontSize: 12, color: colors.text.secondary, marginTop: 2 },
  warn: { fontSize: 13, color: colors.warning },
  source: { fontSize: 11, lineHeight: 15, color: colors.text.secondary },
});
