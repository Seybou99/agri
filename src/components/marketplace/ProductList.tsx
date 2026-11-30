/**
 * ProductList - Grille des produits, avec squelette de chargement et « tirer pour actualiser »
 */
import React from 'react';
import { View, Text, StyleSheet, FlatList, RefreshControl } from 'react-native';
import { MarketplaceProduct } from '@models/Product';
import { colors, radius, spacing } from '@theme';
import { ProductCard } from './ProductCard';

interface ProductListProps {
  products: MarketplaceProduct[];
  loading: boolean;
  emptyMessage: string;
  bottomSpace: number;
  onRefresh: () => Promise<void>;
  onAdd: (product: MarketplaceProduct) => void;
}

export const ProductList: React.FC<ProductListProps> = ({
  products,
  loading,
  emptyMessage,
  bottomSpace,
  onRefresh,
  onAdd,
}) => {
  const [refreshing, setRefreshing] = React.useState(false);

  const refresh = async () => {
    setRefreshing(true);
    await onRefresh();
    setRefreshing(false);
  };

  if (loading && products.length === 0) {
    return (
      <View style={styles.skeletonGrid} accessibilityLabel="Chargement des produits">
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={styles.skeleton} />
        ))}
      </View>
    );
  }

  return (
    <FlatList
      data={products}
      keyExtractor={(item) => item.id}
      numColumns={2}
      columnWrapperStyle={styles.row}
      renderItem={({ item }) => <ProductCard product={item} onAdd={onAdd} />}
      contentContainerStyle={[styles.list, { paddingBottom: bottomSpace + spacing.lg }]}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[colors.primary]} />
      }
      ListEmptyComponent={<Text style={styles.empty}>{emptyMessage}</Text>}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
    />
  );
};

const styles = StyleSheet.create({
  list: { padding: spacing.md, gap: spacing.sm },
  row: { justifyContent: 'space-between' },
  skeletonGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.sm,
    padding: spacing.md,
  },
  skeleton: { width: '48.3%', height: 230, borderRadius: radius.lg, backgroundColor: colors.gray[200] },
  empty: {
    fontSize: 16,
    color: colors.text.secondary,
    textAlign: 'center',
    paddingVertical: spacing.xxl,
  },
});
