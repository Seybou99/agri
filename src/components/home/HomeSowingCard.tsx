/**
 * Accueil : « A-t-il assez plu pour semer ? » pour le champ du dernier rapport
 * (sinon la position du profil). C'est le champ qui compte, pas l'endroit où est le téléphone.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { spacing } from '@theme';
import { classicColors as colors } from '../../theme/classicColors';
import { SowingCard } from '@components/fieldReport/SowingCard';

interface Props {
  place: { lat: number; lng: number; name?: string } | null;
  /** Ouvre le rapport du champ (ou un nouveau diagnostic s'il n'y a pas de champ) */
  onPress: () => void;
}

export const HomeSowingCard: React.FC<Props> = ({ place, onPress }) => (
  <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.85}>
    <View style={styles.head}>
      <Text style={styles.title}>A-t-il assez plu pour semer ?</Text>
      {place?.name ? (
        <Text style={styles.place} numberOfLines={1}>
          {place.name.split(',')[0]}
        </Text>
      ) : null}
    </View>
    {place ? (
      <SowingCard lat={place.lat} lng={place.lng} compact />
    ) : (
      <Text style={styles.empty}>
        Faites un premier diagnostic de votre champ : SeneGundo vous dira ensuite, selon la pluie tombée et
        annoncée, s’il est temps de semer.
      </Text>
    )}
  </TouchableOpacity>
);

const styles = StyleSheet.create({
  card: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    padding: spacing.md,
    gap: spacing.sm,
    backgroundColor: colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  head: { gap: 2 },
  title: { fontSize: 17, fontWeight: '700', color: colors.text.primary },
  place: { fontSize: 13, color: colors.text.secondary },
  empty: { fontSize: 15, lineHeight: 21, color: colors.text.secondary },
});
