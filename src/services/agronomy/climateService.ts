// Service climat : normales 1991-2020 NASA POWER (API climatology)
// Doc : https://power.larc.nasa.gov/docs/services/api/temporal/climatology/
// Référence projet : docs/APIS_DONNEES.md
// Cette fonction sera appelée depuis une Cloud Function

export interface ClimateData {
  annualRainfall: number; // mm/an
  averageTemperature: number; // °C
  temperatureRange: {
    min: number;
    max: number;
  };
  monthlyRainfall: number[]; // mm par mois (12 valeurs)
  /** Moyennes mensuelles (janvier → décembre), en °C : maximum du jour, minimum de la nuit, moyenne */
  monthlyTempMax?: number[];
  monthlyTempMin?: number[];
  monthlyTempMean?: number[];
  degreeDays: number; // Somme des températures
}

const DEFAULT_CLIMATE: ClimateData = {
  annualRainfall: 800,
  averageTemperature: 28,
  temperatureRange: { min: 20, max: 38 },
  monthlyRainfall: new Array(12).fill(67),
  degreeDays: 2000,
};

/** Vrai si NASA POWER n'a pas répondu : les chiffres affichés sont alors des estimations. */
export function isDefaultClimateData(climate: ClimateData): boolean {
  return (
    climate.annualRainfall === DEFAULT_CLIMATE.annualRainfall &&
    climate.averageTemperature === DEFAULT_CLIMATE.averageTemperature &&
    climate.degreeDays === DEFAULT_CLIMATE.degreeDays
  );
}

const MONTH_KEYS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DAYS_PER_MONTH = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/**
 * Normales climatiques 1991-2020 (NASA POWER, point le plus proche).
 * 30 ans comme les normales officielles : une année sèche ou humide ne fausse pas le résultat.
 * Comparé aux stations de Bamako, Ségou, Mopti, Koutiala, Kayes et Gao : écart de 1 à 10 % sur la pluie
 * (Sikasso : -15 %).
 */
export async function fetchClimateData(lat: number, lng: number): Promise<ClimateData> {
  const params = new URLSearchParams({
    parameters: 'PRECTOTCORR,T2M,T2M_MAX,T2M_MIN',
    community: 'AG',
    latitude: String(lat),
    longitude: String(lng),
    start: '1991',
    end: '2020',
    format: 'JSON',
  });

  try {
    const response = await fetch(`https://power.larc.nasa.gov/api/temporal/climatology/point?${params}`);
    if (!response.ok) {
      console.warn(`NASA POWER API ${response.status}: ${response.statusText}`);
      return DEFAULT_CLIMATE;
    }
    const data = await response.json();
    const p = data.properties?.parameter ?? {};
    // Valeurs par mois ; -999 = pas de donnée
    const months = (name: string): number[] | null => {
      const values = MONTH_KEYS.map((k) => Number(p[name]?.[k]));
      return values.every((v) => Number.isFinite(v) && v > -900) ? values : null;
    };
    const rainPerDay = months('PRECTOTCORR');
    const mean = months('T2M');
    const max = months('T2M_MAX');
    const min = months('T2M_MIN');
    if (!rainPerDay || !mean) return DEFAULT_CLIMATE;

    const round1 = (n: number) => Math.round(n * 10) / 10;
    const monthlyRainfall = rainPerDay.map((mmPerDay, m) => Math.round(mmPerDay * DAYS_PER_MONTH[m]));
    const averageTemperature = mean.reduce((s, v, m) => s + v * DAYS_PER_MONTH[m], 0) / 365.25;
    const degreeDays = mean.reduce((s, v, m) => s + Math.max(0, v - 10) * DAYS_PER_MONTH[m], 0);

    return {
      annualRainfall: Math.round(rainPerDay.reduce((s, v, m) => s + v * DAYS_PER_MONTH[m], 0)),
      averageTemperature: round1(averageTemperature),
      // Moyenne des maxima du mois le plus chaud, des minima du mois le plus frais
      temperatureRange: {
        min: min ? round1(Math.min(...min)) : DEFAULT_CLIMATE.temperatureRange.min,
        max: max ? round1(Math.max(...max)) : DEFAULT_CLIMATE.temperatureRange.max,
      },
      monthlyRainfall,
      monthlyTempMax: max?.map(round1),
      monthlyTempMin: min?.map(round1),
      monthlyTempMean: mean.map(round1),
      degreeDays: Math.round(degreeDays),
    };
  } catch (error) {
    console.error('Erreur lors de la récupération des données climatiques:', error);
    return DEFAULT_CLIMATE;
  }
}



