/// <reference path="../../src/types/utm.d.ts" />
/**
 * Suivi de la végétation d'un champ tracé, avec les images Sentinel-2 (Copernicus Data Space).
 *
 * GET /api/v1/ndvi?poly=lat,lng;lat,lng;…&days=180
 *   → verdure moyenne (NDVI) du champ à chaque passage clair du satellite,
 *     sur la période demandée et la même période l'année précédente.
 * GET /api/v1/ndvi-image?poly=…&date=AAAA-MM-JJ
 *   → image colorée du champ (PNG) au passage clair le plus proche de cette date.
 *
 * Les identifiants Copernicus (CDSE_CLIENT_ID, CDSE_CLIENT_SECRET) restent sur le serveur.
 * Quota gratuit : 10 000 unités de calcul par mois ; les réponses sont mises en cache 12 h.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { HttpError, getAdmin, requireUser } from './firebaseAdmin';
import { fromLatLon } from 'utm';

const TOKEN_URL = 'https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token';
const STATS_URL = 'https://sh.dataspace.copernicus.eu/api/v1/statistics';
const PROCESS_URL = 'https://sh.dataspace.copernicus.eu/api/v1/process';

const MAX_AREA_HA = 500;
/** Au-delà, on abandonne : la fonction Vercel s'arrête à 30 s */
const UPSTREAM_TIMEOUT_MS = 20_000;
const MAX_CORNERS = 30;
/** Grand côté de l'image colorée, en points (≈ 1 unité de calcul Copernicus par image) */
const IMAGE_MAX_SIDE = 720;
/** Part minimale de pixels sans nuage pour garder un passage */
const MIN_CLEAR_SHARE = 0.6;

class NdviError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/* ---------- Jeton Copernicus (gardé jusqu'à son expiration) ---------- */

let token: { value: string; expires: number } | null = null;

async function getToken(): Promise<string> {
  if (token && token.expires > Date.now() + 30_000) return token.value;
  const id = process.env.CDSE_CLIENT_ID;
  const secret = process.env.CDSE_CLIENT_SECRET;
  if (!id || !secret) throw new NdviError(503, 'Suivi satellite indisponible : serveur non configuré.');
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (!res.ok) throw new NdviError(502, 'Connexion au service satellite impossible.');
  const json = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: json.access_token, expires: Date.now() + json.expires_in * 1000 };
  return token.value;
}

/* ---------- Champ : lecture et contrôle ---------- */

interface Field {
  /** Contour en UTM (mètres), fermé */
  ring: [number, number][];
  epsg: number;
  areaHa: number;
}

/** « 12.68390,-7.30696;12.68220,-7.30696;… » → contour UTM */
export function parseField(poly: unknown): Field {
  const corners = String(poly ?? '')
    .split(';')
    .filter(Boolean)
    .map((pair) => pair.split(',').map(Number));
  if (corners.length < 3 || corners.length > MAX_CORNERS) {
    throw new NdviError(400, 'Champ invalide : 3 à 30 bornes attendues.');
  }
  for (const [lat, lng] of corners) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 9 || lat > 26 || lng < -13 || lng > 5) {
      throw new NdviError(400, 'Champ hors de la zone couverte (Mali).');
    }
  }
  // Même zone UTM pour toutes les bornes : celle du centre
  const lat0 = corners.reduce((s, c) => s + c[0], 0) / corners.length;
  const lng0 = corners.reduce((s, c) => s + c[1], 0) / corners.length;
  const zone = fromLatLon(lat0, lng0).zoneNum;
  const ring = corners.map(([lat, lng]) => {
    const u = fromLatLon(lat, lng, zone);
    return [Math.round(u.easting * 10) / 10, Math.round(u.northing * 10) / 10] as [number, number];
  });
  ring.push(ring[0]);

  let twice = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    twice += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  const areaHa = Math.abs(twice) / 2 / 10000;
  if (areaHa < 0.05) throw new NdviError(400, 'Champ trop petit pour les images satellite (moins de 500 m²).');
  if (areaHa > MAX_AREA_HA) throw new NdviError(400, `Champ trop grand (plus de ${MAX_AREA_HA} ha).`);
  return { ring, epsg: 32600 + zone, areaHa };
}

const bounds = (field: Field) => ({
  geometry: { type: 'Polygon', coordinates: [field.ring] },
  properties: { crs: `http://www.opengis.net/def/crs/EPSG/0/${field.epsg}` },
});

/* ---------- Scripts Sentinel-2 ---------- */

/**
 * Classes de la scène Sentinel-2 gardées : végétation (4), sol nu (5), eau (6), non classé (7).
 * Écartées : nuages, ombres, cirrus, pixels saturés ou sans donnée.
 */
const CLEAR = '[4, 5, 6, 7]';

const STATS_SCRIPT = `//VERSION=3
function setup() {
  return {
    input: [{ bands: ["B04", "B08", "SCL", "dataMask"] }],
    output: [{ id: "ndvi", bands: 1, sampleType: "FLOAT32" }, { id: "dataMask", bands: 1 }]
  };
}
function evaluatePixel(s) {
  const clear = ${CLEAR}.includes(s.SCL) ? 1 : 0;
  const ndvi = (s.B08 + s.B04) === 0 ? 0 : (s.B08 - s.B04) / (s.B08 + s.B04);
  return { ndvi: [ndvi], dataMask: [s.dataMask * clear] };
}`;

/** Couleurs : sol nu (brun) → végétation dense (vert foncé) ; nuages en gris clair */
const IMAGE_SCRIPT = `//VERSION=3
function setup() {
  return { input: [{ bands: ["B04", "B08", "SCL", "dataMask"] }], output: { bands: 4, sampleType: "UINT8" } };
}
const ramp = [
  [0.0, [166, 97, 26]],
  [0.2, [223, 194, 125]],
  [0.35, [245, 236, 160]],
  [0.5, [166, 217, 106]],
  [0.65, [76, 166, 76]],
  [0.8, [27, 94, 32]]
];
function color(v) {
  if (v <= ramp[0][0]) return ramp[0][1];
  for (let i = 1; i < ramp.length; i++) {
    if (v <= ramp[i][0]) {
      const a = ramp[i - 1], b = ramp[i], t = (v - a[0]) / (b[0] - a[0]);
      return [0, 1, 2].map(k => Math.round(a[1][k] + t * (b[1][k] - a[1][k])));
    }
  }
  return ramp[ramp.length - 1][1];
}
function evaluatePixel(s) {
  if (!s.dataMask) return [0, 0, 0, 0];
  if (!${CLEAR}.includes(s.SCL)) return [220, 220, 220, 255];
  const ndvi = (s.B08 + s.B04) === 0 ? 0 : (s.B08 - s.B04) / (s.B08 + s.B04);
  const c = color(ndvi);
  return [c[0], c[1], c[2], 255];
}`;

/* ---------- Requêtes ---------- */

export interface NdviPoint {
  /** Date du passage (AAAA-MM-JJ, début de l'intervalle de 5 jours) */
  date: string;
  mean: number;
  min: number;
  max: number;
  /** Part du champ visible sans nuage (0–1) */
  clear: number;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

async function ndviSeries(field: Field, from: Date, to: Date): Promise<NdviPoint[]> {
  const res = await fetch(STATS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await getToken()}` },
    body: JSON.stringify({
      input: {
        bounds: bounds(field),
        data: [{ type: 'sentinel-2-l2a', dataFilter: { mosaickingOrder: 'leastCC' } }],
      },
      aggregation: {
        timeRange: { from: `${iso(from)}T00:00:00Z`, to: `${iso(to)}T23:59:59Z` },
        aggregationInterval: { of: 'P5D', lastIntervalBehavior: 'SHORTEN' },
        evalscript: STATS_SCRIPT,
        resx: 10,
        resy: 10,
      },
      calculations: { default: {} },
    }),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (!res.ok) {
    console.error('ndvi stats', res.status, (await res.text()).slice(0, 300));
    throw new NdviError(502, 'Le service satellite n’a pas répondu. Réessayez plus tard.');
  }
  const json = (await res.json()) as {
    data?: Array<{
      interval: { from: string };
      outputs?: { ndvi?: { bands?: { B0?: { stats?: Record<string, number> } } } };
    }>;
  };
  const points: NdviPoint[] = [];
  for (const item of json.data ?? []) {
    const s = item.outputs?.ndvi?.bands?.B0?.stats;
    if (!s || !s.sampleCount) continue;
    const clear = (s.sampleCount - (s.noDataCount ?? 0)) / s.sampleCount;
    if (clear < MIN_CLEAR_SHARE || !Number.isFinite(s.mean)) continue;
    const r = (n: number) => Math.round(n * 1000) / 1000;
    points.push({ date: item.interval.from.slice(0, 10), mean: r(s.mean), min: r(s.min), max: r(s.max), clear: r(clear) });
  }
  return points;
}

async function ndviImage(field: Field, date: Date): Promise<string> {
  // Fenêtre de 5 jours autour du passage : l'image la moins nuageuse
  const from = new Date(date.getTime() - 2 * 86400_000);
  const to = new Date(date.getTime() + 3 * 86400_000);
  const xs = field.ring.map((p) => p[0]);
  const ys = field.ring.map((p) => p[1]);
  const spanX = Math.max(...xs) - Math.min(...xs);
  const spanY = Math.max(...ys) - Math.min(...ys);
  // Image au moins aussi grande que l'écran du téléphone : une petite image agrandie par l'app devient floue.
  // Avec NEAREST, chaque pixel satellite de 10 m reste un carré net.
  const scale = IMAGE_MAX_SIDE / Math.max(spanX, spanY);
  const width = Math.max(32, Math.round(spanX * scale));
  const height = Math.max(32, Math.round(spanY * scale));

  const res = await fetch(PROCESS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'image/png', Authorization: `Bearer ${await getToken()}` },
    body: JSON.stringify({
      input: {
        bounds: bounds(field),
        data: [
          {
            type: 'sentinel-2-l2a',
            dataFilter: { timeRange: { from: from.toISOString(), to: to.toISOString() }, mosaickingOrder: 'leastCC' },
            // Pixels de 10 m gardés nets : l'image montre ce que le satellite voit vraiment
            processing: { upsampling: 'NEAREST' },
          },
        ],
      },
      output: { width, height, responses: [{ identifier: 'default', format: { type: 'image/png' } }] },
      evalscript: IMAGE_SCRIPT,
    }),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (!res.ok) {
    console.error('ndvi image', res.status, (await res.text()).slice(0, 300));
    throw new NdviError(502, 'Image satellite indisponible pour cette date.');
  }
  return Buffer.from(await res.arrayBuffer()).toString('base64');
}

/* ---------- Routes ---------- */

/**
 * Le quota Copernicus est réservé aux comptes connectés. Une réponse déjà en cache est servie sans
 * repasser ici : elle ne coûte rien.
 */
async function requireAccount(req: VercelRequest) {
  const admin = getAdmin();
  if (!admin) throw new NdviError(503, 'Service satellite non configuré.');
  await requireUser(req, admin);
}

async function run(req: VercelRequest, res: VercelResponse, work: () => Promise<unknown>) {
  try {
    await requireAccount(req);
    const body = await work();
    // Les images Sentinel-2 arrivent tous les 2 à 5 jours : 12 h de cache suffisent
    res.setHeader('Cache-Control', 'public, s-maxage=43200, stale-while-revalidate=86400');
    res.status(200).json(body);
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store'); // un refus ne doit pas être servi aux suivants
    if (e instanceof HttpError) {
      res.status(e.status).json({ error: e.message });
      return;
    }
    if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
      res.status(504).json({ error: 'Le service satellite met trop de temps à répondre. Réessayez plus tard.' });
      return;
    }
    if (e instanceof NdviError) {
      res.status(e.status).json({ error: e.message });
      return;
    }
    console.error('ndvi:', e);
    res.status(500).json({ error: 'Erreur serveur, réessayez plus tard.' });
  }
}

/** GET /api/v1/ndvi?poly=…&days=180 */
export async function handleNdviSeries(req: VercelRequest, res: VercelResponse) {
  await run(req, res, async () => {
    const field = parseField(req.query.poly);
    const days = Math.min(Math.max(Number(req.query.days) || 180, 30), 365);
    const to = new Date();
    const from = new Date(to.getTime() - days * 86400_000);
    const yearMs = 365 * 86400_000;
    const [current, lastYear] = await Promise.all([
      ndviSeries(field, from, to),
      ndviSeries(field, new Date(from.getTime() - yearMs), new Date(to.getTime() - yearMs)),
    ]);
    return {
      areaHa: Math.round(field.areaHa * 100) / 100,
      from: iso(from),
      to: iso(to),
      current,
      lastYear,
      source: 'Copernicus Sentinel-2 (ESA), traité par Copernicus Data Space Ecosystem',
    };
  });
}

/** GET /api/v1/ndvi-image?poly=…&date=AAAA-MM-JJ */
export async function handleNdviImage(req: VercelRequest, res: VercelResponse) {
  await run(req, res, async () => {
    const field = parseField(req.query.poly);
    const date = new Date(`${String(req.query.date ?? '')}T12:00:00Z`);
    if (Number.isNaN(date.getTime())) throw new NdviError(400, 'Date invalide (AAAA-MM-JJ).');
    return { date: iso(date), png: await ndviImage(field, date) };
  });
}
