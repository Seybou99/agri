// File d'attente des parcelles du mobile, contre l'émulateur et les vraies règles.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, disableNetwork, doc, enableNetwork, getDoc, getDocs, updateDoc, serverTimestamp } from 'firebase/firestore';
import { cloudParcelId, enqueue, enqueueIfChanged, flush, parcelState, pendingCount } from '../../src/services/cloud/parcelQueue.ts';

let env;
before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-senegundo', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
});
after(() => env.cleanup());
beforeEach(() => env.clearFirestore());

const phone = () => {
  const values = new Map();
  return { getItem: async (k) => values.get(k) ?? null, setItem: async (k, v) => void values.set(k, v) };
};
const corners = [{ lat: 12.68, lng: -7.31 }, { lat: 12.68, lng: -7.3 }, { lat: 12.69, lng: -7.3 }];
const item = (extra = {}, queuedAt = 1) => ({
  uid: 'awa', parcelId: cloudParcelId(corners, 'loc'), farmName: 'Exploitation de Awa', queuedAt,
  parcel: { name: 'Diouman', locality: 'Diouman', crop: 'mil', areaHa: 2.02, irrigated: false, polygon: corners, ...extra },
  report: { id: 'diag-1', data: { crops: ['mil'], locationName: 'Diouman' } },
});
const parcels = async (db) => (await getDocs(collection(db, 'farms/awa/parcels'))).docs.map((d) => d.data());

test('le même champ garde le même identifiant, quel que soit l’ordre des bornes', () => {
  assert.equal(cloudParcelId(corners, 'a'), cloudParcelId([...corners].reverse(), 'b'));
  assert.notEqual(cloudParcelId([], 'a'), cloudParcelId([], 'b'));
});

test('sans réseau la parcelle attend, puis part une seule fois', async () => {
  const db = env.authenticatedContext('awa').firestore();
  const store = phone();
  await disableNetwork(db);
  await enqueue(store, item());
  assert.equal(await flush(store, db, 'awa'), 'offline');
  assert.equal(await parcelState(store, 'awa', item().parcelId), 'queued');

  await enableNetwork(db);
  assert.equal(await flush(store, db, 'awa'), 'done');
  assert.equal(await parcelState(store, 'awa', item().parcelId), 'sent');
  assert.equal(await pendingCount(store, 'awa'), 0);

  await enqueue(store, item({}, 2));
  assert.equal(await flush(store, db, 'awa'), 'done');
  assert.equal((await parcels(db)).length, 1);
  assert.equal((await getDoc(doc(db, 'farms/awa'))).data().name, 'Exploitation de Awa');
});

test('un nouvel envoi ne remplace pas le nom corrigé sur le web', async () => {
  const db = env.authenticatedContext('awa').firestore();
  const store = phone();
  await enqueue(store, item());
  await flush(store, db, 'awa');
  await updateDoc(doc(db, 'farms/awa/parcels', item().parcelId), { name: 'Champ de la mare', updatedAt: serverTimestamp() });

  await enqueue(store, item({ areaHa: 2.1 }, 2));
  assert.equal(await flush(store, db, 'awa'), 'done');
  const [saved] = await parcels(db);
  assert.equal(saved.name, 'Champ de la mare');
  assert.equal(saved.areaHa, 2.1);
});

test('un envoi refusé reste sur le téléphone ; un autre compte ne l’envoie pas', async () => {
  const db = env.authenticatedContext('awa').firestore();
  const store = phone();
  await enqueue(store, item({ areaHa: -1 }));
  assert.equal(await flush(store, db, 'awa'), 'refused');
  assert.equal(await pendingCount(store, 'awa'), 1);
  assert.equal(await flush(store, env.authenticatedContext('moussa').firestore(), 'moussa'), 'done');
  assert.equal(await pendingCount(store, 'awa'), 1);
});

test('l’envoi automatique ne repart que si le champ ou le rapport a changé', async () => {
  const db = env.authenticatedContext('awa').firestore();
  const store = phone();
  assert.equal(await enqueueIfChanged(store, item()), true);
  await flush(store, db, 'awa');
  await updateDoc(doc(db, 'farms/awa/parcels', item().parcelId), { areaHa: 3, updatedAt: serverTimestamp() });

  // Rapport rouvert sans changement : la correction faite sur le site reste
  assert.equal(await enqueueIfChanged(store, item({}, 2)), false);
  assert.equal(await parcelState(store, 'awa', item().parcelId), 'sent');
  assert.equal((await parcels(db))[0].areaHa, 3);

  assert.equal(await enqueueIfChanged(store, item({ areaHa: 2.1 }, 3)), true);
  await flush(store, db, 'awa');
  assert.equal((await parcels(db))[0].areaHa, 2.1);
  assert.equal(await enqueueIfChanged(store, { ...item({ areaHa: 2.1 }, 4), report: { id: 'diag-2', data: {} } }), true);
});
