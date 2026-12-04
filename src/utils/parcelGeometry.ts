/**
 * Parcelle à partir des bornes d'un plan (coordonnées X/Y en mètres, UTM).
 * Calculs faits en mètres, donc exacts à l'échelle d'un champ.
 */
export interface XY {
  x: number;
  y: number;
}

export interface Parcel {
  /** Bornes dans l'ordre du contour */
  corners: XY[];
  areaM2: number;
  centre: XY;
  /** Vrai si les bornes ont été remises dans l'ordre (saisies dans le désordre) */
  reordered: boolean;
}

/** Surface signée (formule du lacet) : positive si le contour tourne dans le sens inverse des aiguilles */
function signedArea(points: XY[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

export function polygonArea(points: XY[]): number {
  return Math.abs(signedArea(points));
}

/** Centre de gravité de la surface (et non simple moyenne des bornes) */
export function polygonCentroid(points: XY[]): XY {
  const mean = {
    x: points.reduce((s, p) => s + p.x, 0) / points.length,
    y: points.reduce((s, p) => s + p.y, 0) / points.length,
  };
  // Calcul autour de la moyenne : évite les erreurs d'arrondi avec des X/Y à 7 chiffres
  const local = points.map((p) => ({ x: p.x - mean.x, y: p.y - mean.y }));
  const area = signedArea(local);
  if (Math.abs(area) < 1e-9) return mean;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < local.length; i++) {
    const a = local[i];
    const b = local[(i + 1) % local.length];
    const cross = a.x * b.y - b.x * a.y;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  return { x: mean.x + cx / (6 * area), y: mean.y + cy / (6 * area) };
}

function segmentsCross(p1: XY, p2: XY, p3: XY, p4: XY): boolean {
  const d = (a: XY, b: XY, c: XY) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const d1 = d(p3, p4, p1);
  const d2 = d(p3, p4, p2);
  const d3 = d(p1, p2, p3);
  const d4 = d(p1, p2, p4);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** Vrai si deux côtés non voisins du contour se croisent (bornes dans le désordre) */
export function isSelfIntersecting(points: XY[]): boolean {
  const n = points.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // côtés voisins par la fermeture du contour
      if (segmentsCross(points[i], points[(i + 1) % n], points[j], points[(j + 1) % n])) return true;
    }
  }
  return false;
}

/** Range les bornes autour de leur centre (bon pour un champ de forme simple) */
function orderAroundCentre(points: XY[]): XY[] {
  const cx = points.reduce((s, p) => s + p.x, 0) / points.length;
  const cy = points.reduce((s, p) => s + p.y, 0) / points.length;
  return [...points].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
}

/**
 * Contour, surface et centre d'une parcelle à partir de 3 bornes ou plus.
 * Les bornes sont gardées dans l'ordre du plan ; si le contour se croise, elles sont remises en ordre.
 */
export function parcelFromCorners(points: XY[]): Parcel | null {
  if (points.length < 3) return null;
  let corners = points;
  let reordered = false;
  if (isSelfIntersecting(points)) {
    corners = orderAroundCentre(points);
    reordered = true;
  }
  const areaM2 = polygonArea(corners);
  if (areaM2 < 1) return null; // bornes alignées ou confondues
  return { corners, areaM2, centre: polygonCentroid(corners), reordered };
}

/** Surface en hectares, arrondie à 0,01 ha */
export const toHectares = (m2: number) => Math.round(m2 / 100) / 100;

/**
 * Lit une coordonnée saisie : espaces, zéro de tête et virgule décimale acceptés.
 * « 0683849 » → 683849 ; « 1 402 776,5 » → 1402776.5
 */
export function parseCoordinate(text: string): number {
  return parseFloat(text.replace(/\s/g, '').replace(',', '.'));
}

/** Une ligne collée « 0683849 1402776 » (ou avec tabulation, point-virgule) : renvoie X et Y */
export function splitPastedPair(text: string): { x: string; y: string } | null {
  const parts = text.trim().split(/[\s;\t]+/).filter(Boolean);
  if (parts.length !== 2 || parts.some((p) => !/^\d+([.,]\d+)?$/.test(p))) return null;
  return { x: parts[0], y: parts[1] };
}

/**
 * Bornes d'un champ tracé en mètres, pour le dessiner : celles du plan si on les a,
 * sinon projection locale des latitudes/longitudes (exacte à l'échelle d'un champ).
 */
export function shapeInMeters(shape: {
  corners: { lat: number; lng: number }[];
  plan?: XY[];
}): XY[] {
  if (shape.plan && shape.plan.length === shape.corners.length) return shape.plan;
  const k = Math.cos((shape.corners[0].lat * Math.PI) / 180);
  return shape.corners.map((c) => ({ x: c.lng * 111320 * k, y: c.lat * 110574 }));
}
