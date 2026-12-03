// Moteur de matching : Compare les données du terrain avec les besoins de la plante
// C'est le cœur de l'algorithme de calcul du score d'aptitude

import { PlantRequirements } from '@models/Plant';
import { SoilData } from './soilService';
import { ClimateData } from './climateService';
import { DiagnosticResults, SuitabilityLevel } from '@models/Diagnostic';

/** Heure et méthode d'arrosage recommandées par culture (pour les Notes). */
const IRRIGATION_ADVICE: Record<string, { time: string; method: string }> = {
  Oignon: { time: 'Tôt le matin (6h–9h) ou en fin de journée (17h–19h)', method: 'Goutte-à-goutte ou goutteurs au pied ; éviter de mouiller le feuillage pour limiter les maladies.' },
  Tomate: { time: 'Matin (6h–10h) ou soir (17h–19h)', method: 'Goutte-à-goutte de préférence ; aspersion légère possible en refroidissement, sans mouiller le feuillage.' },
  Maïs: { time: 'Tôt le matin (5h–9h) ; critique au stade floraison–grain laiteux', method: 'Goutte-à-goutte ou sillons ; éviter l\'aspersion en plein soleil.' },
  Riz: { time: 'Gestion du niveau d\'eau en continu ; renouvellement matin ou soir en cas de refroidissement', method: 'Inondation contrôlée ou bassin ; éviter les à-coups de niveau.' },
  Arachide: { time: 'Matin (6h–9h) ou fin d\'après-midi (16h–18h)', method: 'Goutte-à-goutte ou arrosage au pied ; sol bien drainant, pas d\'eau stagnante.' },
  Coton: { time: 'Tôt le matin (5h–9h) ou soir (17h–19h)', method: 'Goutte-à-goutte ou sillons ; irrigation régulière en floraison et ouverture des capsules.' },
  Gombo: { time: 'Matin (6h–9h) ou soir (17h–19h)', method: 'Goutte-à-goutte ou arrosage au pied ; sol maintenu frais sans excès.' },
  Poivron: { time: 'Matin (6h–10h) ou fin d\'après-midi (16h–18h)', method: 'Goutte-à-goutte recommandé ; éviter de mouiller les feuilles pour limiter mildiou.' },
};

function addIrrigationAdvice(plant: PlantRequirements, recommendations: string[]): void {
  const advice = IRRIGATION_ADVICE[plant.name];
  if (!advice) return;
  const line = `Pour ${plant.name} : ${advice.time}. ${advice.method}`;
  if (!recommendations.includes(line)) recommendations.push(line);
}

export interface MatchingResult {
  score: number; // Score de 0 à 10
  suitability: SuitabilityLevel;
  alerts: string[];
  recommendations: string[];
  details: {
    soilScore: number;
    climateScore: number;
    waterScore: number;
  };
}

/**
 * Calcule le score d'aptitude d'un terrain pour une culture donnée
 */
export interface MatchingOptions {
  /** L'agriculteur dispose d'un système d'irrigation */
  irrigated?: boolean;
}

export function calculateSuitabilityScore(
  plantRequirements: PlantRequirements,
  soilData: SoilData,
  climateData: ClimateData,
  options: MatchingOptions = {}
): MatchingResult {
  const alerts: string[] = [];
  const recommendations: string[] = [];
  
  // 1. Score du sol (40% du score total)
  const soilScore = calculateSoilScore(plantRequirements, soilData, alerts, recommendations);
  
  // 2. Score climatique (40% du score total)
  const climateScore = calculateClimateScore(plantRequirements, climateData, alerts, recommendations);
  
  // 3. Score hydrique (20% du score total)
  const waterScore = calculateWaterScore(plantRequirements, climateData, alerts, recommendations, options);
  
  // Score final pondéré
  let finalScore = (soilScore * 0.4) + (climateScore * 0.4) + (waterScore * 0.2);
  // Sans eau, une culture de saison sèche ne peut pas réussir, quel que soit le sol
  if (plantRequirements.counterSeason && !options.irrigated) finalScore = Math.min(finalScore, 4);
  
  // Déterminer le niveau d'aptitude
  let suitability: SuitabilityLevel;
  if (finalScore >= 8) {
    suitability = 'Very High';
  } else if (finalScore >= 6.5) {
    suitability = 'High';
  } else if (finalScore >= 5) {
    suitability = 'Medium';
  } else {
    suitability = 'Low';
  }
  
  return {
    score: Math.round(finalScore * 10) / 10,
    suitability,
    alerts,
    recommendations,
    details: {
      soilScore: Math.round(soilScore * 10) / 10,
      climateScore: Math.round(climateScore * 10) / 10,
      waterScore: Math.round(waterScore * 10) / 10,
    },
  };
}

/**
 * Pour chaque texture de sol, les préférences de culture qu'elle satisfait.
 * Règle à faire valider par un agronome.
 */
const TEXTURE_FAMILIES: Record<string, string[]> = {
  'sableux': ['sableux'],
  'sable limoneux': ['sableux', 'limono-sableux'],
  'limono-sableux': ['limono-sableux'],
  'limoneux': ['limoneux'],
  'limon fin': ['limoneux'],
  'limon très fin': ['limoneux'],
  'limon argilo-sableux': ['limoneux', 'limono-sableux'],
  'limon argileux': ['limoneux', 'argileux'],
  'limon argileux fin': ['limoneux', 'argileux'],
  'argileux sableux': ['argileux'],
  'argileux limoneux': ['argileux'],
  'argileux': ['argileux'],
};

/**
 * Calcule le score du sol (0-10)
 */
function calculateSoilScore(
  plant: PlantRequirements,
  soil: SoilData,
  alerts: string[],
  recommendations: string[]
): number {
  let score = 10;
  
  // Vérifier le pH
  if (soil.ph < plant.soil.phMin || soil.ph > plant.soil.phMax) {
    const diff = Math.min(
      Math.abs(soil.ph - plant.soil.phMin),
      Math.abs(soil.ph - plant.soil.phMax)
    );
    score -= diff * 2; // Pénalité pour pH hors de la plage optimale
    alerts.push(`pH du sol (${soil.ph.toFixed(1)}) hors de la plage optimale pour ${plant.name}`);
    recommendations.push(`Amender le sol pour ajuster le pH entre ${plant.soil.phMin} et ${plant.soil.phMax}`);
  }
  
  // Vérifier la texture
  const families = TEXTURE_FAMILIES[soil.texture.toLowerCase()] ?? [soil.texture.toLowerCase()];
  const soilTextureMatches = families.includes(plant.soil.preferredTexture);
  
  if (!soilTextureMatches) {
    score -= 2;
    alerts.push(`Texture du sol (${soil.texture}) non optimale pour ${plant.name}`);
    recommendations.push(`Considérer un amendement du sol pour améliorer la texture`);
  }
  
  // Vérifier le drainage
  if (plant.soil.drainage === 'bon' && soil.texture.includes('argileux')) {
    score -= 1.5;
    alerts.push('Risque de mauvais drainage sur sol argileux');
    recommendations.push('Prévoir un système de drainage ou des buttes');
  }
  
  // Matière organique (iSDA : g/kg)
  if (soil.organicCarbon < 2.0) {
    score -= 1;
    recommendations.push('Apport de matière organique recommandé (fumier, compost)');
  }

  // Azote total (iSDA nitrogen_total : g/kg)
  if (soil.nitrogen < 0.35) {
    score -= 0.5;
    recommendations.push('Apport azoté recommandé selon le stade de la culture');
  }

  return Math.max(0, Math.min(10, score));
}

/**
 * Calcule le score climatique (0-10)
 */
const MONTHS_FR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const MONTH_INDEX = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** Mois de la saison de culture (index 0–11), du semis à la récolte */
function seasonMonths(plant: PlantRequirements): number[] | null {
  const start = MONTH_INDEX.indexOf(plant.growingSeason.start.toLowerCase());
  const length = plant.growingSeason.cycleLengthMonths;
  if (start < 0 || !length) return null;
  return Array.from({ length: length + 1 }, (_, i) => (start + i) % 12);
}

function calculateClimateScore(
  plant: PlantRequirements,
  climate: ClimateData,
  alerts: string[],
  recommendations: string[]
): number {
  let score = 10;
  const months = seasonMonths(plant);
  const { monthlyTempMax: tMax, monthlyTempMin: tMin, monthlyTempMean: tMean } = climate;

  // Climat de la saison de culture quand on l'a, sinon moyennes de l'année
  const seasonal = Boolean(months && tMax && tMin && tMean);
  const pick = (values: number[]) => (months as number[]).map((m) => values[m]);
  const period = seasonal
    ? `pendant la saison (${MONTHS_FR[(months as number[])[0]]} à ${MONTHS_FR[(months as number[])[(months as number[]).length - 1]]})`
    : 'sur l’année';
  const meanTemp = seasonal
    ? pick(tMean as number[]).reduce((s, v) => s + v, 0) / (months as number[]).length
    : climate.averageTemperature;
  // Journées chaudes : moyenne des maxima du mois le plus chaud (et non le record sur 5 ans)
  const hotDays = seasonal ? Math.max(...pick(tMax as number[])) : null;
  // Nuits : moyenne des minima du mois le plus frais de la saison
  const coolNights = seasonal ? Math.min(...pick(tMin as number[])) : null;
  const round = (n: number) => Math.round(n * 10) / 10;

  if (meanTemp < plant.climate.tempMin || meanTemp > plant.climate.tempMax) {
    score -= 2;
    alerts.push(`Température moyenne ${period} (${round(meanTemp)} °C) hors de la plage optimale (${plant.climate.tempMin}–${plant.climate.tempMax} °C)`);
  }

  if (hotDays != null && hotDays > plant.climate.tempMax + 5) {
    score -= 1.5;
    alerts.push(`Risque de stress thermique : ${round(hotDays)} °C en journée ${period}`);
    recommendations.push('Prévoir ombrage, paillage ou irrigation aux heures fraîches');
    addIrrigationAdvice(plant, recommendations);
  }

  if (plant.climate.tempIdealNight && coolNights != null) {
    const { min, max } = plant.climate.tempIdealNight;
    // Tolérance de 2 °C : moyenne mensuelle, pas une mesure de la nuit
    if (coolNights < min - 2 || coolNights > max + 2) {
      score -= 1;
      alerts.push(`Nuits ${period} autour de ${round(coolNights)} °C, idéal ${min}–${max} °C pour la bulbaison/floraison`);
    }
  }

  if (plant.climate.degreeDays && seasonal) {
    const seasonDegreeDays = pick(tMean as number[]).reduce((s, v) => s + Math.max(0, v - 10) * 30.4, 0);
    if (seasonDegreeDays < plant.climate.degreeDays * 0.8) {
      score -= 1;
      alerts.push('Somme de températures insuffisante pour un cycle complet');
    }
  }

  return Math.max(0, Math.min(10, score));
}

/**
 * Calcule le score hydrique (0-10)
 */
function calculateWaterScore(
  plant: PlantRequirements,
  climate: ClimateData,
  alerts: string[],
  recommendations: string[],
  { irrigated = false }: MatchingOptions
): number {
  // Avec irrigation, la pluie ne limite plus la culture
  if (irrigated) {
    addIrrigationAdvice(plant, recommendations);
    return 10;
  }

  // Culture de saison sèche : la pluie de l'hivernage ne la concerne pas, l'irrigation est indispensable
  if (plant.counterSeason) {
    alerts.push(`${plant.name} se cultive en saison sèche : impossible sans irrigation`);
    recommendations.push('Prévoir un point d’eau (puits, forage, mare, fleuve) et un système d’arrosage');
    addIrrigationAdvice(plant, recommendations);
    return 2;
  }

  let score = 10;
  if (climate.annualRainfall < plant.climate.rainfallMin) {
    const deficit = plant.climate.rainfallMin - climate.annualRainfall;
    score -= (deficit / plant.climate.rainfallMin) * 5;
    alerts.push(`Pluie insuffisante (${climate.annualRainfall} mm/an, minimum ${plant.climate.rainfallMin} mm) sans irrigation`);
    recommendations.push('Irrigation d’appoint conseillée');
    addIrrigationAdvice(plant, recommendations);
  } else if (plant.climate.rainfallMax && climate.annualRainfall > plant.climate.rainfallMax) {
    score -= 1;
    alerts.push(`Pluie élevée (${climate.annualRainfall} mm/an), risque d'excès d'eau`);
    recommendations.push('Prévoir un système de drainage');
  }

  if (plant.waterNeeds === 'élevé' && climate.annualRainfall < plant.climate.rainfallMin * 1.2) {
    score -= 1;
    recommendations.push('Irrigation régulière nécessaire pendant la croissance');
    addIrrigationAdvice(plant, recommendations);
  }

  return Math.max(0, Math.min(10, score));
}
