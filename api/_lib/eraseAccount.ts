/**
 * Efface tout ce qu'un compte possède. Les commandes passées avec d'autres personnes sont gardées
 * (elles les concernent aussi) mais vidées du nom, de l'adresse et du téléphone du compte.
 * Le compte de connexion part en dernier : en cas d'échec en route, on peut recommencer.
 */
import type { Firestore, Query } from 'firebase-admin/firestore';

export const GONE = 'Compte supprimé';

type Doc = FirebaseFirestore.QueryDocumentSnapshot;

async function each(query: Query, work: (doc: Doc) => Promise<unknown>) {
  const snap = await query.get();
  for (const doc of snap.docs) await work(doc);
}

export async function eraseAccount(db: Firestore, auth: { deleteUser(uid: string): Promise<void> }, uid: string) {
  const mine = (name: string, field: string) => db.collection(name).where(field, '==', uid);

  // Exploitations : parcelles, rapports, membres et registres compris
  await each(mine('farms', 'ownerId'), (farm) => db.recursiveDelete(farm.ref));
  await db.doc(`users/${uid}`).delete();

  // Annonces et guides publiés
  await each(mine('products', 'farmerId'), (d) => d.ref.delete());
  await each(mine('academy_guides', 'sellerId'), async (d) => {
    await db.doc(`academy_guide_content/${d.id}`).delete();
    await d.ref.delete();
  });

  // Achats du compte
  await each(mine('academy_orders', 'buyerId'), (d) => d.ref.delete());
  const noBuyer = { buyerDisplayName: GONE };
  await each(mine('marketplace_orders', 'buyerId'), (d) => d.ref.update({ ...noBuyer, deliveryAddress: '', phoneNumber: '' }));
  await each(mine('marketplace_sales', 'buyerId'), (d) => d.ref.update(noBuyer));

  // Ses ventes : le nom du vendeur disparaît aussi des commandes des acheteurs
  await each(mine('academy_orders', 'sellerId'), (d) => d.ref.update({ sellerDisplayName: GONE }));
  const anonymous = (items: Array<Record<string, unknown>> = []) =>
    items.map((i) => (i.sellerId === uid ? { ...i, sellerDisplayName: GONE } : i));
  await each(mine('marketplace_sales', 'sellerId'), async (d) => {
    await d.ref.update({ sellerDisplayName: GONE, items: anonymous(d.get('items')) });
    const order = db.doc(`marketplace_orders/${d.get('orderId')}`);
    const snap = await order.get();
    if (snap.exists) await order.update({ items: anonymous(snap.get('items')) });
  });

  await auth.deleteUser(uid).catch((e: { code?: string }) => {
    if (e.code !== 'auth/user-not-found') throw e;
  });
}
