// Règles des exploitations, sur l'émulateur : npm run test:rules
import { after, before, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';

let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-senegundo',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});
after(() => env.cleanup());

const as = (uid) => env.authenticatedContext(uid).firestore();
const now = () => serverTimestamp();
const square = [{ lat: 12.68, lng: -7.31 }, { lat: 12.68, lng: -7.3 }, { lat: 12.69, lng: -7.3 }];
const parcel = (uid, extra = {}) => ({
  name: 'Champ Est', areaHa: 2.02, irrigated: false, polygon: square,
  createdBy: uid, createdAt: now(), updatedAt: now(), ...extra,
});

/** Crée l'exploitation et la fiche du propriétaire en une fois, comme le fera l'application. */
function createFarm(uid, farmId) {
  const db = as(uid);
  const batch = writeBatch(db);
  batch.set(doc(db, 'farms', farmId), { name: 'Ferme test', ownerId: uid, createdAt: now(), updatedAt: now() });
  batch.set(doc(db, 'farms', farmId, 'members', uid), { uid, role: 'proprietaire', addedAt: now() });
  return batch.commit();
}

const addMember = (farmId, uid, role) =>
  env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'farms', farmId, 'members', uid), { uid, role }));

beforeEach(async () => {
  await env.clearFirestore();
  await createFarm('awa', 'awa');
  await createFarm('moussa', 'moussa');
  await setDoc(doc(as('awa'), 'farms/awa/parcels/p1'), parcel('awa'));
  await addMember('awa', 'agro', 'agronome');
  await addMember('awa', 'oper', 'operateur');
});

test('le propriétaire retrouve son exploitation et ses parcelles', async () => {
  await assertSucceeds(getDocs(query(collection(as('awa'), 'farms'), where('ownerId', '==', 'awa'))));
  await assertSucceeds(getDocs(collection(as('awa'), 'farms/awa/parcels')));
});

test('personne ne lit ni ne modifie l’exploitation d’un autre', async () => {
  const db = as('moussa');
  await assertFails(getDoc(doc(db, 'farms/awa')));
  await assertFails(getDocs(collection(db, 'farms')));
  await assertFails(getDocs(collection(db, 'farms/awa/parcels')));
  await assertFails(getDoc(doc(db, 'farms/awa/parcels/p1')));
  await assertFails(setDoc(doc(db, 'farms/awa/parcels/p2'), parcel('moussa')));
  await assertFails(deleteDoc(doc(db, 'farms/awa/parcels/p1')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'farms/awa')));
});

test('personne ne s’ajoute à l’exploitation d’un autre ni ne la prend', async () => {
  const db = as('moussa');
  await assertFails(setDoc(doc(db, 'farms/awa/members/moussa'), { uid: 'moussa', role: 'proprietaire', addedAt: now() }));
  await assertFails(createFarm('moussa', 'awa'));
  await assertFails(createFarm('intrus', 'compte-pas-encore-cree'));
  await assertFails(updateDoc(doc(db, 'farms/awa'), { ownerId: 'moussa', updatedAt: now() }));
  await assertFails(updateDoc(doc(as('oper'), 'farms/awa/members/oper'), { role: 'proprietaire' }));
});

test('l’agronome modifie les parcelles mais pas l’exploitation', async () => {
  const db = as('agro');
  await assertSucceeds(updateDoc(doc(db, 'farms/awa/parcels/p1'), { crop: 'mil', updatedAt: now() }));
  await assertSucceeds(setDoc(doc(db, 'farms/awa/parcels/p2'), parcel('agro')));
  await assertFails(deleteDoc(doc(db, 'farms/awa/parcels/p1')));
  await assertFails(updateDoc(doc(db, 'farms/awa'), { name: 'Autre', updatedAt: now() }));
});

test('l’opérateur lit les parcelles sans les modifier', async () => {
  const db = as('oper');
  await assertSucceeds(getDoc(doc(db, 'farms/awa/parcels/p1')));
  await assertFails(updateDoc(doc(db, 'farms/awa/parcels/p1'), { crop: 'mil', updatedAt: now() }));
  await assertFails(setDoc(doc(db, 'farms/awa/parcels/p2'), parcel('oper')));
});

test('une parcelle réduite au point du diagnostic est acceptée', async () => {
  const point = parcel('awa', { polygon: [], center: { lat: 12.68, lng: -7.31 }, source: 'mobile' });
  await assertSucceeds(setDoc(doc(as('awa'), 'farms/awa/parcels/p2'), point));
});

test('les parcelles mal formées sont refusées', async () => {
  const ref = doc(as('awa'), 'farms/awa/parcels/bad');
  for (const extra of [
    { name: '' },
    { areaHa: -1 },
    { polygon: square.slice(0, 2) },
    { polygon: [] },
    { cout: 5000 },
    { createdBy: 'moussa' },
    { createdAt: new Date(2020, 0, 1) },
  ]) {
    await assertFails(setDoc(ref, parcel('awa', extra)));
  }
  // Témoin : sans le défaut, la même parcelle passe
  await assertSucceeds(setDoc(ref, parcel('awa')));
});

test('l’auteur et la date de création ne changent pas', async () => {
  await assertFails(updateDoc(doc(as('awa'), 'farms/awa/parcels/p1'), { createdBy: 'agro', updatedAt: now() }));
});

test('travaux, stock et coûts : ni l’opérateur ni un autre compte', async () => {
  const record = (uid, extra = {}) => ({ list: 'works', json: '{"id":"w1"}', updatedBy: uid, updatedAt: now(), ...extra });
  const path = 'farms/awa/records/works__w1';
  await assertSucceeds(setDoc(doc(as('awa'), path), record('awa')));
  await assertSucceeds(getDocs(collection(as('agro'), 'farms/awa/records')));
  for (const uid of ['oper', 'moussa']) {
    await assertFails(getDoc(doc(as(uid), path)));
    await assertFails(setDoc(doc(as(uid), path), record(uid)));
    await assertFails(deleteDoc(doc(as(uid), path)));
  }
  await assertFails(setDoc(doc(as('awa'), path), record('moussa')));
  await assertFails(setDoc(doc(as('awa'), path), record('awa', { autre: 1 })));
});

test('les rapports suivent les droits de la parcelle', async () => {
  const report = (uid) => ({ createdBy: uid, createdAt: now(), updatedAt: now(), summary: 'sol sableux' });
  await assertSucceeds(setDoc(doc(as('awa'), 'farms/awa/parcels/p1/reports/r1'), report('awa')));
  await assertSucceeds(getDoc(doc(as('oper'), 'farms/awa/parcels/p1/reports/r1')));
  await assertFails(setDoc(doc(as('oper'), 'farms/awa/parcels/p1/reports/r2'), report('oper')));
  await assertFails(getDoc(doc(as('moussa'), 'farms/awa/parcels/p1/reports/r1')));
});
