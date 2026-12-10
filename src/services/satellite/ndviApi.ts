/**
 * Suivi satellite du champ tracé : verdure (NDVI) mesurée par Sentinel-2.
 * Le serveur interroge Copernicus ; l'app garde le dernier résultat pour le hors-ligne.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApiBaseUrl } from '@config/apiBase';
import { getIdToken } from '@config/authToken';
import { fetchWithTimeout } from '@utils/fetchTimeout';
import type { ParcelShape } from '@models/ParcelShape';

export interface NdviPoint {
  date: string;
  mean: number;
  min: number;
  max: number;
  clear: number;
}

export interface NdviReport {
  areaHa: number;
  from: string;
  to: string;
  current: NdviPoint[];
  lastYear: NdviPoint[];
  source: string;
  /** Image colorée du dernier passage clair (PNG base64) */
  image?: { date: string; png: string };
  fetchedAt: number;
}

const CACHE_PREFIX = 'senegundo.ndvi.v1.';

/** « lat,lng;lat,lng;… » arrondi à ~1 m : même champ → même clé de cache serveur */
export function polyParam(shape: ParcelShape): string {
  return shape.corners.map((c) => `${c.lat.toFixed(5)},${c.lng.toFixed(5)}`).join(';');
}

const cacheKey = (shape: ParcelShape) => CACHE_PREFIX + polyParam(shape);

async function getJson<T>(path: string): Promise<T> {
  const base = getApiBaseUrl();
  if (!base) throw new Error('Serveur non configuré.');
  const token = await getIdToken();
  if (!token) throw new Error('Connectez-vous pour voir le suivi satellite.');
  const res = await fetchWithTimeout(`${base}${path}`, { headers: { 'X-Firebase-Token': token } }, 40_000);
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error || `Erreur ${res.status}`);
  return body;
}

export async function fetchNdvi(shape: ParcelShape): Promise<NdviReport> {
  const poly = encodeURIComponent(polyParam(shape));
  const series = await getJson<Omit<NdviReport, 'image' | 'fetchedAt'>>(`/api/v1/ndvi?poly=${poly}&days=180`);
  const last = series.current[series.current.length - 1];
  let image: NdviReport['image'];
  if (last) {
    try {
      image = await getJson<{ date: string; png: string }>(`/api/v1/ndvi-image?poly=${poly}&date=${last.date}`);
    } catch {
      // La courbe reste utile sans l'image
    }
  }
  const report: NdviReport = { ...series, image, fetchedAt: Date.now() };
  AsyncStorage.setItem(cacheKey(shape), JSON.stringify(report)).catch(() => {});
  return report;
}

export async function loadCachedNdvi(shape: ParcelShape): Promise<NdviReport | null> {
  try {
    const raw = await AsyncStorage.getItem(cacheKey(shape));
    return raw ? (JSON.parse(raw) as NdviReport) : null;
  } catch {
    return null;
  }
}

/* ---------- Lecture en mots simples ---------- */

export function ndviLabel(v: number): { label: string; detail: string; tone: 'low' | 'mid' | 'good' } {
  if (v < 0.2) return { label: 'Sol nu', detail: 'Très peu de végétation visible', tone: 'low' };
  if (v < 0.4) return { label: 'Végétation faible', detail: 'Jeunes plants ou couvert clairsemé', tone: 'mid' };
  if (v < 0.6) return { label: 'Végétation moyenne', detail: 'Culture en croissance', tone: 'good' };
  return { label: 'Végétation dense', detail: 'Couvert vert et vigoureux', tone: 'good' };
}

/**
 * Compare la moyenne des 2 derniers passages aux 3 précédents.
 * Renvoie la variation (−0.2 = baisse de 20 %) ou null si trop peu de mesures.
 */
export function recentTrend(points: NdviPoint[]): number | null {
  if (points.length < 4) return null;
  const avg = (a: NdviPoint[]) => a.reduce((s, p) => s + p.mean, 0) / a.length;
  const recent = avg(points.slice(-2));
  const before = avg(points.slice(-5, -2));
  if (before < 0.15) return null; // sol nu avant : la variation relative n'a pas de sens
  return (recent - before) / before;
}

/** Saison sèche au Mali (octobre à mai) : après la récolte, la verdure baisse naturellement */
const isDrySeason = (date: string) => {
  const month = Number(date.slice(5, 7));
  return month >= 10 || month <= 5;
};

/**
 * Message quand la verdure baisse de 15 % ou plus.
 * « info » en saison sèche sans irrigation (baisse normale), « alert » sinon.
 */
export function trendNotice(
  trend: number | null,
  date: string,
  irrigated = false
): { tone: 'alert' | 'info'; text: string } | null {
  if (trend == null || trend > -0.15) return null;
  const drop = Math.round(-trend * 100);
  if (isDrySeason(date) && !irrigated) {
    return {
      tone: 'info',
      text: `La verdure baisse de ${drop} %. C’est normal après la récolte, en saison sèche.`,
    };
  }
  return {
    tone: 'alert',
    text: `La verdure baisse de ${drop} % sur les derniers passages. Allez voir le champ : manque d’eau, ravageurs ou récolte en cours ?`,
  };
}

/** Valeur de l'an dernier à la même époque (passage le plus proche, à ±10 jours) */
export function lastYearAt(points: NdviPoint[], date: string): number | null {
  const target = new Date(date).getTime() - 365 * 86400_000;
  let best: NdviPoint | null = null;
  let gap = Infinity;
  for (const p of points) {
    const g = Math.abs(new Date(p.date).getTime() - target);
    if (g < gap) {
      gap = g;
      best = p;
    }
  }
  return best && gap <= 10 * 86400_000 ? best.mean : null;
}
