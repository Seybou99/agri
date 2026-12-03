/**
 * @jest-environment node
 *
 * Commandes vérifiées par le serveur : prix et stock viennent de la base, jamais du téléphone.
 * Firebase est remplacé par une petite base en mémoire.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node';

type Doc = Record<string, unknown>;
const db: Record<string, Doc> = {};
let autoId = 0;

function ref(path: string) {
  const id = path.split('/').pop() as string;
  const snap = () => ({
    id,
    ref: ref(path),
    exists: path in db,
    get: (field: string) => db[path]?.[field],
  });
  return {
    id,
    path,
    get: async () => snap(),
    set: async (data: Doc) => {
      db[path] = { ...data };
    },
    _snap: snap,
  };
}

const fakeAdmin = {
  app: {},
  db: {
    doc: (path: string) => ref(path),
    collection: (name: string) => ({ doc: () => ref(`${name}/auto${++autoId}`) }),
    runTransaction: async (work: (tx: unknown) => Promise<unknown>) => {
      const writes: Array<() => void> = [];
      const tx = {
        getAll: async (...refs: Array<ReturnType<typeof ref>>) => refs.map((r) => r._snap()),
        set: (r: ReturnType<typeof ref>, data: Doc) => writes.push(() => (db[r.path] = { ...data })),
        update: (r: ReturnType<typeof ref>, data: Doc) =>
          writes.push(() => (db[r.path] = { ...db[r.path], ...data })),
      };
      const result = await work(tx); // une erreur annule toutes les écritures
      writes.forEach((w) => w());
      return result;
    },
  },
};

jest.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'NOW' } }));
jest.mock('../../api/_lib/firebaseAdmin', () => {
  class HttpError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  }
  return {
    HttpError,
    getAdmin: () => fakeAdmin,
    requireUser: async (req: VercelRequest) => {
      const auth = String(req.headers.authorization ?? '');
      if (!auth.startsWith('Bearer ')) throw new HttpError(401, 'Connectez-vous pour continuer.');
      return { uid: auth.slice(7), name: 'Client test' };
    },
  };
});

import { handleAcademyOrder, handleMarketplaceOrder } from '../../api/_lib/orders';

function call(handler: typeof handleMarketplaceOrder, body: unknown, uid: string | null = 'awa') {
  const req = {
    method: 'POST',
    headers: uid ? { authorization: `Bearer ${uid}` } : {},
    body,
  } as unknown as VercelRequest;
  const out: { status: number; body: Record<string, unknown> } = { status: 0, body: {} };
  const res = {
    status(code: number) {
      out.status = code;
      return this;
    },
    json(data: Record<string, unknown>) {
      out.body = data;
      return this;
    },
  } as unknown as VercelResponse;
  return handler(req, res).then(() => out);
}

const order = (items: unknown, extra: Doc = {}) => ({
  items,
  paymentMethod: 'cash_on_delivery',
  deliveryAddress: 'Kati, quartier Malibougou',
  ...extra,
});

beforeEach(() => {
  for (const k of Object.keys(db)) delete db[k];
  db['products/engrais'] = { productName: 'Engrais NPK', price: 18000, stockQuantity: 5, farmerId: 'moussa' };
  db['products/semences'] = { productName: 'Semences maïs', price: 2500, stockQuantity: 100, farmerId: 'fanta' };
  db['users/awa'] = { displayName: 'Awa' };
  db['academy_guides/gratuit'] = { title: 'Compost', isFree: true, sellerId: 'moussa' };
  db['academy_guides/payant'] = { title: 'Oignon', isFree: false, price: 3000, sellerId: 'moussa' };
});

const written = (prefix: string) => Object.entries(db).filter(([k]) => k.startsWith(prefix));

describe('POST /api/v1/orders', () => {
  it('refuse une commande sans connexion', async () => {
    const r = await call(handleMarketplaceOrder, order([{ productId: 'engrais', quantity: 1 }]), null);
    expect(r.status).toBe(401);
    expect(written('marketplace_orders')).toHaveLength(0);
  });

  it('prend le prix de la base, pas celui envoyé par le téléphone', async () => {
    const r = await call(
      handleMarketplaceOrder,
      order([{ productId: 'engrais', quantity: 2, price: 1 }], { totalAmount: 2 })
    );
    expect(r.status).toBe(200);
    expect(r.body.totalAmount).toBe(36000);
    expect(r.body.status).toBe('pending');
  });

  it('diminue le stock et crée une vente par vendeur', async () => {
    await call(
      handleMarketplaceOrder,
      order([
        { productId: 'engrais', quantity: 2 },
        { productId: 'semences', quantity: 4 },
        { productId: 'engrais', quantity: 1 },
      ])
    );
    expect(db['products/engrais'].stockQuantity).toBe(2);
    expect(db['products/semences'].stockQuantity).toBe(96);
    const sales = written('marketplace_sales').map(([, d]) => d);
    expect(sales.map((s) => s.sellerId).sort()).toEqual(['fanta', 'moussa']);
  });

  it('refuse un stock insuffisant sans rien enregistrer', async () => {
    const r = await call(handleMarketplaceOrder, order([{ productId: 'engrais', quantity: 6 }]));
    expect(r.status).toBe(409);
    expect(db['products/engrais'].stockQuantity).toBe(5);
    expect(written('marketplace_orders')).toHaveLength(0);
  });

  it('refuse d’acheter son propre produit', async () => {
    const r = await call(handleMarketplaceOrder, order([{ productId: 'engrais', quantity: 1 }]), 'moussa');
    expect(r.status).toBe(400);
  });

  it('refuse un produit retiré de la vente', async () => {
    const r = await call(handleMarketplaceOrder, order([{ productId: 'disparu', quantity: 1 }]));
    expect(r.status).toBe(409);
  });

  it.each([
    ['panier vide', order([])],
    ['quantité négative', order([{ productId: 'engrais', quantity: -3 }])],
    ['moyen de paiement inconnu', order([{ productId: 'engrais', quantity: 1 }], { paymentMethod: 'cadeau' })],
    ['adresse manquante', order([{ productId: 'engrais', quantity: 1 }], { deliveryAddress: ' ' })],
    ['Mobile Money sans numéro', order([{ productId: 'engrais', quantity: 1 }], { paymentMethod: 'mobile_money' })],
  ])('refuse : %s', async (_label, body) => {
    const r = await call(handleMarketplaceOrder, body);
    expect(r.status).toBe(400);
    expect(db['products/engrais'].stockQuantity).toBe(5);
  });
});

describe('POST /api/v1/academy-orders', () => {
  it('donne accès tout de suite à un guide gratuit', async () => {
    const r = await call(handleAcademyOrder, { guideId: 'gratuit' });
    expect(r.status).toBe(200);
    expect(db['academy_orders/awa_gratuit'].status).toBe('completed');
  });

  it('laisse un guide payant en attente de paiement, au prix de la base', async () => {
    await call(handleAcademyOrder, { guideId: 'payant', price: 0 });
    expect(db['academy_orders/awa_payant']).toMatchObject({ status: 'pending', amount: 3000 });
  });

  it('refuse un guide déjà acheté, le sien, ou inconnu', async () => {
    await call(handleAcademyOrder, { guideId: 'gratuit' });
    expect((await call(handleAcademyOrder, { guideId: 'gratuit' })).status).toBe(409);
    expect((await call(handleAcademyOrder, { guideId: 'payant' }, 'moussa')).status).toBe(400);
    expect((await call(handleAcademyOrder, { guideId: 'inconnu' })).status).toBe(404);
  });
});
