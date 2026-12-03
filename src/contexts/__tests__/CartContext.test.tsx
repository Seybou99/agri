import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CartProvider, useCart } from '../CartContext';
import type { MarketplaceProduct } from '@models/Product';

const product = (id: string, price: number) =>
  ({ id, price, productName: `Produit ${id}`, farmerId: 'vendeur', stockQuantity: 10 }) as MarketplaceProduct;

/** Monte le panier et renvoie une fonction qui lit son état courant */
async function mountCart() {
  let cart!: ReturnType<typeof useCart>;
  const Probe = () => {
    cart = useCart();
    return null;
  };
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <CartProvider>
        <Probe />
      </CartProvider>
    );
  });
  return { get: () => cart, unmount: () => act(() => renderer.unmount()) };
}

describe('panier', () => {
  beforeEach(() => AsyncStorage.clear());

  it('additionne les quantités et calcule le total', async () => {
    const cart = await mountCart();
    await act(async () => {
      cart.get().addToCart(product('a', 1500), 2);
      cart.get().addToCart(product('a', 1500), 1);
      cart.get().addToCart(product('b', 500));
    });
    expect(cart.get().totalItems).toBe(4);
    expect(cart.get().totalAmount).toBe(3 * 1500 + 500);

    await act(async () => cart.get().updateQuantity('a', 0));
    expect(cart.get().items.map((i) => i.product.id)).toEqual(['b']);
  });

  it('retrouve le panier après la fermeture de l’application', async () => {
    const first = await mountCart();
    await act(async () => first.get().addToCart(product('a', 1000), 3));
    first.unmount();

    const second = await mountCart();
    expect(second.get().totalItems).toBe(3);
    expect(second.get().items[0].product.id).toBe('a');
  });

  it('ignore un panier enregistré illisible', async () => {
    await AsyncStorage.setItem('senegundo.cart.v1', '{pas du json');
    const cart = await mountCart();
    expect(cart.get().items).toEqual([]);
  });

  it('vide le panier enregistré après une commande', async () => {
    const first = await mountCart();
    await act(async () => first.get().addToCart(product('a', 1000)));
    await act(async () => first.get().clearCart());
    first.unmount();
    expect((await mountCart()).get().items).toEqual([]);
  });
});
