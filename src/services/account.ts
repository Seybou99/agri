/** Suppression du compte : le serveur efface les données en ligne, puis le téléphone efface les siennes. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { postAsUser } from './authApi';

export const PRIVACY_URL = 'https://senegundo-web.vercel.app/confidentialite';

/** Rapports, photos des champs, panier, file d'envoi et caches. La langue est gardée. */
async function wipeLocalData() {
  const keys = await AsyncStorage.getAllKeys();
  await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith('senegundo.')));
  const dir = FileSystem.documentDirectory;
  if (!dir) return;
  const files = await FileSystem.readDirectoryAsync(dir);
  await Promise.all(
    files
      .filter((f) => f.startsWith('senegundo-') || f === 'parcel-photos')
      .map((f) => FileSystem.deleteAsync(`${dir}${f}`, { idempotent: true }))
  );
}

export async function deleteAccount(): Promise<void> {
  await postAsUser('/api/v1/account/delete', { confirm: true });
  // Le compte n'existe déjà plus : un fichier récalcitrant ne doit pas faire croire à un échec
  await wipeLocalData().catch((e) => console.warn('Effacement local incomplet', e));
}
