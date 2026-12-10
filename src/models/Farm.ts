/**
 * Exploitation partagée entre le mobile et le web (Firestore).
 * farms/{farmId} → members/{uid}, parcels/{parcelId} → reports/{reportId}
 * Les formes sont imposées par firestore.rules : modifier les deux ensemble.
 */

/** Rôle dans l'exploitation, distinct du rôle de la place de marché. */
export type FarmRole = 'proprietaire' | 'agronome' | 'operateur';

export interface Farm {
  name: string;
  region?: string;
  commune?: string;
  ownerId: string;
  createdAt: unknown; // serverTimestamp()
  updatedAt: unknown;
}

export interface FarmMember {
  uid: string;
  role: FarmRole;
  addedAt: unknown;
}

/** Firestore refuse les tableaux de tableaux : les points sont des objets. */
export interface GeoPointData {
  lat: number;
  lng: number;
}

export interface FarmParcel {
  name: string;
  areaHa: number;
  irrigated: boolean;
  /** 3 à 300 points ; vide si seul le point du diagnostic est connu (center obligatoire) */
  polygon: GeoPointData[];
  center?: GeoPointData;
  /** Mêmes bornes en X/Y du plan (UTM, mètres) */
  plan?: { x: number; y: number }[];
  utmZone?: 29 | 30;
  locality?: string;
  crop?: string;
  variety?: string;
  soil?: { texture: string; ph: number | null; organicMatter: number | null };
  notes?: string;
  archivedOn?: string; // AAAA-MM-JJ
  source?: 'web' | 'mobile';
  createdBy: string;
  createdAt: unknown;
  updatedAt: unknown;
}
