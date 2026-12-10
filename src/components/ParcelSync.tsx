/** Envoie les parcelles en attente : à l'ouverture, au retour dans l'application, puis chaque minute. */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '@contexts/AuthContext';
import { syncParcels } from '@services/cloud/parcelSync';

export function ParcelSync() {
  const { user } = useAuth();
  const uid = user?.uid;

  useEffect(() => {
    if (!uid) return;
    const run = () => void syncParcels(uid).catch(() => {});
    run();
    const timer = setInterval(run, 60_000);
    const sub = AppState.addEventListener('change', (state) => state === 'active' && run());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [uid]);

  return null;
}
