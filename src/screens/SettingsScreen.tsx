/**
 * Paramètres : même présentation que le Profil (grand titre, groupes de lignes simples).
 * Seuls des réglages qui agissent vraiment sur l'app sont affichés.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import * as Application from 'expo-application';
import { colors, radius, spacing } from '@theme';
import { Icon, PressableScale } from '@components/common';
import { useLanguage } from '@contexts/LanguageContext';
import { LANGUAGES, type LanguageCode } from '../i18n';
import { clearTemporaryData } from '@services/clearTemporaryData';

import { PRIVACY_URL } from '@services/account';

const SUPPORT_EMAIL = 'support@senegundo.com';

const Group: React.FC<{ label?: string; footer?: string; children: React.ReactNode }> = ({
  label,
  footer,
  children,
}) => (
  <View style={styles.group}>
    {label ? <Text style={styles.groupLabel}>{label}</Text> : null}
    <View style={styles.groupCard}>{children}</View>
    {footer ? <Text style={styles.groupFooter}>{footer}</Text> : null}
  </View>
);

export const SettingsScreen: React.FC = () => {
  const navigation = useNavigation();
  const { lang, setLang, t } = useLanguage();
  const [clearing, setClearing] = useState(false);
  const [cleared, setCleared] = useState(false);

  const version = Application.nativeApplicationVersion ?? '—';
  const build = Application.nativeBuildVersion;

  const chooseLanguage = (code: LanguageCode) => {
    if (code !== lang) setLang(code);
  };

  const confirmClear = () => {
    Alert.alert(t.settings.clearCacheConfirmTitle, t.settings.clearCacheConfirmMsg, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.settings.clearCache,
        style: 'destructive',
        onPress: async () => {
          setClearing(true);
          try {
            await clearTemporaryData();
            setCleared(true);
          } finally {
            setClearing(false);
          }
        },
      },
    ]);
  };

  const writeSupport = () => {
    Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`SeneGundo ${version}`)}`).catch(() =>
      Alert.alert(t.settings.contactSupport, SUPPORT_EMAIL)
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <PressableScale style={styles.back} onPress={() => navigation.goBack()} accessibilityLabel="Retour">
          <Icon name="back" strokeWidth={2.5} />
        </PressableScale>
        <Text style={styles.largeTitle}>{t.settings.title}</Text>

        <Group label={t.settings.language}>
          {LANGUAGES.map((l, i) => {
            const selected = l.code === lang;
            return (
              <PressableScale
                key={l.code}
                style={[styles.row, i > 0 && styles.rowDivider]}
                scaleTo={0.99}
                onPress={() => chooseLanguage(l.code)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={l.label === l.labelFr ? l.label : `${l.label}, ${l.labelFr}`}
              >
                <Text style={styles.rowTitle}>{l.label}</Text>
                {l.label !== l.labelFr ? <Text style={styles.rowValue}>{l.labelFr}</Text> : null}
                <View style={styles.check}>
                  {selected ? <Icon name="check" size={20} color={colors.primary} strokeWidth={2.5} /> : null}
                </View>
              </PressableScale>
            );
          })}
        </Group>

        <Group label={t.settings.sectionData} footer={t.settings.clearCacheSub}>
          <PressableScale
            style={styles.row}
            scaleTo={0.99}
            onPress={confirmClear}
            disabled={clearing}
            accessibilityRole="button"
            accessibilityState={{ busy: clearing }}
          >
            <Text style={[styles.rowTitle, styles.action]}>{t.settings.clearCache}</Text>
            {clearing ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : cleared ? (
              <Text style={styles.rowValue}>{t.settings.clearCacheSuccess}</Text>
            ) : null}
          </PressableScale>
        </Group>

        <Group label={t.settings.sectionAbout}>
          <View style={styles.row}>
            <Text style={styles.rowTitle}>{t.settings.appVersion}</Text>
            <Text style={styles.rowValue} selectable>
              {build ? `${version} (${build})` : version}
            </Text>
          </View>
          <PressableScale
            style={[styles.row, styles.rowDivider]}
            scaleTo={0.99}
            onPress={writeSupport}
            accessibilityRole="link"
          >
            <Text style={styles.rowTitle}>{t.settings.contactSupport}</Text>
            <Text style={styles.rowValue} numberOfLines={1}>
              {SUPPORT_EMAIL}
            </Text>
            <Icon name="chevron" size={18} color={colors.gray[500]} />
          </PressableScale>
          <PressableScale
            style={[styles.row, styles.rowDivider]}
            scaleTo={0.99}
            onPress={() => Linking.openURL(PRIVACY_URL)}
            accessibilityRole="link"
          >
            <Text style={styles.rowTitle}>{lang === 'en' ? 'Privacy policy' : 'Politique de confidentialité'}</Text>
            <View style={styles.check}>
              <Icon name="chevron" size={18} color={colors.gray[500]} />
            </View>
          </PressableScale>
        </Group>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.xxl },
  back: {
    width: 44,
    height: 44,
    marginLeft: -spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  largeTitle: {
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.7,
    color: colors.text.primary,
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
  },
  group: { marginBottom: spacing.lg },
  groupLabel: { fontSize: 13, color: colors.text.secondary, marginLeft: spacing.md, marginBottom: spacing.xs },
  groupFooter: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.text.secondary,
    marginHorizontal: spacing.md,
    marginTop: spacing.xs,
  },
  groupCard: { borderRadius: radius.md, backgroundColor: colors.white, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 52,
    marginLeft: spacing.md,
    paddingRight: spacing.md,
  },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.gray[300] },
  rowTitle: { flex: 1, fontSize: 17, color: colors.text.primary },
  rowValue: { fontSize: 17, color: colors.text.secondary, flexShrink: 1 },
  action: { color: colors.primary },
  check: { width: 22, alignItems: 'flex-end' },
});
