/**
 * « Mon exploitation en ligne » : un champ tracé part tout seul sur le compte de l'agriculteur,
 * pour le retrouver sur le site ; un simple point s'envoie à la demande. Sans réseau, l'envoi attend.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, spacing } from '@theme';
import { Button } from '@components/common/Button';
import { useAuth } from '@contexts/AuthContext';
import { autoSaveParcelOnline, onSync, onlineState, saveParcelOnline, syncError, syncParcels } from '@services/cloud/parcelSync';
import type { QueueItem } from '@services/cloud/parcelQueue';

type CardItem = Omit<QueueItem, 'uid' | 'queuedAt' | 'farmName'>;

const forAccount = (item: CardItem, uid: string, displayName?: string | null): QueueItem => {
  const owner = displayName?.trim();
  return { ...item, uid, farmName: (owner ? `Exploitation de ${owner}` : 'Mon exploitation').slice(0, 80), queuedAt: Date.now() };
};

/** `ready` : le rapport a fini de charger, ses valeurs ne vont plus changer. */
export const CloudParcelCard: React.FC<{ item: CardItem; ready: boolean }> = ({ item, ready }) => {
  const { user } = useAuth();
  const [state, setState] = useState<'none' | 'queued' | 'sent'>('none');
  const [refused, setRefused] = useState(false);

  const reload = useCallback(() => {
    if (user) onlineState(user.uid, item.parcelId).then(setState).catch(() => {});
  }, [user, item.parcelId]);

  useEffect(() => {
    reload();
    return onSync((result) => {
      setRefused(result === 'refused');
      reload();
    });
  }, [reload]);

  const auto = ready && item.parcel.polygon.length >= 3;
  const content = JSON.stringify(item); // l'objet est reconstruit à chaque rendu
  useEffect(() => {
    if (!auto || !user) return;
    autoSaveParcelOnline(forAccount(JSON.parse(content), user.uid, user.displayName))
      .then(reload)
      .catch(() => {});
  }, [auto, content, user, reload]);

  if (!user) {
    return (
      <View style={styles.container}>
        <Text style={styles.text}>Connectez-vous depuis votre profil pour retrouver ce champ sur le site SeneGundo.</Text>
      </View>
    );
  }

  const save = async () => {
    setRefused(false);
    await saveParcelOnline(forAccount(item, user.uid, user.displayName));
    reload();
  };

  return (
    <View style={styles.container}>
      <Text style={styles.text}>
        {state === 'sent'
          ? 'Ce champ est enregistré sur votre compte.'
          : state === 'queued'
            ? refused
              ? 'L’enregistrement en ligne n’est pas encore disponible pour votre compte. Le champ reste sur ce téléphone.'
              : 'En attente d’envoi. Le champ est gardé sur ce téléphone et partira au retour du réseau.'
            : 'Le contour, la culture et le sol de ce champ seront envoyés sur votre compte, pour les retrouver sur le site.'}
      </Text>
      <Text style={styles.detail}>
        Compte : {user.email ?? user.phoneNumber ?? 'sans adresse'}
        {state === 'queued' && syncError() ? `\nCause : ${syncError()}` : ''}
      </Text>
      {state === 'none' && <Button title="Enregistrer ce champ en ligne" onPress={save} />}
      {state === 'queued' && (
        <Button title="Réessayer maintenant" variant="outline" onPress={() => syncParcels(user.uid).catch(() => {})} />
      )}
      {state === 'sent' && <Button title="Envoyer à nouveau" variant="outline" onPress={save} />}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { padding: spacing.md, gap: spacing.sm },
  detail: { fontSize: 13, color: colors.gray[500] },
  text: { fontSize: 15, lineHeight: 22, color: colors.gray[600] },
});
