/**
 * Photos datées d'une parcelle, gardées sur ce téléphone (pas envoyées en ligne).
 * On n'enregistre que le nom du fichier : sur iPhone, le chemin du dossier de
 * l'app change à chaque mise à jour.
 */
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';

export interface ParcelPhoto {
  id: string;
  parcelKey: string;
  file: string;
  /** Date de prise de vue, null si la photo ne la contient pas. */
  takenAt: number | null;
  addedAt: number;
  uri: string;
}

type StoredPhoto = Omit<ParcelPhoto, 'uri'>;

function folder(): string {
  if (!FileSystem.documentDirectory) throw new Error('Stockage indisponible sur ce téléphone.');
  return `${FileSystem.documentDirectory}parcel-photos/`;
}

async function readIndex(): Promise<StoredPhoto[]> {
  const path = `${folder()}index.json`;
  const info = await FileSystem.getInfoAsync(path);
  if (!info.exists) return [];
  // Une erreur de lecture remonte : mieux vaut ne rien écrire que d'écraser l'index
  const data = JSON.parse(await FileSystem.readAsStringAsync(path));
  return Array.isArray(data?.photos) ? data.photos : [];
}

async function writeIndex(photos: StoredPhoto[]): Promise<void> {
  await FileSystem.writeAsStringAsync(`${folder()}index.json`, JSON.stringify({ version: 1, photos }));
}

const withUri = (p: StoredPhoto): ParcelPhoto => ({ ...p, uri: `${folder()}${p.file}` });
const sortDate = (p: StoredPhoto) => p.takenAt ?? p.addedAt;

/** Photos de la parcelle, la plus récente d'abord. */
export async function listParcelPhotos(parcelKey: string): Promise<ParcelPhoto[]> {
  const photos = await readIndex();
  return photos
    .filter((p) => p.parcelKey === parcelKey)
    .sort((a, b) => sortDate(b) - sortDate(a))
    .map(withUri);
}

export async function addParcelPhoto(parcelKey: string, sourceUri: string, takenAt: number | null): Promise<void> {
  await FileSystem.makeDirectoryAsync(folder(), { intermediates: true });
  const photos = await readIndex();
  const resized = await ImageManipulator.manipulateAsync(sourceUri, [{ resize: { width: 1280 } }], {
    compress: 0.75,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  const addedAt = Date.now();
  const id = `${addedAt}-${Math.random().toString(36).slice(2, 8)}`;
  const file = `${id}.jpg`;
  await FileSystem.moveAsync({ from: resized.uri, to: `${folder()}${file}` });
  await writeIndex([...photos, { id, parcelKey, file, takenAt, addedAt }]);
}

export async function deleteParcelPhoto(id: string): Promise<void> {
  const photos = await readIndex();
  const target = photos.find((p) => p.id === id);
  if (!target) return;
  await writeIndex(photos.filter((p) => p.id !== id));
  await FileSystem.deleteAsync(`${folder()}${target.file}`, { idempotent: true });
}
