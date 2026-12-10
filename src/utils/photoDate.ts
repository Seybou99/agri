/** Date de prise de vue des photos de parcelle. */

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** Date EXIF « 2026:12:03 14:05:11 » (heure locale) → millisecondes, ou null si absente ou invalide. */
export function parseExifDate(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(value);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  if (y < 1990 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return new Date(y, mo - 1, d, h, mi, s).getTime();
}

export function formatPhotoDate(time: number): string {
  const d = new Date(time);
  const day = d.getDate() === 1 ? '1er' : String(d.getDate());
  return `${day} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Libellé honnête : sans date de prise de vue, on le dit. */
export function photoDateLabel(takenAt: number | null, addedAt: number): string {
  return takenAt != null ? formatPhotoDate(takenAt) : `Date inconnue, ajoutée le ${formatPhotoDate(addedAt)}`;
}
