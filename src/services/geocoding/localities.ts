/**
 * Recherche hors ligne des communes, villages, fractions et quartiers du Mali.
 * Noms : répertoire RGPH5 (INSTAT). Positions : GeoNames et OpenStreetMap, quand elles sont connues.
 */
import { normalizeSearch } from '@utils/search';

export interface Locality {
  id: string;
  name: string;
  commune: string;
  region: string;
  isCommune: boolean;
  /** Position du village (ou du centre de la commune pour une commune) */
  position?: { lat: number; lng: number };
  /** Centre de la commune, quand le village lui-même n'est pas placé */
  communeCentre?: { lat: number; lng: number };
}

type CommuneRow = [string, string, string, number?, number?];
type LocalityRow = [string, number, number?, number?];

interface Entry {
  place: Locality;
  key: string;
  sound: string;
}

const toKey = (text: string) => normalizeSearch(text).replace(/[^a-z0-9]/g, '');

/** Rapproche les orthographes courantes : Ouéléssébougou / Welessebugu, Dioïla / Joila… */
const toSound = (key: string) =>
  key
    .replace(/ou|w/g, 'u')
    .replace(/dj|dy/g, 'j')
    .replace(/gh/g, 'g')
    .replace(/kh|q|c/g, 'k')
    .replace(/y/g, 'i')
    .replace(/(.)\1+/g, '$1');

const point = (lat?: number, lng?: number) =>
  lat != null && lng != null ? { lat, lng } : undefined;

let cache: Entry[] | null = null;

/** Chargé à la première recherche seulement (environ 13 000 entrées). */
function entries(): Entry[] {
  if (cache) return cache;
  const data = require('../../data/localitesMali.json') as {
    communes: CommuneRow[];
    localities: LocalityRow[];
  };
  const make = (place: Locality): Entry => {
    const key = toKey(place.name);
    return { place, key, sound: toSound(key) };
  };
  cache = [
    ...data.communes.map(([name, , region, lat, lng], i) =>
      make({ id: `c${i}`, name, commune: name, region, isCommune: true, position: point(lat, lng) })
    ),
    ...data.localities.map(([name, ci, lat, lng], i) => {
      const [commune, , region, cLat, cLng] = data.communes[ci];
      return make({
        id: `l${i}`,
        name,
        commune,
        region,
        isCommune: false,
        position: point(lat, lng),
        communeCentre: point(cLat, cLng),
      });
    }),
  ];
  return cache;
}

/** Les mieux classés d'abord : nom exact, début du nom, contenu, orthographe voisine. */
export function searchLocalities(query: string, limit = 8): Locality[] {
  const q = toKey(query);
  if (q.length < 2) return [];
  const sound = toSound(q);
  const found: { rank: number; entry: Entry }[] = [];

  for (const entry of entries()) {
    let rank: number;
    if (entry.key === q) rank = 0;
    else if (entry.key.startsWith(q)) rank = 1;
    else if (entry.sound === sound) rank = 2;
    else if (entry.key.includes(q)) rank = 3;
    else if (sound.length >= 3 && entry.sound.startsWith(sound)) rank = 4;
    else continue;
    found.push({ rank, entry });
  }

  return found
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        Number(b.entry.place.isCommune) - Number(a.entry.place.isCommune) ||
        Number(!!b.entry.place.position) - Number(!!a.entry.place.position) ||
        a.entry.key.length - b.entry.key.length ||
        a.entry.place.name.localeCompare(b.entry.place.name)
    )
    .slice(0, limit)
    .map((f) => f.entry.place);
}
