import { calculateSuitabilityScore } from '../matchingEngine';
import { DEFAULT_SOIL } from '../soilService';
import type { ClimateData } from '../climateService';
import { PLANTS_REQUIREMENTS, AVAILABLE_CROPS } from '@constants/plants';
import { getVerdict } from '@utils/verdict';

/** Climat proche de Bamako (normales 1991-2020, arrondies) */
const BAMAKO: ClimateData = {
  annualRainfall: 1000,
  averageTemperature: 28,
  temperatureRange: { min: 18, max: 40 },
  monthlyRainfall: [0, 0, 3, 17, 60, 140, 230, 300, 190, 55, 5, 0],
  monthlyTempMax: [34, 37, 39, 40, 39, 35, 32, 31, 32, 34, 35, 34],
  monthlyTempMin: [18, 21, 24, 26, 26, 24, 22, 22, 22, 22, 20, 18],
  monthlyTempMean: [26, 29, 31, 33, 32, 29, 27, 26, 27, 28, 27, 26],
  degreeDays: 6500,
};

const score = (crop: string, climate = BAMAKO, irrigated = false) =>
  calculateSuitabilityScore(PLANTS_REQUIREMENTS[crop], DEFAULT_SOIL, climate, { irrigated });

describe('moteur de notation des cultures', () => {
  it('donne une note entre 0 et 10 pour chaque culture, avec ou sans irrigation', () => {
    for (const crop of AVAILABLE_CROPS) {
      for (const irrigated of [false, true]) {
        const r = score(crop, BAMAKO, irrigated);
        expect(r.score).toBeGreaterThanOrEqual(0);
        expect(r.score).toBeLessThanOrEqual(10);
      }
    }
  });

  it('utilise les mêmes seuils que le verdict affiché', () => {
    const labels: Record<string, string> = {
      'Very High': 'Très bon choix',
      High: 'Bon choix',
      Medium: 'Possible, avec précautions',
      Low: 'Peu adapté',
    };
    for (const crop of AVAILABLE_CROPS) {
      const r = score(crop);
      expect(getVerdict(r.score).label).toBe(labels[r.suitability]);
    }
  });

  it('plafonne une culture de contre-saison sans irrigation et le signale', () => {
    const oignon = score('oignon');
    expect(PLANTS_REQUIREMENTS.oignon.counterSeason).toBe(true);
    expect(oignon.score).toBeLessThanOrEqual(4);
    expect(oignon.suitability).toBe('Low');
    expect(oignon.alerts.join(' ')).toMatch(/impossible sans irrigation/);
  });

  it('lève la contrainte d’eau quand le champ est irrigué', () => {
    const sec = score('oignon', BAMAKO, false);
    const irrigue = score('oignon', BAMAKO, true);
    expect(irrigue.details.waterScore).toBe(10);
    expect(irrigue.score).toBeGreaterThan(sec.score);
  });

  it('pénalise une culture pluviale quand la pluie manque', () => {
    const sahel: ClimateData = {
      ...BAMAKO,
      annualRainfall: 250,
      monthlyRainfall: BAMAKO.monthlyRainfall.map((m) => Math.round(m / 4)),
    };
    const humide = score('maïs');
    const sec = score('maïs', sahel);
    expect(sec.details.waterScore).toBeLessThan(humide.details.waterScore);
    expect(sec.alerts.join(' ')).toMatch(/Pluie insuffisante/);
  });

  it('fonctionne avec un ancien rapport sans températures par mois', () => {
    const ancien: ClimateData = { ...BAMAKO };
    delete ancien.monthlyTempMax;
    delete ancien.monthlyTempMin;
    delete ancien.monthlyTempMean;
    const r = score('maïs', ancien);
    expect(Number.isFinite(r.score)).toBe(true);
  });
});
