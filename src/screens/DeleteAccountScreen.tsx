/** Supprimer mon compte : ce qui sera effacé, puis une confirmation. */
import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '@navigation/AppNavigator';
import { useAuth } from '@hooks/useAuth';
import { useLanguage } from '@contexts/LanguageContext';
import { Button, Icon, PressableScale } from '@components/common';
import { deleteAccount } from '@services/account';
import { colors, radius, spacing } from '@theme';

const TEXT = {
  fr: {
    title: 'Supprimer mon compte',
    intro: 'La suppression est définitive. Seront effacés :',
    items: [
      'votre compte et votre profil',
      'votre exploitation en ligne : parcelles, rapports, cheptel, stock et comptes',
      'vos annonces et vos guides',
      'les rapports et les photos de champs gardés sur ce téléphone',
    ],
    kept: 'Les commandes passées avec d’autres personnes sont conservées, sans votre nom, votre adresse ni votre téléphone.',
    action: 'Supprimer définitivement',
    askTitle: 'Supprimer votre compte ?',
    askMessage: 'Cette action ne peut pas être annulée.',
    cancel: 'Annuler',
    done: 'Votre compte a été supprimé.',
    failed: 'Suppression impossible',
    signOut: 'Me déconnecter',
  },
  en: {
    title: 'Delete my account',
    intro: 'Deletion is permanent. This will be erased:',
    items: [
      'your account and profile',
      'your online farm: fields, reports, livestock, stock and accounts',
      'your listings and guides',
      'the reports and field photos kept on this phone',
    ],
    kept: 'Orders made with other people are kept, without your name, address or phone number.',
    action: 'Delete permanently',
    askTitle: 'Delete your account?',
    askMessage: 'This cannot be undone.',
    cancel: 'Cancel',
    done: 'Your account has been deleted.',
    failed: 'Deletion failed',
    signOut: 'Sign me out',
  },
};

export const DeleteAccountScreen: React.FC = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const { signOut } = useAuth();
  const { lang } = useLanguage();
  const text = lang === 'en' ? TEXT.en : TEXT.fr;
  const [busy, setBusy] = useState(false);

  const leave = async () => {
    await signOut().catch((e) => console.warn(e));
    navigation.navigate('MainTabs', { screen: 'Home' });
  };

  const run = async () => {
    setBusy(true);
    try {
      await deleteAccount();
      await leave();
      Alert.alert(text.done);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      // Le serveur demande une connexion récente : on propose de se déconnecter pour recommencer
      Alert.alert(text.failed, message, [
        { text: text.cancel, style: 'cancel' },
        ...(message.includes('reconnectez-vous') ? [{ text: text.signOut, onPress: leave }] : []),
      ]);
    } finally {
      setBusy(false);
    }
  };

  const confirm = () =>
    Alert.alert(text.askTitle, text.askMessage, [
      { text: text.cancel, style: 'cancel' },
      { text: text.action, style: 'destructive', onPress: run },
    ]);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <PressableScale style={styles.back} onPress={() => navigation.goBack()} accessibilityLabel="Retour">
          <Icon name="back" strokeWidth={2.5} />
        </PressableScale>
        <Text style={styles.title}>{text.title}</Text>
        <Text style={styles.text}>{text.intro}</Text>
        <View style={styles.card}>
          {text.items.map((item) => (
            <Text key={item} style={styles.text}>• {item}</Text>
          ))}
        </View>
        <Text style={styles.note}>{text.kept}</Text>
        <Button title={text.action} onPress={confirm} loading={busy} fullWidth />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.xxl },
  back: { width: 44, height: 44, marginLeft: -spacing.sm, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 30, fontWeight: '700', letterSpacing: -0.6, color: colors.text.primary, marginBottom: spacing.md },
  text: { fontSize: 16, lineHeight: 24, color: colors.text.primary },
  card: { backgroundColor: colors.white, borderRadius: radius.lg, padding: spacing.md, marginVertical: spacing.md, gap: spacing.xs },
  note: { fontSize: 14, lineHeight: 20, color: colors.text.secondary, marginBottom: spacing.lg },
});
