/**
 * MarketplaceScreen - Marché SeneGundo
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Alert,
} from 'react-native';
import { useRoute, RouteProp, useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MarketplaceProduct, MarketplaceRayon } from '@models/Product';
import { colors, spacing } from '@theme';
import { Icon, PressableScale, SearchField, Segmented, Toast, type ToastData } from '@components/common';
import { useTabBarSpace } from '@navigation/useTabBarSpace';
import { normalizeSearch } from '@utils/search';
import { triggerHaptic } from '@utils/haptics';
import { ProductList } from '../components/marketplace/ProductList';
import type { TabParamList } from '@navigation/TabNavigator';
import type { BuyerTabParamList } from '@client/navigation/BuyerTabNavigator';
import type { AppNavigationProp } from '@navigation/AppNavigator';
import { useCart } from '@contexts/CartContext';
import { useMarketplace } from '@contexts/MarketplaceContext';
import { useAuth } from '@hooks/useAuth';
import { canSellOnMarketplace } from '@constants/marketplaceRoles';
import { isBuyerApp } from '@config/appVariant';

const RAYONS: { key: MarketplaceRayon; label: string }[] = [
  { key: 'INTRANTS_EQUIPEMENTS', label: 'Intrants' },
  { key: 'PRODUITS_FERME', label: 'Produits frais' },
  { key: 'ELEVAGE', label: 'Élevage' },
];

type MarketplaceRouteProp =
  | RouteProp<TabParamList, 'Marketplace'>
  | RouteProp<BuyerTabParamList, 'Explorer'>;

export const MarketplaceScreen: React.FC = () => {
  const route = useRoute<MarketplaceRouteProp>();
  const navigation = useNavigation<AppNavigationProp>();
  const { items, totalItems, addToCart, updateQuantity } = useCart();
  const { products, loading, refreshProducts } = useMarketplace();
  const tabSpace = useTabBarSpace();
  const [query, setQuery] = useState('');
  const [toast, setToast] = useState<ToastData | null>(null);
  const { userProfile, isAuthenticated } = useAuth();
  const params = route.params as
    | { filterCategory?: string; filterCrop?: string; initialRayon?: MarketplaceRayon }
    | undefined;
  const filterCategory = params?.filterCategory;
  const filterCrop = params?.filterCrop;
  const initialRayon = params?.initialRayon;

  const canAddProduct =
    !isBuyerApp() && isAuthenticated && canSellOnMarketplace(userProfile?.role);

  const [selectedRayon, setSelectedRayon] = useState<MarketplaceRayon>(
    initialRayon ?? (filterCategory === 'Semences' ? 'INTRANTS_EQUIPEMENTS' : 'INTRANTS_EQUIPEMENTS')
  );

  useEffect(() => {
    if (initialRayon) {
      setSelectedRayon(initialRayon);
      return;
    }
    if (filterCategory === 'Semences') {
      setSelectedRayon('INTRANTS_EQUIPEMENTS');
    }
  }, [filterCategory, initialRayon]);

  const filteredProducts = useMemo(() => {
    let list = products.filter((p) => p.rayon === selectedRayon);
    if (filterCategory) {
      list = list.filter((p) => p.category === filterCategory);
    }
    if (filterCrop && filterCategory === 'Semences') {
      list = list.filter((p) =>
        p.productName.toLowerCase().includes(filterCrop.toLowerCase())
      );
    }
    const q = normalizeSearch(query);
    if (q) {
      list = list.filter((p) => normalizeSearch(`${p.productName} ${p.category}`).includes(q));
    }
    return list;
  }, [products, selectedRayon, filterCategory, filterCrop, query]);

  const handleAddToCart = (product: MarketplaceProduct) => {
    const before = items.find((i) => i.product.id === product.id)?.quantity ?? 0;
    if (before >= product.stockQuantity) {
      setToast({ id: Date.now(), message: 'Stock maximum déjà dans le panier' });
      return;
    }
    triggerHaptic();
    addToCart(product, 1);
    setToast({
      id: Date.now(),
      message: 'Ajouté au panier',
      actionLabel: 'Annuler',
      onAction: () => updateQuantity(product.id, before),
    });
  };

  const handleAddProduct = () => {
    if (!isAuthenticated) {
      Alert.alert('Connexion requise', 'Connectez-vous pour publier un produit.', [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Se connecter', onPress: () => navigation.navigate('AuthLogin') },
      ]);
      return;
    }
    if (!canSellOnMarketplace(userProfile?.role)) {
      Alert.alert(
        'Accès réservé',
        'Seuls les agriculteurs et administrateurs peuvent mettre des produits en vente.'
      );
      return;
    }
    navigation.navigate('CreateProduct');
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Text style={styles.title}>Marché</Text>
        {canAddProduct && (
          <PressableScale style={styles.addButton} onPress={handleAddProduct} accessibilityLabel="Ajouter un produit">
            <Icon name="plus" color={colors.white} strokeWidth={2.5} />
          </PressableScale>
        )}
        <PressableScale
          style={styles.cartButton}
          onPress={() => navigation.navigate('Cart')}
          accessibilityLabel={`Voir le panier, ${totalItems} articles`}
        >
          <Icon name="bag" size={22} />
          <Text style={styles.cartCount}>{totalItems > 99 ? '99+' : totalItems}</Text>
        </PressableScale>
      </View>

      <View style={styles.filters}>
        <SearchField value={query} onChangeText={setQuery} placeholder="Chercher un produit" />
        <Segmented options={RAYONS} value={selectedRayon} onChange={setSelectedRayon} />
        {filterCategory ? (
          <PressableScale
            style={styles.filterChip}
            onPress={() => navigation.setParams({ filterCategory: undefined, filterCrop: undefined } as never)}
            accessibilityLabel="Retirer le filtre"
          >
            <Text style={styles.filterText}>
              {filterCategory}
              {filterCrop ? ` : ${filterCrop}` : ''}
            </Text>
            <Icon name="close" size={14} color={colors.primary} strokeWidth={2.5} />
          </PressableScale>
        ) : null}
      </View>

      <ProductList
        products={filteredProducts}
        loading={loading}
        emptyMessage={query ? `Aucun produit pour « ${query} »` : 'Aucun produit dans ce rayon'}
        bottomSpace={tabSpace}
        onRefresh={refreshProducts}
        onAdd={handleAddToCart}
      />

      <Toast toast={toast} onHide={() => setToast(null)} bottom={tabSpace + spacing.sm} />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  title: { flex: 1, fontSize: 30, fontWeight: '700', letterSpacing: -0.6, color: colors.text.primary },
  addButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    height: 48,
    minWidth: 76,
    paddingHorizontal: spacing.md,
    borderRadius: 24,
    backgroundColor: colors.white,
  },
  cartCount: { fontSize: 16, fontWeight: '700', color: colors.text.primary },
  filters: { paddingHorizontal: spacing.md, gap: spacing.sm },
  filterChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: 20,
    backgroundColor: colors.tint,
  },
  filterText: { fontSize: 14, fontWeight: '600', color: colors.primary },
});
