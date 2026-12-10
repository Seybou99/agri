/** La file d'attente branchée sur le téléphone : stockage local et base de l'application. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { db } from '@config/firebase';
import * as queue from './parcelQueue';

type Listener = (result: queue.FlushResult) => void;
const listeners = new Set<Listener>();

/** Prévient les écrans après chaque tentative d'envoi. */
export function onSync(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export async function syncParcels(uid: string): Promise<void> {
  if (!db || (await queue.pendingCount(AsyncStorage, uid)) === 0) return;
  const result = await queue.flush(AsyncStorage, db, uid);
  listeners.forEach((l) => l(result));
}

export const saveParcelOnline = async (item: queue.QueueItem) => {
  await queue.enqueue(AsyncStorage, item);
  void syncParcels(item.uid).catch(() => {});
};

export const autoSaveParcelOnline = async (item: queue.QueueItem) => {
  if (await queue.enqueueIfChanged(AsyncStorage, item)) void syncParcels(item.uid).catch(() => {});
};

export const syncError = () => queue.lastError;

export const onlineState = (uid: string, parcelId: string) => queue.parcelState(AsyncStorage, uid, parcelId);
