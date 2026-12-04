/**
 * « A-t-il assez plu pour semer ? »
 *
 * Règle utilisée au Sahel pour le démarrage de la saison (Sivakumar, 1988) :
 * semer après une pluie utile d'au moins 20 mm tombée en 1 à 3 jours, sans longue période sèche juste après.
 * Une seule pluie suivie d'une semaine sèche est un « faux départ » : les jeunes plants meurent et il faut ressemer.
 *
 * Données : pluie des 14 derniers jours et prévision à 7 jours (Open-Meteo, sans clé).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchWithTimeout } from '@utils/fetchTimeout';

export interface RainDay {
  date: string; // AAAA-MM-JJ
  mm: number;
  /** Probabilité de pluie (prévisions seulement), 0–100 */
  prob?: number;
}

export interface RainData {
  past: RainDay[]; // jusqu'à aujourd'hui compris
  forecast: RainDay[]; // à partir de demain
  fetchedAt: number;
}

export type SowingStatus = 'sow' | 'false-start' | 'dried' | 'too-dry' | 'dry-season' | 'irrigated';

export interface SowingAdvice {
  status: SowingStatus;
  title: string;
  message: string;
  /** Plus forte pluie tombée sur 3 jours de suite, sur les 10 derniers jours */
  best3Mm: number;
  /** Jours depuis la dernière pluie d'au moins 5 mm (null si aucune sur 14 jours) */
  daysSinceRain: number | null;
  forecast7Mm: number;
  /** Plus longue suite de jours secs prévue sur 7 jours */
  dryRunAhead: number;
}

/** Pluie utile pour semer */
export const USEFUL_RAIN_MM = 20;
const RAIN_DAY_MM = 1;
/** Au-delà, la surface a séché : attendre la pluie suivante */
const MAX_DAYS_SINCE_RAIN = 5;
/** Une semaine sèche juste après le semis = faux départ */
const DRY_SPELL_DAYS = 7;
/** Pluie prévue jugée suffisante pour faire lever les semis */
const FORECAST_OK_MM = 10;

const round = (n: number) => Math.round(n * 10) / 10;

/** Saison des semis pluviaux au Mali : de mai à mi-août (plus tard et plus courte au Nord) */
function inSowingSeason(today: string, lat: number): boolean {
  const [, m, d] = today.split('-').map(Number);
  const start = lat >= 14 ? 6 : 5; // Nord : à partir de juin
  if (m < start) return false;
  if (m > 8) return false;
  return !(m === 8 && d > 15);
}

export function sowingAdvice(data: RainData, today: string, lat: number, irrigated = false): SowingAdvice {
  const past = data.past.filter((d) => d.date <= today);
  const last10 = past.slice(-10);
  let best3 = 0;
  for (let i = 0; i < last10.length; i++) {
    best3 = Math.max(best3, last10.slice(i, i + 3).reduce((s, d) => s + d.mm, 0));
  }
  let daysSinceRain: number | null = null;
  for (let i = past.length - 1; i >= 0; i--) {
    if (past[i].mm >= 5) {
      daysSinceRain = past.length - 1 - i;
      break;
    }
  }
  const ahead = data.forecast.filter((d) => d.date > today).slice(0, 7);
  const forecast7 = ahead.reduce((s, d) => s + d.mm, 0);
  let dryRun = 0;
  let run = 0;
  for (const d of ahead) {
    run = d.mm < RAIN_DAY_MM ? run + 1 : 0;
    dryRun = Math.max(dryRun, run);
  }
  const base = {
    best3Mm: round(best3),
    daysSinceRain,
    forecast7Mm: round(forecast7),
    dryRunAhead: dryRun,
  };

  if (irrigated) {
    return {
      ...base,
      status: 'irrigated',
      title: 'Champ irrigué',
      message: 'Vous pouvez semer sans attendre la pluie : arrosez bien la veille et juste après le semis.',
    };
  }

  const usefulRain = best3 >= USEFUL_RAIN_MM;

  if (!inSowingSeason(today, lat) && !usefulRain) {
    return {
      ...base,
      status: 'dry-season',
      title: 'Hors saison des semis',
      message:
        lat >= 14
          ? 'Les semis sous pluie se font de juin à mi-août dans votre zone. Revenez vérifier dès les premières pluies.'
          : 'Les semis sous pluie se font de mai à mi-août. Revenez vérifier dès les premières pluies.',
    };
  }

  if (!usefulRain) {
    const coming = forecast7 >= FORECAST_OK_MM ? ` Environ ${Math.round(forecast7)} mm sont annoncés cette semaine : revenez vérifier après.` : '';
    return {
      ...base,
      status: 'too-dry',
      title: 'Attendez : pas assez de pluie',
      message: `Il faut au moins ${USEFUL_RAIN_MM} mm en 1 à 3 jours pour semer. Le plus fort cumul récent est de ${Math.round(best3)} mm.${coming}`,
    };
  }

  if (daysSinceRain == null || daysSinceRain > MAX_DAYS_SINCE_RAIN) {
    return {
      ...base,
      status: 'dried',
      title: 'Attendez la prochaine pluie',
      message: `Il a assez plu, mais il y a ${daysSinceRain ?? 'plus de 10'} jours : le sol a séché en surface. Semez juste après la prochaine bonne pluie.`,
    };
  }

  if (dryRun >= DRY_SPELL_DAYS && forecast7 < FORECAST_OK_MM) {
    return {
      ...base,
      status: 'false-start',
      title: 'Attention : risque de faux départ',
      message:
        'Le sol est humide, mais aucune pluie n’est annoncée pour les 7 prochains jours. Les jeunes plants risquent de sécher : attendez une deuxième pluie, ou semez seulement une petite partie.',
    };
  }

  return {
    ...base,
    status: 'sow',
    title: 'Vous pouvez semer',
    message: `${Math.round(best3)} mm sont tombés récemment et ${
      forecast7 >= FORECAST_OK_MM ? `environ ${Math.round(forecast7)} mm sont annoncés` : 'la semaine ne s’annonce pas sèche'
    }. Semez dans les 2 à 3 jours, tant que le sol est humide.`,
  };
}

/* ---------- Données Open-Meteo ---------- */

const CACHE_PREFIX = 'senegundo.rain.v1.';
const cacheKey = (lat: number, lng: number) => `${CACHE_PREFIX}${lat.toFixed(2)},${lng.toFixed(2)}`;

export async function fetchRainData(lat: number, lng: number): Promise<RainData> {
  const url =
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
    '&daily=precipitation_sum,precipitation_probability_max&past_days=14&forecast_days=8&timezone=Africa%2FBamako';
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`Météo indisponible (${res.status})`);
  const json = (await res.json()) as {
    daily?: { time: string[]; precipitation_sum: (number | null)[]; precipitation_probability_max?: (number | null)[] };
  };
  const d = json.daily;
  if (!d?.time?.length) throw new Error('Météo indisponible');
  const today = todayInBamako();
  const days: RainDay[] = d.time.map((date, i) => ({
    date,
    mm: d.precipitation_sum[i] ?? 0,
    prob: d.precipitation_probability_max?.[i] ?? undefined,
  }));
  const data: RainData = {
    past: days.filter((x) => x.date <= today),
    forecast: days.filter((x) => x.date > today),
    fetchedAt: Date.now(),
  };
  AsyncStorage.setItem(cacheKey(lat, lng), JSON.stringify(data)).catch(() => {});
  return data;
}

export async function loadCachedRain(lat: number, lng: number): Promise<RainData | null> {
  try {
    const raw = await AsyncStorage.getItem(cacheKey(lat, lng));
    return raw ? (JSON.parse(raw) as RainData) : null;
  } catch {
    return null;
  }
}

/** Date du jour au Mali (UTC, sans heure d'été) */
export function todayInBamako(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}
