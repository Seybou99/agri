/**
 * Photo aérienne d'un champ : quelles tuiles (Web Mercator) afficher, où les placer,
 * et où dessiner le contour, pour que le champ tienne dans un cadre donné.
 */
const TILE = 256;
/** Zoom le plus fin disponible en zone rurale au Mali (au-delà, les tuiles sont vides) */
const MAX_ZOOM = 17;
const MIN_ZOOM = 12;
const FIELD_SHARE = 0.75;

const TILE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile';

export interface AerialView {
  zoom: number;
  tiles: { key: string; url: string; left: number; top: number; size: number }[];
  /** Contour du champ, au format SVG « x,y x,y … » */
  outline: string;
}

function project(lat: number, lng: number, zoom: number) {
  const n = 2 ** zoom * TILE;
  const rad = (lat * Math.PI) / 180;
  return {
    x: ((lng + 180) / 360) * n,
    y: ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n,
  };
}

export function aerialView(corners: { lat: number; lng: number }[], width: number, height: number): AerialView {
  // Zoom le plus fin où le champ ne dépasse pas 3 fois le cadre (peu de tuiles à télécharger)
  let zoom = MAX_ZOOM;
  let pts = corners.map((c) => project(c.lat, c.lng, zoom));
  const span = (k: 'x' | 'y') => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k]));
  while (zoom > MIN_ZOOM && (span('x') > width * 3 || span('y') > height * 3)) {
    zoom -= 1;
    pts = corners.map((c) => project(c.lat, c.lng, zoom));
  }

  const scale = Math.min((width * FIELD_SHARE) / (span('x') || 1), (height * FIELD_SHARE) / (span('y') || 1));
  const mid = (k: 'x' | 'y') => (Math.max(...pts.map((p) => p[k])) + Math.min(...pts.map((p) => p[k]))) / 2;
  const left = mid('x') - width / scale / 2;
  const top = mid('y') - height / scale / 2;

  const tiles: AerialView['tiles'] = [];
  for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + width / scale) / TILE); tx++) {
    for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + height / scale) / TILE); ty++) {
      tiles.push({
        key: `${zoom}/${ty}/${tx}`,
        url: `${TILE_URL}/${zoom}/${ty}/${tx}`,
        left: (tx * TILE - left) * scale,
        top: (ty * TILE - top) * scale,
        size: TILE * scale,
      });
    }
  }
  const outline = pts.map((p) => `${((p.x - left) * scale).toFixed(1)},${((p.y - top) * scale).toFixed(1)}`).join(' ');
  return { zoom, tiles, outline };
}
