/**
 * Efface seulement les données téléchargées que l'app peut retrouver :
 * images satellite et prévisions de pluie gardées pour le hors-ligne.
 * Rapports (fichiers), panier, langue et connexion ne sont pas touchés.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const TEMPORARY_PREFIXES = ['senegundo.ndvi.', 'senegundo.rain.'];
/** Anciens réglages qu'aucun écran ne lit plus */
const OBSOLETE_KEYS = ['@senegundo_settings'];

export async function clearTemporaryData(): Promise<number> {
  const keys = await AsyncStorage.getAllKeys();
  const toRemove = keys.filter(
    (k) => OBSOLETE_KEYS.includes(k) || TEMPORARY_PREFIXES.some((p) => k.startsWith(p))
  );
  if (toRemove.length) await AsyncStorage.multiRemove(toRemove);
  return toRemove.length;
}
