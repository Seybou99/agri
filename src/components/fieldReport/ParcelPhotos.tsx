/**
 * « Mes photos » : photos datées du champ, prises ou choisies par l'agriculteur.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Image, StyleSheet, Modal, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { colors, radius, spacing } from '@theme';
import { Button } from '@components/common/Button';
import { PressableScale } from '@components/common/PressableScale';
import { addParcelPhoto, deleteParcelPhoto, listParcelPhotos, type ParcelPhoto } from '@services/parcelPhotos';
import { parseExifDate, photoDateLabel } from '@utils/photoDate';

export const ParcelPhotos: React.FC<{ parcelKey: string }> = ({ parcelKey }) => {
  const insets = useSafeAreaInsets();
  const [photos, setPhotos] = useState<ParcelPhoto[]>([]);
  const [saving, setSaving] = useState(false);
  const [opened, setOpened] = useState<ParcelPhoto | null>(null);

  const reload = useCallback(async () => {
    setPhotos(await listParcelPhotos(parcelKey));
  }, [parcelKey]);

  useEffect(() => {
    reload().catch(() => setPhotos([]));
  }, [reload]);

  const add = async (source: 'camera' | 'library') => {
    try {
      if (source === 'camera') {
        const { granted } = await ImagePicker.requestCameraPermissionsAsync();
        if (!granted) {
          Alert.alert('Caméra', 'Autorisez la caméra dans les réglages du téléphone pour photographier votre champ.');
          return;
        }
      }
      // Pas de recadrage : il ferait perdre la date de prise de vue
      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({ quality: 1 })
          : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, exif: true });
      const asset = result.canceled ? undefined : result.assets[0];
      if (!asset?.uri) return;
      const takenAt = source === 'camera' ? Date.now() : parseExifDate(asset.exif?.DateTimeOriginal);
      setSaving(true);
      await addParcelPhoto(parcelKey, asset.uri, takenAt);
      await reload();
    } catch {
      Alert.alert('Photo non enregistrée', 'Réessayez. Vérifiez qu’il reste de la place sur le téléphone.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = (photo: ParcelPhoto) => {
    Alert.alert('Supprimer cette photo ?', 'Elle sera retirée de la parcelle.', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: () => {
          deleteParcelPhoto(photo.id)
            .then(async () => {
              setOpened(null);
              await reload();
            })
            .catch(() => Alert.alert('Suppression impossible', 'Réessayez.'));
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      {photos.length === 0 ? (
        <Text style={styles.hint}>
          Photographiez votre champ de temps en temps, du même endroit : vous verrez comment les cultures changent.
        </Text>
      ) : (
        <View style={styles.grid}>
          {photos.map((photo) => (
            <PressableScale
              key={photo.id}
              style={styles.tile}
              onPress={() => setOpened(photo)}
              accessibilityRole="button"
              accessibilityLabel={`Voir la photo. ${photoDateLabel(photo.takenAt, photo.addedAt)}`}
            >
              <Image source={{ uri: photo.uri }} style={styles.thumb} />
              <Text style={styles.date}>{photoDateLabel(photo.takenAt, photo.addedAt)}</Text>
            </PressableScale>
          ))}
        </View>
      )}

      <Button title="Prendre une photo" onPress={() => add('camera')} loading={saving} />
      <Button title="Choisir dans la galerie" variant="outline" onPress={() => add('library')} disabled={saving} />
      <Text style={styles.note}>Les photos restent sur ce téléphone.</Text>

      <Modal visible={opened != null} animationType="fade" onRequestClose={() => setOpened(null)}>
        {opened && (
          <View style={[styles.viewer, { paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom + spacing.md }]}>
            <Text style={styles.viewerDate}>{photoDateLabel(opened.takenAt, opened.addedAt)}</Text>
            <Image source={{ uri: opened.uri }} style={styles.full} resizeMode="contain" />
            <Button title="Fermer" onPress={() => setOpened(null)} />
            <Button title="Supprimer" variant="outline" onPress={() => confirmDelete(opened)} />
          </View>
        )}
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { padding: spacing.md, gap: spacing.sm },
  hint: { fontSize: 15, lineHeight: 22, color: colors.gray[600] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.md },
  tile: { width: '48%' },
  thumb: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md, backgroundColor: colors.gray[100] },
  date: { marginTop: spacing.xs, fontSize: 13, lineHeight: 18, color: colors.gray[600] },
  note: { fontSize: 13, color: colors.gray[600], textAlign: 'center' },
  viewer: { flex: 1, backgroundColor: colors.white, paddingHorizontal: spacing.md, gap: spacing.sm },
  viewerDate: { fontSize: 17, fontWeight: '700', textAlign: 'center', color: colors.gray[900] },
  full: { flex: 1, width: '100%' },
});
