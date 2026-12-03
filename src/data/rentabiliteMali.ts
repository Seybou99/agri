/**
 * Revenu brut indicatif par hectare = rendement × prix au producteur, en F CFA.
 * Chaque chiffre porte sa source ; sans source, il est marqué « à confirmer ».
 * Pour mettre à jour : remplacer une valeur par une donnée sourcée (OMA, CPS/SDR, relevé terrain).
 */
import { RENTABILITE_MALI } from './calendarGuideMali';

export interface SourcedValue {
  min: number;
  max: number;
  /** Source et date ; absent = estimation à confirmer */
  source?: string;
}

export interface CropProfit {
  /** Revenu brut en F CFA par hectare */
  min: number;
  max: number;
  verified: boolean;
  /** Rendement en t/ha et prix en F CFA/kg, quand le calcul est détaillé */
  rendement?: SourcedValue;
  prix?: SourcedValue;
}

const EUR_TO_CFA = 655.957; // parité fixe

const CPS = 'Ministère de l’Agriculture (CPS/SDR), campagne 2015-2016';
const CAMPAGNE_RIZ = 'Plan de campagne agricole 2018-2019';
const BANKASS = 'Marché de Bankass, sept. 2025 (Studio Tamani)';
const KADIOLO = 'Marché de Kadiolo (Studio Tamani)';

const DETAILS: Record<string, { rendement: SourcedValue; prix: SourcedValue }> = {
  mil: { rendement: { min: 0.96, max: 0.96, source: CPS }, prix: { min: 215, max: 215, source: BANKASS } },
  sorgho: { rendement: { min: 1.05, max: 1.05, source: CPS }, prix: { min: 180, max: 215 } },
  'maïs': { rendement: { min: 2.54, max: 2.54, source: CPS }, prix: { min: 130, max: 200, source: KADIOLO } },
  arachide: { rendement: { min: 0.8, max: 1.2 }, prix: { min: 370, max: 370, source: BANKASS } },
  // Submersion contrôlée → maîtrise totale de l'eau ; prix du paddy déduit du riz local (≈ 65 % au décorticage)
  riz: { rendement: { min: 3.7, max: 6.4, source: CAMPAGNE_RIZ }, prix: { min: 230, max: 260 } },
};

export function getCropProfit(cropId: string): CropProfit | null {
  const d = DETAILS[cropId];
  if (d) {
    return {
      min: Math.round(d.rendement.min * 1000 * d.prix.min),
      max: Math.round(d.rendement.max * 1000 * d.prix.max),
      verified: Boolean(d.rendement.source && d.prix.source),
      rendement: d.rendement,
      prix: d.prix,
    };
  }
  // Anciennes fourchettes sans source (en euros) : affichées mais à confirmer
  const legacy = RENTABILITE_MALI[cropId];
  if (!legacy) return null;
  return {
    min: Math.round(legacy.revenu_ha_min * EUR_TO_CFA),
    max: Math.round(legacy.revenu_ha_max * EUR_TO_CFA),
    verified: false,
  };
}

/** Arrondi au millier : ces revenus sont des ordres de grandeur */
export const formatCfa = (n: number) => `${(Math.round(n / 1000) * 1000).toLocaleString('fr-FR')} F CFA`;
