import {
  collection,
  getDocs,
  query,
  where,
  orderBy,
  Timestamp,
} from 'firebase/firestore';
import { db } from '@config/firebase';
import { postAsUser } from '@services/authApi';
import type {
  MarketplaceOrder,
  MarketplaceSale,
  MarketplaceOrderLine,
  PlaceMarketplaceOrderInput,
  MarketplaceOrderStatus,
} from '@models/MarketplaceOrder';

const ORDERS = 'marketplace_orders';
const SALES = 'marketplace_sales';

function mapOrder(id: string, data: Record<string, unknown>): MarketplaceOrder {
  const created = data.createdAt as Timestamp | undefined;
  return {
    id,
    buyerId: String(data.buyerId ?? ''),
    buyerDisplayName: String(data.buyerDisplayName ?? ''),
    items: (data.items as MarketplaceOrderLine[]) ?? [],
    totalAmount: Number(data.totalAmount ?? 0),
    paymentMethod: String(data.paymentMethod ?? ''),
    deliveryAddress: String(data.deliveryAddress ?? ''),
    phoneNumber: data.phoneNumber ? String(data.phoneNumber) : undefined,
    status: (data.status as MarketplaceOrderStatus) ?? 'completed',
    createdAt: created?.toDate?.() ?? new Date(),
  };
}

function mapSale(id: string, data: Record<string, unknown>): MarketplaceSale {
  const created = data.createdAt as Timestamp | undefined;
  return {
    id,
    orderId: String(data.orderId ?? ''),
    buyerId: String(data.buyerId ?? ''),
    buyerDisplayName: String(data.buyerDisplayName ?? ''),
    sellerId: String(data.sellerId ?? ''),
    sellerDisplayName: String(data.sellerDisplayName ?? ''),
    items: (data.items as MarketplaceOrderLine[]) ?? [],
    totalAmount: Number(data.totalAmount ?? 0),
    status: (data.status as MarketplaceOrderStatus) ?? 'completed',
    createdAt: created?.toDate?.() ?? new Date(),
  };
}

/** Commande enregistrée par le serveur (prix et stock vérifiés, stock décompté) */
export async function placeMarketplaceOrder(
  input: PlaceMarketplaceOrderInput
): Promise<MarketplaceOrder> {
  const created = await postAsUser<Record<string, unknown>>('/api/v1/orders', input);
  return mapOrder(String(created.id), {
    ...created,
    createdAt: Timestamp.fromDate(new Date(String(created.createdAt))),
  });
}

export async function fetchBuyerMarketplaceOrders(
  buyerId: string
): Promise<MarketplaceOrder[]> {
  if (!db) return [];
  const firestore = db;
  const q = query(
    collection(firestore, ORDERS),
    where('buyerId', '==', buyerId),
    orderBy('createdAt', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => mapOrder(d.id, d.data() as Record<string, unknown>));
}

export async function fetchSellerMarketplaceSales(
  sellerId: string
): Promise<MarketplaceSale[]> {
  if (!db) return [];
  const firestore = db;
  const q = query(
    collection(firestore, SALES),
    where('sellerId', '==', sellerId),
    orderBy('createdAt', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => mapSale(d.id, d.data() as Record<string, unknown>));
}
