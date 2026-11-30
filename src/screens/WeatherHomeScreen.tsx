/**
 * WeatherHomeScreen — Météo agricole, design cohérent avec l'app
 */
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import * as Location from 'expo-location';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, spacing } from '@theme';
import { Button, Icon, PressableScale, ScreenHeader, weatherIconName } from '@components/common';
import { useAuth } from '@hooks/useAuth';
import {
  fetchCurrentWeather,
  fetchHourlyForecast,
  fetch7DayForecast,
  fetchAirQuality,
} from '@services/weather/weatherService';
import type { CurrentWeather, HourlyForecast, DailyForecast, AirQuality } from '../types/weather';
import type { AppNavigationProp, RootStackParamList } from '@navigation/AppNavigator';

type WeatherHomeRouteProp = RouteProp<RootStackParamList, 'WeatherHome'>;

// ── Utilitaires ───────────────────────────────────────────────────────────────

const aqiColor = (level: AirQuality['level']) => {
  switch (level) {
    case 'good':               return '#2E7D32';
    case 'moderate':           return '#7A8B1E';
    case 'unhealthy-sensitive':return '#B7791F';
    case 'unhealthy':          return '#D84315';
    case 'hazardous':          return '#8E1B1B';
    default:                   return colors.primary;
  }
};

const aqiLabel = (level: AirQuality['level']) => {
  switch (level) {
    case 'good':               return 'Bonne';
    case 'moderate':           return 'Correcte';
    case 'unhealthy-sensitive':return 'Moyenne';
    case 'unhealthy':          return 'Mauvaise';
    case 'hazardous':          return 'Très mauvaise';
    default:                   return '—';
  }
};

const Stat: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <View style={styles.stat}>
    <Text style={styles.statVal} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    <Text style={styles.statLbl}>{label}</Text>
  </View>
);

// ── Composant principal ───────────────────────────────────────────────────────

export const WeatherHomeScreen: React.FC = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const route      = useRoute<WeatherHomeRouteProp>();
  const { userProfile } = useAuth();

  const { lat, lng, locationName } = route.params || {};

  const [loc, setLoc] = useState({ lat: lat || 12.6392, lng: lng || -8.0029, name: locationName || 'Bamako' });
  const [weather,  setWeather]  = useState<CurrentWeather | null>(null);
  const [hourly,   setHourly]   = useState<HourlyForecast[]>([]);
  const [daily,    setDaily]    = useState<DailyForecast[]>([]);
  const [airQ,     setAirQ]     = useState<AirQuality | null>(null);
  const [loading,  setLoading]  = useState(true);
  const [refresh,  setRefresh]  = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null); // index du jour dépliable

  // Localisation auto si pas de params
  useEffect(() => {
    if (lat && lng) { setLoc({ lat, lng, name: locationName || 'Position' }); return; }
    if (userProfile?.location) {
      setLoc({ lat: userProfile.location.lat, lng: userProfile.location.lng, name: 'Ma zone' });
      return;
    }
    Location.requestForegroundPermissionsAsync().then(({ status }) => {
      if (status !== 'granted') return;
      Location.getCurrentPositionAsync({}).then((p) => {
        setLoc({ lat: p.coords.latitude, lng: p.coords.longitude, name: 'Position actuelle' });
      }).catch(() => {});
    }).catch(() => {});
  }, [lat, lng, locationName, userProfile]);

  const load = useCallback(async () => {
    try {
      const [w, h, d, a] = await Promise.all([
        fetchCurrentWeather(loc.lat, loc.lng),
        fetchHourlyForecast(loc.lat, loc.lng),
        fetch7DayForecast(loc.lat, loc.lng),
        fetchAirQuality(loc.lat, loc.lng),
      ]);
      // En cas d'échec, les dernières données réelles restent affichées
      if (w) setWeather(w);
      if (h.length) setHourly(h);
      if (d.length) setDaily(d);
      if (a) setAirQ(a);
    } catch {}
  }, [loc]);

  const retry = useCallback(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  useEffect(() => {
    // Nouveau lieu : ne pas garder la météo de l'ancien
    setWeather(null);
    setHourly([]);
    setDaily([]);
    setAirQ(null);
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefresh(true);
    await load();
    setRefresh(false);
  }, [load]);

  // ── Rendu ──────────────────────────────────────────────────────────────────

  return (
    <SafeAreaView style={styles.root}>
      <ScreenHeader onBack={() => navigation.goBack()} title={loc.name.split(',')[0]} />

      {/* Squelette au premier chargement seulement : ensuite l'ancienne météo reste affichée */}
      {loading && !weather ? (
        <View style={styles.skeletons} accessibilityLabel="Chargement de la météo">
          <View style={[styles.skeleton, { height: 220 }]} />
          <View style={[styles.skeleton, { height: 100 }]} />
          <View style={[styles.skeleton, { height: 220 }]} />
        </View>
      ) : !weather ? (
        <View style={styles.unavailable}>
          <Icon name="cloud" size={56} color={colors.text.secondary} />
          <Text style={styles.unavailableText}>La météo n'a pas pu être chargée.</Text>
          <Button title="Réessayer" onPress={retry} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refresh} onRefresh={onRefresh} colors={[colors.primary]} />}
        >
          <View style={styles.now}>
            <View style={styles.nowTop}>
              <View style={styles.flex}>
                <Text style={styles.nowTemp}>{weather.temp}°</Text>
                <Text style={styles.nowDesc}>{weather.description}</Text>
                <Text style={styles.nowFeels}>Ressenti {weather.feelsLike}°</Text>
              </View>
              <Icon name={weatherIconName(weather.icon)} size={88} color={colors.accent} strokeWidth={1.5} />
            </View>
            <View style={styles.stats}>
              <Stat label="Vent" value={`${weather.windSpeed} km/h`} />
              <Stat label="Humidité" value={`${weather.humidity} %`} />
              <Stat label="Visibilité" value={`${weather.visibility} km`} />
            </View>
          </View>

          {hourly.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Prochaines 24 heures</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hourlyRow}>
                {hourly.map((h, i) => (
                  <View key={i} style={styles.hour}>
                    <Text style={styles.hourTime}>{h.time}</Text>
                    <Icon name={weatherIconName(h.icon)} size={28} color={colors.warning} />
                    <Text style={styles.hourTemp}>{h.temp}°</Text>
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          {daily.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Les prochains jours</Text>
              <View style={styles.card}>
                {daily.map((d, i) => (
                  <View key={i} style={i > 0 && styles.dayBorder}>
                    <PressableScale
                      style={styles.dayRow}
                      scaleTo={0.98}
                      onPress={() => setExpanded(expanded === i ? null : i)}
                      accessibilityState={{ expanded: expanded === i }}
                    >
                      <Text style={styles.dayName} numberOfLines={1}>{d.day}</Text>
                      <Icon name={weatherIconName(d.icon)} size={26} color={colors.warning} />
                      <Text style={styles.dayTemps}>
                        <Text style={styles.dayMax}>{d.tempMax}°</Text>  {d.tempMin}°
                      </Text>
                      <Icon name={expanded === i ? 'close' : 'down'} size={18} color={colors.text.secondary} />
                    </PressableScale>

                    {expanded === i && (
                      <View style={styles.dayDetail}>
                        <Text style={styles.dayDesc}>{d.description}</Text>
                        <View style={styles.stats}>
                          <Stat label="Vent" value={`${d.windSpeed} km/h`} />
                          <Stat label="Humidité" value={`${d.humidity} %`} />
                          <Stat label="Visibilité" value={`${d.visibility} km`} />
                        </View>
                      </View>
                    )}
                  </View>
                ))}
              </View>
            </View>
          )}

          {airQ && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Qualité de l'air</Text>
              <View style={[styles.card, styles.aqiCard]}>
                <View style={[styles.aqiCircle, { borderColor: aqiColor(airQ.level) }]}>
                  <Text style={styles.aqiScore}>{airQ.score}/5</Text>
                </View>
                <View style={styles.flex}>
                  <Text style={styles.aqiTitle}>{aqiLabel(airQ.level)}</Text>
                  <Text style={styles.aqiText}>{airQ.description}</Text>
                  <Text style={styles.aqiText}>
                    {airQ.mainPollutant} · {airQ.concentration}
                  </Text>
                </View>
              </View>
            </View>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

// ── Styles ────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl, gap: spacing.lg },
  skeletons: { paddingHorizontal: spacing.md, gap: spacing.md },
  skeleton: { borderRadius: radius.xl, backgroundColor: colors.gray[200] },
  unavailable: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
  unavailableText: { fontSize: 16, color: colors.text.secondary, textAlign: 'center' },

  now: { padding: spacing.lg, borderRadius: radius.xl, backgroundColor: colors.primary, gap: spacing.md },
  nowTop: { flexDirection: 'row', alignItems: 'center' },
  nowTemp: { fontSize: 64, fontWeight: '700', letterSpacing: -2, color: colors.white },
  nowDesc: { fontSize: 18, fontWeight: '600', color: colors.white, textTransform: 'capitalize' },
  nowFeels: { fontSize: 15, color: '#D5E5DA' },

  stats: { flexDirection: 'row', gap: spacing.sm },
  stat: { flex: 1, alignItems: 'center', padding: spacing.sm, borderRadius: radius.sm, backgroundColor: colors.white },
  statVal: { fontSize: 15, fontWeight: '700', color: colors.text.primary },
  statLbl: { fontSize: 12, color: colors.text.secondary },

  section: { gap: spacing.sm },
  sectionTitle: { fontSize: 20, fontWeight: '700', color: colors.text.primary },
  card: { borderRadius: radius.lg, backgroundColor: colors.white, overflow: 'hidden' },

  hourlyRow: { gap: spacing.sm },
  hour: {
    width: 76,
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.white,
  },
  hourTime: { fontSize: 13, color: colors.text.secondary },
  hourTemp: { fontSize: 17, fontWeight: '700', color: colors.text.primary },

  dayBorder: { borderTopWidth: 1, borderTopColor: colors.gray[200] },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingHorizontal: spacing.md },
  dayName: { flex: 1, fontSize: 16, fontWeight: '600', color: colors.text.primary },
  dayTemps: { fontSize: 15, color: colors.text.secondary },
  dayMax: { fontSize: 17, fontWeight: '700', color: colors.text.primary },
  dayDetail: { gap: spacing.sm, padding: spacing.md, backgroundColor: colors.tint },
  dayDesc: { fontSize: 15, color: colors.text.primary, textTransform: 'capitalize' },

  aqiCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  aqiCircle: { width: 68, height: 68, borderRadius: 34, borderWidth: 5, alignItems: 'center', justifyContent: 'center' },
  aqiScore: { fontSize: 20, fontWeight: '700', color: colors.text.primary },
  aqiTitle: { fontSize: 17, fontWeight: '700', color: colors.text.primary },
  aqiText: { fontSize: 13, lineHeight: 18, color: colors.text.secondary },
});
