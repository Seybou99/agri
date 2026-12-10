/**
 * File d'attente des parcelles à envoyer dans l'exploitation en ligne.
 * La parcelle est d'abord gardée sur le téléphone ; elle n'en sort que lorsque le serveur l'a confirmée.
 * Les identifiants sont fixés sur le téléphone : renvoyer la même parcelle ne crée pas de doublon.
 *
 * Le stockage et la base sont passés en paramètre : ce fichier se teste sur l'émulateur (npm run test:rules).
 */
import {
  collection, doc, getDocFromServer, getDocsFromServer, limit, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import type { Firestore } from 'firebase/firestore';
import type { FarmParcel } from '../../models/Farm';

/** Ce que le téléphone sait de la parcelle ; l'auteur et les dates sont ajoutés à l'envoi. */
export type QueuedParcel = Omit<FarmParcel, 'createdBy' | 'createdAt' | 'updatedAt' | 'source'>;

export interface QueuedReport {
  id: string;
  data: Record<string, string | number | string[]>;
}

export interface QueueItem {
  uid: string;
  parcelId: string;
  parcel: QueuedParcel;
  report: QueuedReport;
  farmName: string; // si l'exploitation reste à créer
  queuedAt: number;
}

export interface KeyValue {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

const QUEUE = 'senegundo.cloud.queue.v1';
const SENT = 'senegundo.cloud.sent.v1';
const AUTO = 'senegundo.cloud.auto.v1';
/** Sans réseau, Firestore attend indéfiniment : on abandonne et on réessaiera. */
const TIMEOUT_MS = 15_000;

/** Empreinte courte et stable (FNV-1a). */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** Même champ tracé → même parcelle en ligne. Sans bornes, c'est le lieu qui l'identifie. */
export function cloudParcelId(corners: { lat: number; lng: number }[], placeKey: string): string {
  const source = corners.length >= 3
    ? corners.map((c) => `${c.lat.toFixed(5)},${c.lng.toFixed(5)}`).sort().join(';')
    : placeKey;
  return `m-${hash(source)}`;
}

const key = (i: { uid: string; parcelId: string }) => `${i.uid}/${i.parcelId}`;

async function readList<T>(store: KeyValue, name: string): Promise<T[]> {
  const raw = await store.getItem(name);
  if (!raw) return [];
  const list = JSON.parse(raw);
  return Array.isArray(list) ? list : [];
}

// Les lectures puis écritures de la file passent l'une après l'autre
let chain: Promise<unknown> = Promise.resolve();
function serial<T>(task: () => Promise<T>): Promise<T> {
  const next = chain.then(task, task);
  chain = next.catch(() => {});
  return next;
}

async function add(store: KeyValue, item: QueueItem): Promise<void> {
  const queue = await readList<QueueItem>(store, QUEUE);
  await store.setItem(QUEUE, JSON.stringify([...queue.filter((q) => key(q) !== key(item)), item]));
  const sent = await readList<string>(store, SENT);
  await store.setItem(SENT, JSON.stringify(sent.filter((s) => s !== key(item))));
}

export function enqueue(store: KeyValue, item: QueueItem): Promise<void> {
  return serial(() => add(store, item));
}

/**
 * Envoi automatique : seulement ce qui n'est jamais parti ou a changé sur le téléphone.
 * Rouvrir un rapport n'écrase donc pas les corrections faites sur le site, et n'y recrée pas une parcelle supprimée.
 */
export function enqueueIfChanged(store: KeyValue, item: QueueItem): Promise<boolean> {
  return serial(async () => {
    const mark = `${key(item)}/${item.report.id}=`;
    const entry = mark + hash(JSON.stringify(item.parcel));
    const known = await readList<string>(store, AUTO);
    if (known.includes(entry)) return false;
    await add(store, item);
    await store.setItem(AUTO, JSON.stringify([...known.filter((k) => !k.startsWith(mark)), entry]));
    return true;
  });
}

export type ParcelState = 'none' | 'queued' | 'sent';

export async function parcelState(store: KeyValue, uid: string, parcelId: string): Promise<ParcelState> {
  const wanted = key({ uid, parcelId });
  if ((await readList<QueueItem>(store, QUEUE)).some((q) => key(q) === wanted)) return 'queued';
  return (await readList<string>(store, SENT)).includes(wanted) ? 'sent' : 'none';
}

export async function pendingCount(store: KeyValue, uid: string): Promise<number> {
  return (await readList<QueueItem>(store, QUEUE)).filter((q) => q.uid === uid).length;
}

function markSent(store: KeyValue, item: QueueItem): Promise<void> {
  return serial(async () => {
    const queue = await readList<QueueItem>(store, QUEUE);
    // Une version plus récente mise en file pendant l'envoi reste à envoyer
    const left = queue.filter((q) => key(q) !== key(item) || q.queuedAt !== item.queuedAt);
    await store.setItem(QUEUE, JSON.stringify(left));
    if (left.some((q) => key(q) === key(item))) return;
    const sent = await readList<string>(store, SENT);
    await store.setItem(SENT, JSON.stringify([...sent.filter((s) => s !== key(item)), key(item)]));
  });
}

function within<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error('délai dépassé'), { code: 'unavailable' })), TIMEOUT_MS);
    }),
  ]).finally(() => clearTimeout(timer));
}

/** L'exploitation du compte ; créée sous l'identifiant du compte (comme sur le web) s'il n'en a pas. */
async function farmId(db: Firestore, uid: string, farmName: string): Promise<string> {
  const found = await within(getDocsFromServer(query(collection(db, 'farms'), where('ownerId', '==', uid), limit(1))));
  if (!found.empty) return found.docs[0].id;
  const farm = doc(db, 'farms', uid);
  const batch = writeBatch(db);
  batch.set(farm, { name: farmName, ownerId: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  batch.set(doc(farm, 'members', uid), { uid, role: 'proprietaire', addedAt: serverTimestamp() });
  await within(batch.commit());
  return uid;
}

async function send(db: Firestore, item: QueueItem): Promise<void> {
  const farm = await farmId(db, item.uid, item.farmName);
  const parcel = doc(db, 'farms', farm, 'parcels', item.parcelId);
  const origin = { createdBy: item.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() };

  if ((await within(getDocFromServer(parcel))).exists()) {
    // Nom, culture et notes ont pu être corrigés sur le web : on n'envoie que ce que le terrain mesure
    const { name, locality, crop, notes, ...measured } = item.parcel;
    await within(updateDoc(parcel, { ...measured, updatedAt: serverTimestamp() }));
  } else {
    await within(setDoc(parcel, { ...item.parcel, source: 'mobile', ...origin }));
  }

  const report = doc(parcel, 'reports', item.report.id);
  if (!(await within(getDocFromServer(report))).exists()) {
    await within(setDoc(report, { ...item.report.data, ...origin }));
  }
}

export type FlushResult = 'done' | 'offline' | 'refused';

let running: Promise<FlushResult> | null = null;

/** Cause du dernier échec d'envoi, affichée à l'écran pour pouvoir dépanner à distance. */
export let lastError = '';

/** Envoie ce qui attend pour ce compte. Ce qui échoue reste dans la file. */
export function flush(store: KeyValue, db: Firestore, uid: string): Promise<FlushResult> {
  running ??= (async (): Promise<FlushResult> => {
    let result: FlushResult = 'done';
    lastError = '';
    for (const item of (await readList<QueueItem>(store, QUEUE)).filter((q) => q.uid === uid)) {
      try {
        await send(db, item);
        await markSent(store, item);
      } catch (error) {
        const code = (error as { code?: string }).code;
        lastError = code ?? String((error as Error).message ?? error);
        console.warn('Envoi de la parcelle', error);
        result = code === 'permission-denied' || code === 'invalid-argument' ? 'refused' : 'offline';
        if (result === 'offline') break; // inutile d'essayer les suivantes sans réseau
      }
    }
    return result;
  })().finally(() => {
    running = null;
  });
  return running;
}
