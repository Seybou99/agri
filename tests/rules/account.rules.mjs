// Suppression de compte : tout ce qui est à lui part, ce qui est aux autres reste.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { eraseAccount, GONE } from '../../api/_lib/eraseAccount.ts';

const app = initializeApp({ projectId: 'demo-senegundo' }, 'effacement');
const db = getFirestore(app);
after(() => deleteApp(app));

test('le compte supprimé disparaît, les autres ne bougent pas', async () => {
  const set = (path, data) => db.doc(path).set(data);
  for (const uid of ['moi', 'autre']) {
    await set(`users/${uid}`, { displayName: uid });
    await set(`farms/${uid}`, { ownerId: uid });
    await set(`farms/${uid}/parcels/p1`, { name: 'Champ' });
    await set(`farms/${uid}/parcels/p1/reports/r1`, { a: 1 });
    await set(`farms/${uid}/records/x`, { list: 'people' });
    await set(`products/${uid}`, { farmerId: uid });
  }
  await set('academy_guides/g', { sellerId: 'moi' });
  await set('academy_guide_content/g', { sellerId: 'moi' });
  await set('marketplace_orders/o1', { buyerId: 'moi', buyerDisplayName: 'Moi', deliveryAddress: 'Rue 1', phoneNumber: '70', items: [] });
  await set('marketplace_orders/o2', { buyerId: 'autre', deliveryAddress: 'Rue 2', items: [{ sellerId: 'moi', sellerDisplayName: 'Moi' }] });
  await set('marketplace_sales/s2', { sellerId: 'moi', buyerId: 'autre', orderId: 'o2', sellerDisplayName: 'Moi', items: [{ sellerId: 'moi', sellerDisplayName: 'Moi' }] });

  const removed = [];
  await eraseAccount(db, { deleteUser: async (uid) => void removed.push(uid) }, 'moi');

  const get = async (path) => (await db.doc(path).get()).data();
  for (const path of ['users/moi', 'farms/moi', 'farms/moi/parcels/p1', 'farms/moi/parcels/p1/reports/r1', 'farms/moi/records/x', 'products/moi', 'academy_guides/g', 'academy_guide_content/g']) {
    assert.equal(await get(path), undefined, path);
  }
  for (const path of ['users/autre', 'farms/autre', 'farms/autre/parcels/p1/reports/r1', 'products/autre']) assert.ok(await get(path), path);

  const mine = await get('marketplace_orders/o1');
  assert.deepEqual([mine.buyerDisplayName, mine.deliveryAddress, mine.phoneNumber], [GONE, '', '']);
  const theirs = await get('marketplace_orders/o2');
  assert.deepEqual([theirs.deliveryAddress, theirs.items[0].sellerDisplayName], ['Rue 2', GONE]);
  assert.equal((await get('marketplace_sales/s2')).sellerDisplayName, GONE);
  assert.deepEqual(removed, ['moi']);
});
