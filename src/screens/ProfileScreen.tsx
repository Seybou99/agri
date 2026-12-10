/**
 * ProfileScreen — compte de l'utilisateur, dans le style des réglages iOS :
 * grand titre, ligne d'identité, groupes de lignes simples, valeurs à droite.
 */
import React from 'react';
import { View, Text, StyleSheet, ScrollView, Image, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '@navigation/AppNavigator';
import { useAuth } from '@hooks/useAuth';
import { useCart } from '@contexts/CartContext';
import { useAcademy } from '@contexts/AcademyContext';
import { useMarketplace } from '@contexts/MarketplaceContext';
import { canSellOnMarketplace } from '@constants/marketplaceRoles';
import { USER_ROLE_LABELS } from '@constants/userRoles';
import { colors, radius, spacing } from '@theme';
import { Button, Icon, PressableScale, type IconName } from '@components/common';
import { useLanguage } from '@contexts/LanguageContext';

interface RowProps {
  icon: IconName;
  title: string;
  /** Valeur courte affichée à droite (ex. un nombre) */
  value?: string | number;
  onPress: () => void;
  first?: boolean;
}

const Row: React.FC<RowProps> = ({ icon, title, value, onPress, first }) => (
  <PressableScale style={styles.row} scaleTo={0.98} onPress={onPress} accessibilityLabel={title}>
    <Icon name={icon} size={22} color={colors.primary} />
    <View style={[styles.rowBody, !first && styles.rowDivider]}>
      <Text style={styles.rowTitle} numberOfLines={1}>
        {title}
      </Text>
      {value != null && value !== 0 && value !== '' ? <Text style={styles.rowValue}>{value}</Text> : null}
      <Icon name="chevron" size={18} color={colors.gray[500]} />
    </View>
  </PressableScale>
);

const Group: React.FC<{ label?: string; children: React.ReactNode }> = ({ label, children }) => (
  <View style={styles.group}>
    {label ? <Text style={styles.groupLabel}>{label}</Text> : null}
    <View style={styles.groupCard}>{children}</View>
  </View>
);

export const ProfileScreen: React.FC = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const { userProfile, signOut, isAuthenticated } = useAuth();
  const { totalItems } = useCart();
  const { myPurchases: academyPurchases, mySales: academySales } = useAcademy();
  const { myPurchases: marketPurchases, mySales: marketSales } = useMarketplace();
  const isSeller = canSellOnMarketplace(userProfile?.role);
  const { t, lang } = useLanguage();

  const back = navigation.canGoBack() ? (
    <PressableScale style={styles.back} onPress={() => navigation.goBack()} accessibilityLabel="Retour">
      <Icon name="back" strokeWidth={2.5} />
    </PressableScale>
  ) : null;

  if (!isAuthenticated || !userProfile) {
    return (
      <SafeAreaView style={styles.container}>
        {back}
        <View style={styles.signedOut}>
          <View style={styles.signedOutAvatar}>
            <Icon name="user" size={40} color={colors.primary} strokeWidth={1.5} />
          </View>
          <Text style={styles.signedOutTitle}>{t.profile.notConnected}</Text>
          <Text style={styles.signedOutText}>{t.profile.notConnectedMsg}</Text>
          <View style={styles.signedOutActions}>
            <Button title={t.profile.signIn} onPress={() => navigation.navigate('AuthLogin')} fullWidth />
            <Button
              title={t.profile.createAccount}
              onPress={() => navigation.navigate('AuthRegister')}
              variant="outline"
              fullWidth
            />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const name = userProfile.displayName || 'Utilisateur';
  const initials = name
    .split(' ')
    .map((part: string) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  const role = USER_ROLE_LABELS[userProfile.role] ?? userProfile.role;
  const contact = userProfile.phoneNumber || userProfile.email;

  const handleSignOut = () => {
    Alert.alert(t.profile.signOutConfirmTitle, t.profile.signOutConfirmMsg, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.profile.signOut,
        style: 'destructive',
        onPress: async () => {
          try {
            await signOut();
          } catch (e) {
            console.error(e);
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {back}
        <Text style={styles.largeTitle}>{t.profile.title}</Text>

        <View style={styles.identity}>
          {userProfile.avatarUrl ? (
            <Image source={{ uri: userProfile.avatarUrl }} style={styles.avatar} />
          ) : (
            <View style={styles.avatar}>
              <Text style={styles.initials}>{initials}</Text>
            </View>
          )}
          <View style={styles.flex}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {[role, contact].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </View>

        <Group label={t.profile.sectionAgricultural}>
          <Row first icon="doc" title={t.profile.myReports} onPress={() => navigation.navigate('ParcelHistory')} />
        </Group>

        <Group label={t.profile.sectionMarket}>
          <Row first icon="bag" title={t.profile.myCart} value={totalItems} onPress={() => navigation.navigate('Cart')} />
          <Row
            icon="receipt"
            title={t.profile.myPurchases}
            value={marketPurchases.length}
            onPress={() => navigation.navigate('MarketplaceMyPurchases')}
          />
          {isSeller && (
            <Row
              icon="store"
              title={t.profile.mySales}
              value={marketSales.length}
              onPress={() => navigation.navigate('MarketplaceMySales')}
            />
          )}
        </Group>

        <Group label={t.profile.sectionAcademy}>
          <Row
            first
            icon="book"
            title={t.profile.myGuidesBought}
            value={academyPurchases.length}
            onPress={() => navigation.navigate('AcademyMyPurchases')}
          />
          {isSeller && (
            <Row
              icon="store"
              title={t.profile.myGuidesSold}
              value={academySales.length}
              onPress={() => navigation.navigate('AcademyMySales')}
            />
          )}
        </Group>

        <Group label={t.profile.sectionAccount}>
          <Row first icon="gear" title={t.profile.settings} onPress={() => navigation.navigate('Settings')} />
        </Group>

        <Group>
          <PressableScale style={styles.signOut} scaleTo={0.98} onPress={handleSignOut}>
            <Text style={styles.signOutText}>{t.profile.signOut}</Text>
          </PressableScale>
        </Group>

        <PressableScale style={styles.signOut} scaleTo={0.98} onPress={() => navigation.navigate('DeleteAccount')}>
          <Text style={styles.deleteText}>{lang === 'en' ? 'Delete my account' : 'Supprimer mon compte'}</Text>
        </PressableScale>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  deleteText: { fontSize: 14, color: colors.text.secondary, textDecorationLine: 'underline' },
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.xxl },
  flex: { flex: 1 },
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

  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.white,
    marginBottom: spacing.lg,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.tint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { fontSize: 22, fontWeight: '600', color: colors.primary },
  name: { fontSize: 20, fontWeight: '600', letterSpacing: -0.3, color: colors.text.primary },
  meta: { fontSize: 15, color: colors.text.secondary, marginTop: 2 },

  group: { marginBottom: spacing.lg },
  groupLabel: {
    fontSize: 13,
    color: colors.text.secondary,
    marginLeft: spacing.md,
    marginBottom: spacing.xs,
  },
  groupCard: { borderRadius: radius.md, backgroundColor: colors.white, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingLeft: spacing.md },
  rowBody: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 52,
    paddingRight: spacing.md,
  },
  // Séparateur aligné sur le texte, pas sur l'icône (comme iOS)
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.gray[300] },
  rowTitle: { flex: 1, fontSize: 17, color: colors.text.primary },
  rowValue: { fontSize: 17, color: colors.text.secondary },
  signOut: { minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  signOutText: { fontSize: 17, color: colors.error },

  signedOut: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.sm },
  signedOutAvatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.tint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  signedOutTitle: { fontSize: 22, fontWeight: '700', color: colors.text.primary },
  signedOutText: { fontSize: 16, lineHeight: 22, color: colors.text.secondary, textAlign: 'center' },
  signedOutActions: { width: '100%', gap: spacing.sm, marginTop: spacing.md },
});
