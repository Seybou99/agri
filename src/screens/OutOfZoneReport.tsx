/**
 * Champ hors de la zone couverte : la météo et les photos restent utiles ; aucun sol, culture
 * ou calendrier du Mali n'est présenté comme valable ici.
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '@navigation/AppNavigator';
import { Button, ScreenHeader } from '@components/common';
import { ParcelPhotos } from '@components/fieldReport/ParcelPhotos';
import { fetchCurrentWeather } from '@services/weather/weatherService';
import { getParcelStableKey } from '@utils/parcelSeason';
import { colors, radius, spacing } from '@theme';

interface Props {
  lat: number;
  lng: number;
  locationName?: string;
}

export const OutOfZoneReport: React.FC<Props> = ({ lat, lng, locationName }) => {
  const navigation = useNavigation<AppNavigationProp>();
  const insets = useSafeAreaInsets();
  // undefined : en cours ; null : indisponible
  const [weather, setWeather] = useState<{ temp: number; description: string } | null>();

  useEffect(() => {
    let cancelled = false;
    fetchCurrentWeather(lat, lng)
      .then((w) => !cancelled && setWeather(w ? { temp: Math.round(w.temp), description: w.description } : null))
      .catch(() => !cancelled && setWeather(null));
    return () => {
      cancelled = true;
    };
  }, [lat, lng]);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ScreenHeader onBack={() => navigation.goBack()} title={locationName?.split(',')[0] ?? 'Ma parcelle'} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.lg }]}>
        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>Zone pas encore couverte</Text>
          <Text style={styles.noticeText}>
            L’analyse du sol, les cultures conseillées et le calendrier sont préparés pour le Mali. Nous ne
            les affichons pas ici, car ils seraient faux pour votre champ.
          </Text>
        </View>

        <Text style={styles.sectionTitle}>Météo en ce moment</Text>
        <View style={styles.card}>
          <Text style={styles.value}>
            {weather === undefined ? 'Chargement…' : weather ? `${weather.temp} °C · ${weather.description}` : 'Indisponible'}
          </Text>
        </View>

        <Text style={styles.sectionTitle}>Mes photos du champ</Text>
        <View style={styles.card}>
          <ParcelPhotos parcelKey={getParcelStableKey(lat, lng, locationName)} />
        </View>

        <Button title="Retour à l’accueil" onPress={() => navigation.navigate('MainTabs', { screen: 'Home' })} fullWidth />
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.md, gap: spacing.md },
  notice: { padding: spacing.md, borderRadius: radius.lg, backgroundColor: '#FFF1D6', gap: spacing.xs },
  noticeTitle: { fontSize: 18, fontWeight: '700', color: '#6B4408' },
  noticeText: { fontSize: 15, lineHeight: 22, color: '#6B4408' },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: colors.text.primary, marginBottom: -spacing.sm },
  card: { padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.white },
  value: { fontSize: 16, color: colors.text.primary },
});
