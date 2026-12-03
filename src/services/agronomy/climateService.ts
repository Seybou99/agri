// Service pour récupérer les données climatiques via NASA POWER API
// Doc : https://power.larc.nasa.gov/docs/services/api/
// Daily API : https://power.larc.nasa.gov/docs/services/api/temporal/daily/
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

/**
 * Récupère les données climatiques pour une coordonnée donnée.
 * Utilise l'API NASA POWER Temporal Daily (community=AG).
 * En cas d'erreur (422, 429, 500, 503) ou d'exception : fallback sur valeurs par défaut (Mali).
 */
export async function fetchClimateData(lat: number, lng: number): Promise<ClimateData> {
  const baseUrl = 'https://power.larc.nasa.gov/api/temporal/daily/point';
  const endDate = new Date();
  const startDate = new Date();
  startDate.setFullYear(startDate.getFullYear() - 5);
  const start = startDate.toISOString().slice(0, 10).replace(/-/g, '');
  const end = endDate.toISOString().slice(0, 10).replace(/-/g, '');

  const params = new URLSearchParams({
    parameters: 'PRECTOTCORR,T2M_MAX,T2M_MIN,T2M',
    community: 'AG',
    latitude: String(lat),
    longitude: String(lng),
    start,
    end,
    format: 'JSON',
  });
  const url = `${baseUrl}?${params.toString()}`;

  try {
    const response = await fetch(url);
    if (!response.ok) {
      console.warn(`NASA POWER API ${response.status}: ${response.statusText}`);
      return DEFAULT_CLIMATE;
    }
    const data = await response.json();
    const properties = data.properties?.parameter || {};
    const precipitation = properties.PRECTOTCORR || {};
    const tempMax = properties.T2M_MAX || {};
    const tempMin = properties.T2M_MIN || {};
    const tempAvg = properties.T2M || {};

    const precipValues = Object.values(precipitation) as number[];
    const tempMaxValues = Object.values(tempMax) as number[];
    const tempMinValues = Object.values(tempMin) as number[];
    const tempAvgValues = Object.values(tempAvg) as number[];

    const FILL = -999; // valeur NASA « pas de mesure » : à exclure de tous les calculs
    const TEMP_MIN_VALID = -50;
    const TEMP_MAX_VALID = 60;
    const isTemp = (n: number) =>
      Number.isFinite(n) && n !== FILL && n >= TEMP_MIN_VALID && n <= TEMP_MAX_VALID;
    const isRain = (n: number) => Number.isFinite(n) && n !== FILL && n >= 0;

    const validPrecip = precipValues.map(Number).filter(isRain);
    const validAvg = tempAvgValues.map(Number).filter(isTemp);
    const validMin = tempMinValues.map(Number).filter(isTemp);
    const validMax = tempMaxValues.map(Number).filter(isTemp);

    // Sans mesure exploitable, on le signale par les valeurs de secours
    if (!validPrecip.length || !validAvg.length) return DEFAULT_CLIMATE;

    // Moyenne par jour × durée d'une année (la période ne compte pas des années entières)
    const annualRainfall =
      (validPrecip.reduce((s, v) => s + v, 0) / validPrecip.length) * 365.25;
    const avgTemp = validAvg.reduce((s, v) => s + v, 0) / validAvg.length;
    const minTemp = validMin.length ? Math.min(...validMin) : DEFAULT_CLIMATE.temperatureRange.min;
    const maxTemp = validMax.length ? Math.max(...validMax) : DEFAULT_CLIMATE.temperatureRange.max;
    const monthlyRainfall = calculateMonthlyRainfall(precipitation as Record<string, number>);
    const degreeDays = calculateDegreeDays(validAvg, 10) / (validAvg.length / 365.25); // par an
    const monthlyTempMax = calculateMonthlyMean(tempMax as Record<string, number>);
    const monthlyTempMin = calculateMonthlyMean(tempMin as Record<string, number>);
    const monthlyTempMean = calculateMonthlyMean(tempAvg as Record<string, number>);

    return {
      annualRainfall: Math.round(annualRainfall),
      averageTemperature: Math.round(avgTemp * 10) / 10,
      temperatureRange: {
        min: Math.round(minTemp * 10) / 10,
        max: Math.round(maxTemp * 10) / 10,
      },
      monthlyRainfall,
      monthlyTempMax,
      monthlyTempMin,
      monthlyTempMean,
      degreeDays: Math.round(degreeDays),
    };
  } catch (error) {
    console.error('Erreur lors de la récupération des données climatiques:', error);
    return DEFAULT_CLIMATE;
  }
}

/**
 * Pluie moyenne de chaque mois (mm par mois), janvier en premier.
 * Les clés NASA sont des dates AAAAMMJJ : chaque jour est rangé dans son vrai mois.
 */
function calculateMonthlyRainfall(daily: Record<string, number>): number[] {
  const daysPerMonth = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const sum = new Array(12).fill(0);
  const count = new Array(12).fill(0);

  for (const [date, raw] of Object.entries(daily)) {
    const value = Number(raw);
    const month = Number(date.slice(4, 6)) - 1;
    if (month < 0 || month > 11 || !Number.isFinite(value) || value < 0) continue;
    sum[month] += value;
    count[month] += 1;
  }

  return sum.map((total, m) => (count[m] ? Math.round((total / count[m]) * daysPerMonth[m]) : 0));
}

/** Moyenne de chaque mois (janvier → décembre), valeurs -999 exclues */
function calculateMonthlyMean(daily: Record<string, number>): number[] | undefined {
  const sum = new Array(12).fill(0);
  const count = new Array(12).fill(0);
  for (const [date, raw] of Object.entries(daily)) {
    const value = Number(raw);
    const month = Number(date.slice(4, 6)) - 1;
    if (month < 0 || month > 11 || !Number.isFinite(value) || value <= -50 || value >= 60) continue;
    sum[month] += value;
    count[month] += 1;
  }
  if (count.some((c) => c === 0)) return undefined;
  return sum.map((total, m) => Math.round((total / count[m]) * 10) / 10);
}

/**
 * Calcule les degrés-jours (somme des températures au-dessus d'une base)
 */
function calculateDegreeDays(temperatures: number[], baseTemp: number): number {
  return temperatures.reduce((sum, temp) => {
    const diff = temp - baseTemp;
    return sum + (diff > 0 ? diff : 0);
  }, 0);
}
