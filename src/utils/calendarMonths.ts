/** Mois couverts par une étape du calendrier cultural. */
import { normalizeSearch } from './search';

export const MONTH_NAMES = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
];

const monthIndex = (name: string) =>
  MONTH_NAMES.findIndex((m) => normalizeSearch(m) === normalizeSearch(name));

/** Index 0–11 des mois actifs ; gère « Toute l'année » et les périodes à cheval sur deux années. */
export function phaseMonths(debut: string, fin: string): number[] {
  if (normalizeSearch(debut).startsWith('toute')) return MONTH_NAMES.map((_, i) => i);
  const start = monthIndex(debut);
  if (start < 0) return [];
  const end = monthIndex(fin);
  const length = end < 0 ? 1 : ((end - start + 12) % 12) + 1;
  return Array.from({ length }, (_, i) => (start + i) % 12);
}
