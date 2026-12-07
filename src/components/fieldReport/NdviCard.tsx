/**
 * Suivi satellite du champ tracé : image de verdure, état en mots simples,
 * courbe de la saison comparée à l'an dernier (Sentinel-2, Copernicus).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import { colors, radius, spacing } from '@theme';
import { Button } from '@components/common';
import type { ParcelShape } from '@models/ParcelShape';
import {
  fetchNdvi,
  lastYearAt,
  loadCachedNdvi,
  ndviLabel,
  polyParam,
  recentTrend,
  trendNotice,
  type NdviPoint,
  type NdviReport,
} from '@services/satellite/ndviApi';
import { FieldPhoto } from './FieldPhoto';

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const dayLabel = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};
const fr2 = (n: number) => n.toFixed(2).replace('.', ',');

/** Mêmes couleurs que l'image du serveur */
const LEGEND = ['#A6611A', '#DFC27D', '#F5ECA0', '#A6D96A', '#4CA64C', '#1B5E20'];

/* ---------- Courbe ---------- */

const CHART_H = 150;
const PAD_L = 28;
const PAD_B = 22;

const NdviChart: React.FC<{ current: NdviPoint[]; lastYear: NdviPoint[]; from: string; to: string }> = ({
  current,
  lastYear,
  from,
  to,
}) => {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));

  const t0 = new Date(from).getTime();
  const span = new Date(to).getTime() - t0 || 1;
  const yearMs = 365 * 86400_000;
  const innerW = Math.max(width - PAD_L - 8, 1);
  const innerH = CHART_H - PAD_B - 8;
  const x = (iso: string, shift = 0) => PAD_L + ((new Date(iso).getTime() + shift - t0) / span) * innerW;
  const y = (v: number) => 8 + (1 - Math.max(0, Math.min(v, 1))) * innerH;
  const path = (pts: NdviPoint[], shift = 0) =>
    pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.date, shift).toFixed(1)},${y(p.mean).toFixed(1)}`).join(' ');

  // Un repère par mois
  const ticks = useMemo(() => {
    const out: { iso: string; label: string }[] = [];
    const d = new Date(from);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + 1);
    while (d.getTime() <= new Date(to).getTime()) {
      out.push({ iso: d.toISOString().slice(0, 10), label: MONTHS[d.getUTCMonth()] });
      d.setUTCMonth(d.getUTCMonth() + 1);
    }
    return out;
  }, [from, to]);

  return (
    <View onLayout={onLayout} style={{ height: CHART_H }}>
      {width > 0 && (
        <Svg width={width} height={CHART_H}>
          {[0, 0.2, 0.4, 0.6, 0.8].map((v) => (
            <React.Fragment key={v}>
              <Line x1={PAD_L} x2={width - 8} y1={y(v)} y2={y(v)} stroke={colors.gray[200]} strokeWidth={1} />
              <SvgText x={PAD_L - 6} y={y(v) + 4} fontSize={10} fill={colors.text.secondary} textAnchor="end">
                {v.toFixed(1).replace('.', ',')}
              </SvgText>
            </React.Fragment>
          ))}
          {ticks.map((t) => (
            <SvgText key={t.iso} x={x(t.iso)} y={CHART_H - 6} fontSize={10} fill={colors.text.secondary} textAnchor="middle">
              {t.label}
            </SvgText>
          ))}
          {lastYear.length > 1 && (
            <Path
              d={path(lastYear, yearMs)}
              stroke={colors.gray[400]}
              strokeWidth={2}
              strokeDasharray="4 4"
              fill="none"
            />
          )}
          {current.length > 1 && <Path d={path(current)} stroke={colors.primary} strokeWidth={2.5} fill="none" />}
          {current.map((p) => (
            <Circle key={p.date} cx={x(p.date)} cy={y(p.mean)} r={3} fill={colors.primary} />
          ))}
        </Svg>
      )}
    </View>
  );
};

/* ---------- Carte ---------- */

export const NdviCard: React.FC<{ shape: ParcelShape; irrigated?: boolean }> = ({ shape, irrigated }) => {
  const [mode, setMode] = useState<'green' | 'photo'>('green');
  const [report, setReport] = useState<NdviReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Le même champ peut arriver dans un nouvel objet à chaque rendu : on suit ses bornes
  const fieldKey = polyParam(shape);
  const shapeRef = useRef(shape);
  shapeRef.current = shape;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setReport(await fetchNdvi(shapeRef.current));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Suivi satellite indisponible.');
    } finally {
      setLoading(false);
    }
  }, [fieldKey]);

  useEffect(() => {
    let alive = true;
    loadCachedNdvi(shapeRef.current).then((cached) => {
      if (alive && cached) setReport(cached);
    });
    load();
    return () => {
      alive = false;
    };
  }, [load]);

  const last = report?.current[report.current.length - 1];
  const trend = report ? recentTrend(report.current) : null;
  const before = report && last ? lastYearAt(report.lastYear, last.date) : null;

  if (!report && loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
        <Text style={styles.muted}>Lecture des images satellite…</Text>
      </View>
    );
  }

  if (!report) {
    return (
      <View style={styles.block}>
        <Text style={styles.muted}>{error ?? 'Suivi satellite indisponible.'}</Text>
        <Button title="Réessayer" variant="outline" onPress={load} fullWidth />
      </View>
    );
  }

  if (!last) {
    return (
      <View style={styles.block}>
        <Text style={styles.muted}>
          Aucune image sans nuages sur les 6 derniers mois pour ce champ. Réessayez après quelques jours de ciel
          dégagé.
        </Text>
      </View>
    );
  }

  const state = ndviLabel(last.mean);
  const notice = trendNotice(trend, last.date, irrigated);
  const ageDays = Math.round((Date.now() - new Date(last.date).getTime()) / 86400_000);

  return (
    <View style={styles.block}>
      <View style={styles.switch} accessibilityRole="tablist">
        {(
          [
            ['green', 'Verdure'],
            ['photo', 'Photo'],
          ] as const
        ).map(([key, label]) => (
          <Pressable
            key={key}
            style={[styles.switchItem, mode === key && styles.switchItemOn]}
            onPress={() => setMode(key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === key }}
          >
            <Text style={[styles.switchText, mode === key && styles.switchTextOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {mode === 'photo' && (
        <>
          <FieldPhoto shape={shapeRef.current} />
          <Text style={styles.source}>
            Photo prise d’en haut, date inconnue : elle montre le terrain, pas les cultures d’aujourd’hui. Images ©
            Esri, Maxar, Earthstar Geographics.
          </Text>
        </>
      )}

      {mode === 'green' && report.image && (
        <View style={styles.imageWrap}>
          <Image
            source={{ uri: `data:image/png;base64,${report.image.png}` }}
            style={styles.image}
            resizeMode="contain"
            accessibilityLabel={`Image satellite de la verdure du champ, ${dayLabel(report.image.date)}`}
          />
        </View>
      )}
      {mode === 'green' && (
        <View style={styles.legend}>
          <Text style={styles.legendText}>Sol nu</Text>
          <View style={styles.legendBar}>
            {LEGEND.map((c) => (
              <View key={c} style={[styles.legendStep, { backgroundColor: c }]} />
            ))}
          </View>
          <Text style={styles.legendText}>Dense</Text>
        </View>
      )}

      <View style={styles.stateRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.stateLabel}>{state.label}</Text>
          <Text style={styles.muted}>
            {state.detail} · passage du {dayLabel(last.date)}
            {ageDays > 0 ? ` (il y a ${ageDays} j)` : ''}
          </Text>
        </View>
        <Text style={styles.stateValue}>{fr2(last.mean)}</Text>
      </View>

      {notice && <Text style={notice.tone === 'alert' ? styles.alert : styles.muted}>{notice.text}</Text>}
      {before != null && (
        <Text style={styles.muted}>
          L&apos;an dernier à la même époque : {fr2(before)} ({ndviLabel(before).label.toLowerCase()}).
        </Text>
      )}

      <NdviChart current={report.current} lastYear={report.lastYear} from={report.from} to={report.to} />
      <View style={styles.keyRow}>
        <View style={[styles.keySwatch, { backgroundColor: colors.primary }]} />
        <Text style={styles.legendText}>Cette saison</Text>
        <View style={[styles.keySwatch, styles.keyDashed]} />
        <Text style={styles.legendText}>Année dernière</Text>
      </View>

      {error && <Text style={styles.muted}>Pas de mise à jour ({error}) : dernières données enregistrées.</Text>}
      <Text style={styles.source}>
        {report.current.length} passages sans nuages · pixels de 10 m · {report.source}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  block: { paddingVertical: spacing.md, gap: spacing.sm },
  center: { paddingVertical: spacing.lg, alignItems: 'center', gap: spacing.sm },
  muted: { fontSize: 14, color: colors.text.secondary },
  imageWrap: {
    height: 200,
    borderRadius: radius.sm,
    backgroundColor: colors.background,
    overflow: 'hidden',
    padding: spacing.sm,
  },
  image: { flex: 1 },
  switch: { flexDirection: 'row', padding: 3, borderRadius: radius.sm, backgroundColor: colors.gray[100] },
  switchItem: { flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm - 3 },
  switchItemOn: { backgroundColor: colors.white },
  switchText: { fontSize: 14, color: colors.text.secondary },
  switchTextOn: { color: colors.text.primary, fontWeight: '600' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  legendBar: { flex: 1, flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden' },
  legendStep: { flex: 1 },
  legendText: { fontSize: 12, color: colors.text.secondary },
  stateRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.xs },
  stateLabel: { fontSize: 18, fontWeight: '700', color: colors.text.primary },
  stateValue: { fontSize: 28, fontWeight: '700', letterSpacing: -0.5, color: colors.primary },
  alert: {
    fontSize: 14,
    color: colors.warning,
    backgroundColor: '#FDF3E1',
    padding: spacing.sm,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  keyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  keySwatch: { width: 16, height: 3, borderRadius: 2, marginLeft: spacing.sm },
  keyDashed: { backgroundColor: colors.gray[400] },
  source: { fontSize: 11, color: colors.text.secondary },
});
