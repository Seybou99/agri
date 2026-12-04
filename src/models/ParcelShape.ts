/** Champ tracé à partir des bornes d'un plan de concession */
export interface ParcelShape {
  /** Bornes dans l'ordre du contour (WGS84) */
  corners: { lat: number; lng: number }[];
  /** Mêmes bornes en X/Y du plan (UTM, mètres), dans le même ordre */
  plan?: { x: number; y: number }[];
  utmZone?: 29 | 30;
  areaHa: number;
}
