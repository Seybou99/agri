/**
 * Service météo complet pour les 3 écrans (Today, Next 7 Days, Forecast)
 * Basé sur OpenWeatherMap API avec support Air Quality
 */

import { OPENWEATHER_API_KEY } from 'react-native-dotenv';
import type {
  CurrentWeather,
  HourlyForecast,
  DailyForecast,
  AirQuality,
  TemperatureDataPoint,
  PopularCity,
} from '../../types/weather';

const BASE_URL = 'https://api.openweathermap.org/data/2.5';
const WEATHER_BASE = `${BASE_URL}/weather`;
const FORECAST_BASE = `${BASE_URL}/forecast`;
const AIR_QUALITY_BASE = `${BASE_URL}/air_pollution`;

/** Formater l'heure en format 24h (ex. "09 h", "14 h"). */
const formatHour = (date: Date): string => {
  const hours = date.getHours();
  return `${hours.toString().padStart(2, '0')} h`;
};

/**
 * Obtenir le nom du jour en français
 */
const getDayName = (date: Date): string => {
  const days = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  return days[date.getDay()];
};

/**
 * Obtenir l'abréviation du jour en français (Dim, Lun, etc.)
 */
const getDayAbbr = (date: Date): string => {
  const abbrs = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
  return abbrs[date.getDay()];
};

/** Première lettre en majuscule (l'API répond déjà en français) */
const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Date et heure du lieu : `offset` = décalage horaire de la ville, en secondes */
const localDate = (dt: number, offset: number): Date => new Date((dt + offset) * 1000);

/**
 * Récupérer la météo actuelle avec visibilité
 */
export const fetchCurrentWeather = async (
  lat: number,
  lng: number
): Promise<CurrentWeather | null> => {
  try {
    const apiKey = OPENWEATHER_API_KEY || '';
    
    if (!apiKey || apiKey === 'your_openweather_api_key' || apiKey.trim() === '') {
      return null;
    }

    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lng),
      appid: apiKey,
      units: 'metric',
      lang: 'fr',
    });
    
    const res = await fetch(`${WEATHER_BASE}?${params.toString()}`);
    
    if (!res.ok) {
      console.warn('[Weather] Erreur API');
      return null;
    }
    
    const data = await res.json();
    
    if (!data || !data.main || !data.weather || data.weather.length === 0) {
      return null;
    }
    
    const w = data.weather[0];
    const visibility = data.visibility ? (data.visibility / 1000).toFixed(1) : 10; // Convertir m en km
    
    return {
      temp: Math.round(data.main.temp),
      feelsLike: Math.round(data.main.feels_like),
      description: capitalize(w.description),
      icon: w.icon,
      humidity: data.main.humidity,
      windSpeed: Math.round((data.wind?.speed || 0) * 3.6), // Convertir m/s en km/h
      visibility: Number(visibility),
      pressure: data.main.pressure,
      isMock: false,
    };
  } catch (error) {
    console.error('[Weather] Exception:', error);
    return null;
  }
};

/**
 * Récupérer les prévisions horaires formatées pour "Today"
 */
export const fetchHourlyForecast = async (
  lat: number,
  lng: number
): Promise<HourlyForecast[]> => {
  try {
    const apiKey = OPENWEATHER_API_KEY || '';
    
    if (!apiKey || apiKey === 'your_openweather_api_key' || apiKey.trim() === '') {
      return [];
    }

    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lng),
      appid: apiKey,
      units: 'metric',
      lang: 'fr',
      cnt: '8', // 8 créneaux de 3 h = 24 heures
    });
    
    const res = await fetch(`${FORECAST_BASE}?${params.toString()}`);
    
    if (!res.ok) {
      return [];
    }
    
    const data = await res.json();
    
    if (!data || !data.list || data.list.length === 0) {
      return [];
    }
    
    const offset: number = data.city?.timezone ?? 0;
    const forecasts: HourlyForecast[] = data.list.slice(0, 8).map((item: any) => ({
      time: `${String(localDate(item.dt, offset).getUTCHours()).padStart(2, '0')} h`,
      temp: Math.round(item.main.temp),
      icon: item.weather[0].icon,
      description: capitalize(item.weather[0].description),
    }));
    
    return forecasts;
  } catch (error) {
    console.error('[Weather] Exception prévisions horaires:', error);
    return [];
  }
};

/**
 * Récupérer les prévisions des prochains jours (5 jours avec l'offre gratuite)
 */
export const fetch7DayForecast = async (
  lat: number,
  lng: number
): Promise<DailyForecast[]> => {
  try {
    const apiKey = OPENWEATHER_API_KEY || '';
    
    if (!apiKey || apiKey === 'your_openweather_api_key' || apiKey.trim() === '') {
      return [];
    }

    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lng),
      appid: apiKey,
      units: 'metric',
      lang: 'fr',
      cnt: '40',
    });
    
    const res = await fetch(`${FORECAST_BASE}?${params.toString()}`);
    
    if (!res.ok) {
      return [];
    }
    
    const data = await res.json();
    
    if (!data || !data.list || data.list.length === 0) {
      return [];
    }
    
    // Grouper par jour, à l'heure du lieu
    const offset: number = data.city?.timezone ?? 0;
    const dailyMap = new Map<string, any[]>();
    data.list.forEach((item: any) => {
      const dateKey = localDate(item.dt, offset).toISOString().split('T')[0];
      if (!dailyMap.has(dateKey)) dailyMap.set(dateKey, []);
      dailyMap.get(dateKey)!.push(item);
    });

    const nowSeconds = Math.floor(Date.now() / 1000);
    const todayKey = localDate(nowSeconds, offset).toISOString().split('T')[0];
    const tomorrowKey = localDate(nowSeconds + 86400, offset).toISOString().split('T')[0];
    const hourOf = (item: any) => localDate(item.dt, offset).getUTCHours();

    const forecasts: DailyForecast[] = [];

    dailyMap.forEach((dayData, dateKey) => {
      // Un dernier jour qui s'arrête avant l'après-midi donnerait un faux maximum
      const isLater = dateKey !== todayKey;
      if (isLater && !dayData.some((d: any) => hourOf(d) >= 15)) return;

      const temps = dayData.map((d: any) => d.main.temp);
      // Le créneau le plus proche de midi représente le temps de la journée
      const noon = dayData.reduce((a: any, b: any) =>
        Math.abs(hourOf(a) - 12) <= Math.abs(hourOf(b) - 12) ? a : b
      );
      const average = (value: (d: any) => number) =>
        dayData.reduce((sum: number, d: any) => sum + value(d), 0) / dayData.length;

      const day =
        dateKey === todayKey
          ? "Aujourd'hui"
          : dateKey === tomorrowKey
            ? 'Demain'
            : getDayName(new Date(`${dateKey}T12:00:00`));

      forecasts.push({
        day,
        date: dateKey,
        icon: noon.weather[0].icon,
        description: capitalize(noon.weather[0].description),
        tempMin: Math.round(Math.min(...temps)),
        tempMax: Math.round(Math.max(...temps)),
        windSpeed: Math.round(average((d) => (d.wind?.speed || 0) * 3.6)),
        humidity: Math.round(average((d) => d.main?.humidity || 0)),
        visibility: noon.visibility ? Number((noon.visibility / 1000).toFixed(1)) : 10,
      });
    });
    
    return forecasts;
  } catch (error) {
    console.error('[Weather] Exception prévisions 7 jours:', error);
    return [];
  }
};

const AIR_LEVELS: { level: AirQuality['level']; description: string }[] = [
  { level: 'good', description: "L'air est bon." },
  { level: 'moderate', description: "L'air est correct." },
  { level: 'unhealthy-sensitive', description: 'Les personnes fragiles peuvent être gênées.' },
  { level: 'unhealthy', description: 'Limitez les efforts prolongés dehors.' },
  { level: 'hazardous', description: 'Évitez les efforts dehors et protégez-vous de la poussière.' },
];

/** Seuils « très mauvais » d'OpenWeather, en µg/m³ */
const POLLUTANTS = [
  { key: 'pm10', name: 'Poussières (PM10)', veryPoor: 200 },
  { key: 'pm2_5', name: 'Particules fines (PM2.5)', veryPoor: 75 },
  { key: 'o3', name: 'Ozone', veryPoor: 180 },
  { key: 'no2', name: "Dioxyde d'azote", veryPoor: 200 },
  { key: 'so2', name: 'Dioxyde de soufre', veryPoor: 350 },
  { key: 'co', name: 'Monoxyde de carbone', veryPoor: 15400 },
] as const;

/**
 * Récupérer la qualité de l'air
 */
export const fetchAirQuality = async (
  lat: number,
  lng: number
): Promise<AirQuality | null> => {
  try {
    const apiKey = OPENWEATHER_API_KEY || '';
    
    if (!apiKey || apiKey === 'your_openweather_api_key' || apiKey.trim() === '') {
      return null;
    }

    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lng),
      appid: apiKey,
    });
    
    const res = await fetch(`${AIR_QUALITY_BASE}?${params.toString()}`);
    
    if (!res.ok) {
      return null;
    }
    
    const data = await res.json();
    
    if (!data || !data.list || data.list.length === 0) {
      return null;
    }
    
    const aq = data.list[0];
    const aqi: number = aq.main?.aqi;
    const levels = AIR_LEVELS[aqi - 1];
    if (!levels) return null;
    const components = aq.components || {};

    // Polluant principal : le plus élevé par rapport à son seuil « très mauvais »,
    // pas simplement la plus grande concentration
    const ratio = (p: (typeof POLLUTANTS)[number]) => (components[p.key] || 0) / p.veryPoor;
    const main = POLLUTANTS.reduce((max, p) => (ratio(p) > ratio(max) ? p : max));

    return {
      score: aqi,
      aqi,
      mainPollutant: main.name,
      description: levels.description,
      concentration: `${(components[main.key] || 0).toFixed(0)} µg/m³`,
      level: levels.level,
    };
  } catch (error) {
    console.error('[Weather] Exception qualité de l\'air:', error);
    return null;
  }
};

/**
 * Récupérer les données pour le graphique de température
 */
export const fetchTemperatureChartData = async (
  lat: number,
  lng: number
): Promise<TemperatureDataPoint[]> => {
  try {
    const apiKey = OPENWEATHER_API_KEY || '';
    
    if (!apiKey || apiKey === 'your_openweather_api_key' || apiKey.trim() === '') {
      return [];
    }

    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lng),
      appid: apiKey,
      units: 'metric',
      cnt: '40',
    });
    
    const res = await fetch(`${FORECAST_BASE}?${params.toString()}`);
    
    if (!res.ok) {
      return [];
    }
    
    const data = await res.json();
    
    if (!data || !data.list || data.list.length === 0) {
      return [];
    }
    
    // Grouper par jour et prendre la température maximale de chaque jour
    const dailyMap = new Map<string, any[]>();
    
    data.list.forEach((item: any) => {
      const date = new Date(item.dt * 1000);
      const dateKey = date.toISOString().split('T')[0];
      
      if (!dailyMap.has(dateKey)) {
        dailyMap.set(dateKey, []);
      }
      dailyMap.get(dateKey)!.push(item);
    });

    const points: TemperatureDataPoint[] = [];
    const entries = Array.from(dailyMap.entries()).slice(0, 7);
    
    entries.forEach(([dateKey, dayData]) => {
      const date = new Date(dateKey);
      const temps = dayData.map((d: any) => d.main.temp);
      const maxTemp = Math.round(Math.max(...temps));
      
      points.push({
        day: getDayAbbr(date),
        date: dateKey,
        temp: maxTemp,
      });
    });
    
    return points;
  } catch (error) {
    console.error('[Weather] Exception graphique température:', error);
    return [];
  }
};

/**
 * Récupérer les villes populaires
 */
export const fetchPopularCities = async (): Promise<PopularCity[]> => {
  // Villes populaires prédéfinies
  const cities = [
    { name: 'New York', lat: 40.7128, lng: -74.0060 },
    { name: 'California', lat: 34.0522, lng: -118.2437 },
    { name: 'London', lat: 51.5074, lng: -0.1278 },
    { name: 'Paris', lat: 48.8566, lng: 2.3522 },
    { name: 'Tokyo', lat: 35.6762, lng: 139.6503 },
  ];
  
  try {
    const promises = cities.map(async (city) => {
      const weather = await fetchCurrentWeather(city.lat, city.lng);
      if (!weather) return null;
      
      return {
        name: city.name,
        temp: weather.temp,
        icon: weather.icon,
        description: weather.description,
      };
    });
    
    const results = await Promise.all(promises);
    return results.filter((city): city is PopularCity => city !== null);
  } catch (error) {
    console.error('[Weather] Exception villes populaires:', error);
    return [];
  }
};
