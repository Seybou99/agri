/**
 * Commandes du Marché et achats de guides, enregistrés par le serveur :
 * les prix et le stock viennent de Firebase, jamais du téléphone.
 * Sans paiement en ligne, une commande payante reste « en attente de paiement ».
 */
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdmin, HttpError, requireUser } from './firebaseAdmin';

const PAYMENT_METHODS = ['mobile_money', 'bank_transfer', 'cash_on_delivery'];
const MAX_LINES = 50;

function text(value: unknown, max: number): string {
  return String(value ?? '').trim().slice(0, max);
}

async function run(res: VercelResponse, work: () => Promise<unknown>) {
  try {
    res.status(200).json(await work());
  } catch (e) {
    if (e instanceof HttpError) {
      res.status(e.status).json({ error: e.message });
      return;
    }
    console.error('orders:', e);
    res.status(500).json({ error: 'Erreur serveur, réessayez plus tard.' });
  }
}

/** POST /api/v1/orders — { items: [{ productId, quantity }], paymentMethod, deliveryAddress, phoneNumber? } */
export async function handleMarketplaceOrder(req: VercelRequest, res: VercelResponse) {
  const admin = getAdmin();
  if (!admin) {
    res.status(503).json({ error: 'Commandes indisponibles : serveur non configuré.' });
    return;
  }
  await run(res, async () => {
    const user = await requireUser(req, admin);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const paymentMethod = text(body.paymentMethod, 40);
    const deliveryAddress = text(body.deliveryAddress, 500);
    const phoneNumber = text(body.phoneNumber, 30);

    if (!rawItems.length || rawItems.length > MAX_LINES) throw new HttpError(400, 'Panier vide ou trop grand.');
    if (!PAYMENT_METHODS.includes(paymentMethod)) throw new HttpError(400, 'Moyen de paiement inconnu.');
    if (!deliveryAddress) throw new HttpError(400, 'Indiquez une adresse de livraison.');
    if (paymentMethod === 'mobile_money' && !phoneNumber) throw new HttpError(400, 'Indiquez votre numéro Mobile Money.');

    // Même produit plusieurs fois : on additionne
    const wanted = new Map<string, number>();
    for (const item of rawItems as Array<Record<string, unknown>>) {
      const id = text(item.productId, 128);
      const qty = Math.floor(Number(item.quantity));
      if (!id || !Number.isFinite(qty) || qty < 1 || qty > 10000) throw new HttpError(400, 'Quantité invalide.');
      wanted.set(id, (wanted.get(id) ?? 0) + qty);
    }

    const profile = await admin.db.doc(`users/${user.uid}`).get();
    const buyerDisplayName = text(profile.get('displayName') ?? user.name ?? 'Client', 100);

    return admin.db.runTransaction(async (tx) => {
      const refs = [...wanted.keys()].map((id) => admin.db.doc(`products/${id}`));
      const snaps = await tx.getAll(...refs);
      const lines = snaps.map((snap) => {
        if (!snap.exists) throw new HttpError(409, 'Un produit du panier n’est plus en vente.');
        const quantity = wanted.get(snap.id) as number;
        const price = Number(snap.get('price'));
        const stock = Number(snap.get('stockQuantity') ?? 0);
        const productName = String(snap.get('productName') ?? '');
        if (!Number.isFinite(price) || price < 0) throw new HttpError(409, `Prix invalide pour ${productName}.`);
        if (quantity > stock) throw new HttpError(409, `Stock insuffisant pour ${productName} (reste ${stock}).`);
        if (snap.get('farmerId') === user.uid) throw new HttpError(400, 'Vous ne pouvez pas acheter votre propre produit.');
        return {
          ref: snap.ref,
          stock,
          line: {
            productId: snap.id,
            productName,
            sellerId: String(snap.get('farmerId') ?? ''),
            sellerDisplayName: String(snap.get('farmerDisplayName') ?? 'Vendeur'),
            quantity,
            unitPrice: price,
            lineTotal: price * quantity,
          },
        };
      });

      const items = lines.map((l) => l.line);
      const totalAmount = items.reduce((s, l) => s + l.lineTotal, 0);
      const orderRef = admin.db.collection('marketplace_orders').doc();
      const order = {
        buyerId: user.uid,
        buyerDisplayName,
        items,
        totalAmount,
        paymentMethod,
        deliveryAddress,
        phoneNumber,
        status: 'pending',
        createdAt: FieldValue.serverTimestamp(),
      };
      tx.set(orderRef, order);

      const bySeller = new Map<string, typeof items>();
      for (const l of items) bySeller.set(l.sellerId, [...(bySeller.get(l.sellerId) ?? []), l]);
      for (const [sellerId, sellerLines] of bySeller) {
        tx.set(admin.db.collection('marketplace_sales').doc(), {
          orderId: orderRef.id,
          buyerId: user.uid,
          buyerDisplayName,
          sellerId,
          sellerDisplayName: sellerLines[0].sellerDisplayName,
          items: sellerLines,
          totalAmount: sellerLines.reduce((s, l) => s + l.lineTotal, 0),
          status: 'pending',
          createdAt: FieldValue.serverTimestamp(),
        });
      }
      for (const l of lines) tx.update(l.ref, { stockQuantity: l.stock - l.line.quantity });

      return { id: orderRef.id, ...order, createdAt: new Date().toISOString() };
    });
  });
}

/** POST /api/v1/academy-orders — { guideId } */
export async function handleAcademyOrder(req: VercelRequest, res: VercelResponse) {
  const admin = getAdmin();
  if (!admin) {
    res.status(503).json({ error: 'Achats indisponibles : serveur non configuré.' });
    return;
  }
  await run(res, async () => {
    const user = await requireUser(req, admin);
    const guideId = text((req.body ?? {}).guideId, 128);
    if (!guideId) throw new HttpError(400, 'Guide manquant.');

    const guide = await admin.db.doc(`academy_guides/${guideId}`).get();
    if (!guide.exists) throw new HttpError(404, 'Guide introuvable.');
    if (guide.get('sellerId') === user.uid) throw new HttpError(400, 'Vous ne pouvez pas acheter votre propre guide.');

    const isFree = Boolean(guide.get('isFree'));
    // Identifiant fixe : les règles Firebase vérifient l'accès au contenu avec ce document
    const orderRef = admin.db.doc(`academy_orders/${user.uid}_${guideId}`);
    const existing = await orderRef.get();
    if (existing.exists && existing.get('status') === 'completed') {
      throw new HttpError(409, 'Vous possédez déjà ce guide.');
    }

    const profile = await admin.db.doc(`users/${user.uid}`).get();
    const order = {
      buyerId: user.uid,
      buyerDisplayName: text(profile.get('displayName') ?? user.name ?? 'Acheteur', 100),
      sellerId: String(guide.get('sellerId') ?? ''),
      sellerDisplayName: String(guide.get('sellerDisplayName') ?? ''),
      guideId,
      guideTitle: String(guide.get('title') ?? ''),
      amount: isFree ? 0 : Number(guide.get('price') ?? 0),
      isFree,
      // Gratuit : accès immédiat. Payant : accès quand le paiement sera confirmé.
      status: isFree ? 'completed' : 'pending',
      createdAt: FieldValue.serverTimestamp(),
    };
    await orderRef.set(order);
    return { id: orderRef.id, ...order, createdAt: new Date().toISOString() };
  });
}
