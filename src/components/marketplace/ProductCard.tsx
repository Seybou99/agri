/**
 * ProductCard - Carte produit compacte (grille 2 colonnes) avec ajout rapide au panier
 */
import React from 'react';
import { View, Text, StyleSheet, Image } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MarketplaceProduct } from '@models/Product';
import { colors, radius, spacing } from '@theme';
import type { AppNavigationProp } from '@navigation/AppNavigator';
import { Icon } from '@components/common/Icon';
import { PressableScale } from '@components/common/PressableScale';
import { formatPrice } from '@utils/price';

interface ProductCardProps {
  product: MarketplaceProduct;
  onAdd: (product: MarketplaceProduct) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product, onAdd }) => {
  const navigation = useNavigation<AppNavigationProp>();
  const available = product.stockQuantity > 0;

  return (
    <View style={styles.card}>
      <PressableScale
        onPress={() => navigation.navigate('ProductDetail', { productId: product.id })}
        accessibilityLabel={product.productName}
      >
        <View style={styles.imageWrap}>
          {product.images.length > 0 ? (
            <Image source={{ uri: product.images[0] }} style={styles.image} />
          ) : (
            <Icon name="image" size={32} color={colors.gray[500]} />
          )}
          {product.isCertified && <Text style={styles.certified}>Certifié</Text>}
        </View>
        <View style={styles.info}>
          <Text style={styles.name} numberOfLines={2}>
            {product.productName}
          </Text>
          <Text style={styles.location} numberOfLines={1}>
            {product.location.name}
          </Text>
        </View>
      </PressableScale>

      <View style={styles.footer}>
        <View style={styles.priceBox}>
          <Text style={styles.price} numberOfLines={1} adjustsFontSizeToFit>
            {formatPrice(product.price)}
          </Text>
          <Text style={styles.unit} numberOfLines={1}>
            {available ? `/ ${product.unit}` : 'Rupture'}
          </Text>
        </View>
        <PressableScale
          style={[styles.add, !available && styles.addDisabled]}
          scaleTo={0.9}
          disabled={!available}
          onPress={() => onAdd(product)}
          accessibilityLabel={`Ajouter ${product.productName} au panier`}
        >
          <Icon name="plus" color={colors.white} strokeWidth={2.5} />
        </PressableScale>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    width: '48.3%',
    borderRadius: radius.lg,
    backgroundColor: colors.white,
    overflow: 'hidden',
  },
  imageWrap: {
    height: 120,
    backgroundColor: colors.tint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: { width: '100%', height: '100%', resizeMode: 'cover' },
  certified: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: colors.accent,
    color: colors.onAccent,
    fontSize: 12,
    fontWeight: '700',
  },
  info: { padding: spacing.sm, gap: 2 },
  name: { fontSize: 16, fontWeight: '600', lineHeight: 20, minHeight: 40, color: colors.text.primary },
  location: { fontSize: 13, color: colors.text.secondary },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.sm,
  },
  priceBox: { flex: 1 },
  price: { fontSize: 15, fontWeight: '700', color: colors.text.primary },
  unit: { fontSize: 13, color: colors.text.secondary },
  add: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addDisabled: { opacity: 0.35 },
});
