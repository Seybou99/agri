/**
 * Rapport de parcelle en HTML, converti en PDF sur le téléphone (expo-print).
 * Fonctionne sans Internet : aucune image ni police téléchargée, les graphiques sont en SVG.
 */
import { fromLatLon } from 'utm';
import type { ParcelShape } from '@models/ParcelShape';
import type { SoilData } from '@services/agronomy/soilService';
import type { ClimateData } from '@services/agronomy/climateService';
import type { MatchingResult } from '@services/agronomy/matchingEngine';
import type { CropProfit, SourcedValue } from '@/data/rentabiliteMali';
import { getVerdict } from '@utils/verdict';
import { MONTH_NAMES } from '@utils/calendarMonths';
import { shapeInMeters } from '@utils/parcelGeometry';

export interface ReportCrop {
  key: string;
  name: string;
  result: MatchingResult;
  chosen?: boolean;
  seeds?: string[];
  tips?: string[];
}

export interface ReportPdfData {
  generatedAt: Date;
  placeName: string;
  lat: number;
  lng: number;
  surfaceHa: number;
  irrigated: boolean;
  parcelShape?: ParcelShape;
  /** Cultures choisies, de la mieux à la moins adaptée */
  chosen: ReportCrop[];
  /** Toutes les cultures étudiées, de la mieux à la moins adaptée */
  ranking: ReportCrop[];
  soil: SoilData | null;
  soilEstimated: boolean;
  climate: ClimateData | null;
  climateEstimated: boolean;
  harvest: string;
  yieldText: string;
  profits: { name: string; profit: CropProfit }[];
  calendars: { name: string; phases: { phase: string; months: number[] }[] }[];
  apiRecommendations: { culture: string; score: number }[];
  weatherNow?: { temp: number; humidity: number; windSpeed: number } | null;
  /** Rapport relu depuis le téléphone, sans Internet */
  offlineSince?: number | null;
}

/* ---------- Mise en forme ---------- */

const C = {
  primary: '#1B4332',
  accent: '#B6F36B',
  tint: '#DDE8DF',
  field: '#F1F3EE',
  line: '#E1E5DE',
  text: '#16211C',
  muted: '#5B6A61',
  good: '#2D8A4E',
  mid: '#C98A0B',
  bad: '#C2412D',
  rain: '#3B82C4',
};

const esc = (value: unknown) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Nombre à la française (1 402 776,5), sans dépendre de l'Intl du téléphone */
const fr = (n: number, digits = 1) => {
  const factor = 10 ** digits;
  const rounded = Math.round(n * factor) / factor;
  const [int, dec] = Math.abs(rounded).toString().split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  return `${rounded < 0 ? '−' : ''}${grouped}${dec ? `,${dec}` : ''}`;
};

const scoreColor = (score: number) => (score >= 6.5 ? C.good : score >= 5 ? C.mid : C.bad);

const MONTH_SHORT = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

/** 12,68309 → 12°40'59,1" N */
function toDms(value: number, pos: string, neg: string): string {
  const abs = Math.abs(value);
  const d = Math.floor(abs);
  const mFloat = (abs - d) * 60;
  const m = Math.floor(mFloat);
  const s = (mFloat - m) * 60;
  return `${d}°${String(m).padStart(2, '0')}′${fr(s, 1)}″ ${value >= 0 ? pos : neg}`;
}

const bar = (score: number) => {
  const { percent } = getVerdict(score);
  return `<svg class="bar" viewBox="0 0 100 7" preserveAspectRatio="none"><rect width="100" height="7" fill="${C.field}"/>${
    percent > 0 ? `<rect width="${percent}" height="7" fill="${scoreColor(score)}"/>` : ''
  }</svg>`;
};

const section = (title: string, body: string, subtitle?: string) => `
  <section>
    <h2>${esc(title)}</h2>
    ${subtitle ? `<p class="sub">${esc(subtitle)}</p>` : ''}
    ${body}
  </section>`;

const rows = (items: [string, string][]) =>
  `<table class="kv">${items
    .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`)
    .join('')}</table>`;

/* ---------- Dessin du champ ---------- */

function parcelSketch(shape: ParcelShape): string {
  const pts = shapeInMeters(shape);
  const W = 320;
  const H = 240;
  const pad = 52;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const scale = Math.min((W - 2 * pad) / (maxX - minX || 1), (H - 2 * pad) / (maxY - minY || 1));
  const ox = (W - (maxX - minX) * scale) / 2;
  const oy = (H - (maxY - minY) * scale) / 2;
  // Nord en haut : y inversé
  const P = pts.map((p) => ({ x: ox + (p.x - minX) * scale, y: H - (oy + (p.y - minY) * scale) }));
  const cx = P.reduce((s, p) => s + p.x, 0) / P.length;
  const cy = P.reduce((s, p) => s + p.y, 0) / P.length;

  const sides = P.map((a, i) => {
    const b = P[(i + 1) % P.length];
    const meters = Math.hypot(pts[i].x - pts[(i + 1) % pts.length].x, pts[i].y - pts[(i + 1) % pts.length].y);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    // Étiquette poussée vers l'extérieur du champ
    const dx = mx - cx;
    const dy = my - cy;
    const len = Math.hypot(dx, dy) || 1;
    const nx = dx / len;
    const ny = dy / len;
    const anchor = nx > 0.5 ? 'start' : nx < -0.5 ? 'end' : 'middle';
    return `<text x="${mx + nx * 8}" y="${my + ny * 10 + 3}" text-anchor="${anchor}" class="side">${fr(meters, 2)} m</text>`;
  }).join('');

  const labels = P.map((p, i) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    return `<circle cx="${p.x}" cy="${p.y}" r="3.5" fill="${C.primary}"/>
      <text x="${p.x + (dx / len) * 14}" y="${p.y + (dy / len) * 14 + 4}" class="corner">A${i + 1}</text>`;
  }).join('');

  // Barre d'échelle arrondie (10, 20, 50, 100 m…)
  const nice = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
  const target = 70 / scale;
  const scaleM = nice.find((n) => n >= target) ?? 1000;
  const scalePx = scaleM * scale;

  return `
  <svg viewBox="0 0 ${W} ${H}" width="100%" class="sketch">
    <rect x="0" y="0" width="${W}" height="${H}" rx="14" fill="${C.field}"/>
    <polygon points="${P.map((p) => `${p.x},${p.y}`).join(' ')}" fill="${C.accent}" fill-opacity="0.45" stroke="${C.primary}" stroke-width="2"/>
    ${sides}
    ${labels}
    <text x="${cx}" y="${cy + 5}" class="area">${fr(shape.areaHa, 2)} ha</text>
    <g transform="translate(${W - 26},18)">
      <path d="M0 0 L7 18 L0 13 L-7 18 Z" fill="${C.primary}"/>
      <text x="0" y="31" class="north">N</text>
    </g>
    <g transform="translate(14,${H - 16})">
      <rect x="0" y="0" width="${scalePx}" height="4" fill="${C.primary}"/>
      <text x="${scalePx + 6}" y="5" class="scale">${scaleM} m</text>
    </g>
  </svg>`;
}

/* ---------- Pluie et températures (toute l'année) ---------- */

function rainChart(monthly: number[]): string {
  const W = 520;
  const H = 170;
  const top = 18;
  const bottom = 22;
  const max = Math.max(...monthly, 1);
  const step = W / 12;
  const bw = step * 0.62;
  const bars = monthly
    .map((v, i) => {
      const h = ((H - top - bottom) * v) / max;
      const x = i * step + (step - bw) / 2;
      const y = H - bottom - h;
      return `<rect x="${x}" y="${y}" width="${bw}" height="${Math.max(h, 1)}" rx="3" fill="${C.rain}"/>
        <text x="${x + bw / 2}" y="${y - 4}" class="val">${Math.round(v)}</text>
        <text x="${x + bw / 2}" y="${H - 6}" class="month">${MONTH_SHORT[i]}</text>`;
    })
    .join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" class="chart">
    <line x1="0" y1="${H - bottom}" x2="${W}" y2="${H - bottom}" stroke="${C.line}"/>
    ${bars}
  </svg>`;
}

function climateTable(climate: ClimateData): string {
  const line = (label: string, values: number[] | undefined, unit: string) =>
    values
      ? `<tr><th>${label}</th>${values.map((v) => `<td>${fr(v, 0)}</td>`).join('')}<td class="unit">${unit}</td></tr>`
      : '';
  return `<table class="months">
    <tr><th></th>${MONTH_SHORT.map((m) => `<td class="head">${m}</td>`).join('')}<td class="head"></td></tr>
    ${line('Pluie', climate.monthlyRainfall, 'mm')}
    ${line('Max.', climate.monthlyTempMax, '°C')}
    ${line('Moy.', climate.monthlyTempMean, '°C')}
    ${line('Min.', climate.monthlyTempMin, '°C')}
  </table>`;
}

/** Mois de pluie utile (au moins 50 mm) : la saison des pluies */
function rainySeason(monthly: number[]): string {
  const wet = monthly.map((v, i) => (v >= 50 ? i : -1)).filter((i) => i >= 0);
  if (!wet.length) return 'aucun mois au-dessus de 50 mm';
  return `${MONTH_NAMES[wet[0]].toLowerCase()} à ${MONTH_NAMES[wet[wet.length - 1]].toLowerCase()} (${wet.length} mois)`;
}

/* ---------- Calendrier ---------- */

/**
 * Calendrier en SVG : l'impression PDF d'iOS peut retirer les couleurs de fond des cases de tableau,
 * alors qu'un dessin SVG garde toujours ses couleurs.
 */
function calendarGrid(phases: { phase: string; months: number[] }[]): string {
  const now = new Date().getMonth();
  const W = 520;
  const labelW = 150;
  const cell = (W - labelW) / 12;
  const rowH = 22;
  const headH = 20;
  const H = headH + phases.length * rowH;
  const head = MONTH_SHORT.map((m, i) => {
    const x = labelW + i * cell;
    return `${i === now ? `<rect x="${x + 1}" y="1" width="${cell - 2}" height="${headH - 4}" rx="4" fill="${C.accent}"/>` : ''}
      <text x="${x + cell / 2}" y="${headH - 7}" class="gHead">${m}</text>`;
  }).join('');
  const body = phases
    .map((p, r) => {
      const y = headH + r * rowH;
      const cells = MONTH_SHORT.map((_, i) => {
        const on = p.months.includes(i);
        return `<rect x="${labelW + i * cell + 1.5}" y="${y + 2}" width="${cell - 3}" height="${rowH - 4}" rx="4" fill="${on ? C.primary : C.field}"/>`;
      }).join('');
      return `<text x="0" y="${y + rowH / 2 + 4}" class="gLabel">${esc(p.phase)}</text>${cells}`;
    })
    .join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" class="gantt">${head}${body}</svg>`;
}

/** Argile / limon / sable en une barre (SVG : couleurs gardées à l'impression) */
function soilStack(soil: SoilData): string {
  const total = soil.clay + soil.silt + soil.sand || 1;
  const parts = [
    { label: 'Argile', v: soil.clay, fill: '#8C5A3C', text: '#fff' },
    { label: 'Limon', v: soil.silt, fill: '#C4A27A', text: '#fff' },
    { label: 'Sable', v: soil.sand, fill: '#E6CF9C', text: C.text },
  ];
  let x = 0;
  const W = 300;
  const blocks = parts
    .map((p) => {
      const w = (p.v / total) * W;
      const block = `<rect x="${x}" y="0" width="${w}" height="26" fill="${p.fill}"/>${
        w > 54 ? `<text x="${x + w / 2}" y="17" fill="${p.text}" class="sLabel">${p.label} ${Math.round(p.v)}%</text>` : ''
      }`;
      x += w;
      return block;
    })
    .join('');
  return `<svg viewBox="0 0 ${W} 26" width="100%" class="stack"><clipPath id="r"><rect width="${W}" height="26" rx="8"/></clipPath><g clip-path="url(#r)">${blocks}</g></svg>
    <p class="note">${parts.map((p) => `${p.label} ${Math.round(p.v)} %`).join(' · ')}</p>`;
}

/* ---------- Rapport ---------- */

const range = (v: SourcedValue, unit: string) =>
  `${v.min === v.max ? fr(v.min, 2) : `${fr(v.min, 2)} à ${fr(v.max, 2)}`} ${unit}`;

const cfa = (n: number) => `${fr(Math.round(n / 1000) * 1000, 0)} F CFA`;

export function buildReportHtml(d: ReportPdfData): string {
  const best = d.chosen[0];
  const verdict = best ? getVerdict(best.result.score) : null;
  const date = d.generatedAt.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const utm = (() => {
    try {
      const u = fromLatLon(d.lat, d.lng);
      // Zone suivie de N (hémisphère nord), comme sur les plans de concession
      return `X ${fr(u.easting, 0)} · Y ${fr(u.northing, 0)} (zone ${u.zoneNum}${d.lat >= 0 ? 'N' : 'S'})`;
    } catch {
      return '—';
    }
  })();
  const mapsUrl = `https://www.google.com/maps?q=${d.lat.toFixed(6)},${d.lng.toFixed(6)}`;
  const osmUrl = `https://www.openstreetmap.org/?mlat=${d.lat.toFixed(6)}&mlon=${d.lng.toFixed(6)}#map=16/${d.lat.toFixed(5)}/${d.lng.toFixed(5)}`;

  /* Couverture */
  const cover = `
  <header class="cover">
    <svg class="coverBg" preserveAspectRatio="none" viewBox="0 0 100 100"><rect width="100" height="100" fill="${C.primary}"/></svg>
    <div class="brand"><span class="dot"></span>SeneGundo</div>
    <div class="date">Rapport du ${esc(date)}</div>
    <h1>${esc(d.placeName)}</h1>
    <p class="coverMeta">${fr(d.surfaceHa, 2)} ha · ${d.irrigated ? 'Avec irrigation' : 'Sans irrigation'} · ${d.chosen.map((c) => esc(c.name)).join(', ') || 'Aucune culture choisie'}</p>
    ${
      verdict && best
        ? `<div class="verdict">
            <div class="ring" style="--p:${verdict.percent}">
              <svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.9" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="3.2"/>
              <circle cx="18" cy="18" r="15.9" fill="none" stroke="${C.accent}" stroke-width="3.2" stroke-linecap="round"
                stroke-dasharray="${verdict.percent} 100" transform="rotate(-90 18 18)"/></svg>
              <span>${verdict.percent}%</span>
            </div>
            <div>
              <div class="vCrop">${esc(best.name)}</div>
              <div class="vLabel">${esc(verdict.label)}</div>
              <div class="vNote">Aptitude du terrain pour cette culture</div>
            </div>
          </div>`
        : ''
    }
  </header>`;

  const warnings = [
    d.offlineSince
      ? `Rapport relu sans Internet, données enregistrées le ${new Date(d.offlineSince).toLocaleDateString('fr-FR')}.`
      : '',
    d.soilEstimated ? 'Sol estimé : les données de sol de cette parcelle n’ont pas pu être chargées.' : '',
    d.climateEstimated ? 'Climat estimé : les données de pluie et de température n’ont pas pu être chargées.' : '',
  ].filter(Boolean);

  /* Localisation */
  const shape = d.parcelShape;
  const location = section(
    'Localisation',
    `<div class="grid2">
      <div>
        ${rows([
          ['Lieu', esc(d.placeName)],
          ['Latitude', `${d.lat.toFixed(5)}° <span class="muted">· ${toDms(d.lat, 'N', 'S')}</span>`],
          ['Longitude', `${d.lng.toFixed(5)}° <span class="muted">· ${toDms(d.lng, 'E', 'O')}</span>`],
          ['UTM', utm],
          ['Surface', `${fr(d.surfaceHa, 2)} ha${shape ? ' <span class="muted">· calculée avec les bornes</span>' : ''}`],
        ])}
        <p class="links"><a href="${mapsUrl}">Ouvrir dans Google Maps</a> · <a href="${osmUrl}">OpenStreetMap</a></p>
      </div>
      <div>${
        shape
          ? parcelSketch(shape)
          : `<div class="nosketch">Repère unique : aucun contour tracé.<br/><span class="muted">Saisissez les bornes du plan pour dessiner le champ.</span></div>`
      }</div>
    </div>
    ${
      shape
        ? `<h3>Bornes du champ${shape.utmZone ? ` <span class="muted">· UTM zone ${shape.utmZone}N</span>` : ''}</h3>
          <table class="grid">
            <tr><th>Borne</th>${shape.plan ? '<th>X</th><th>Y</th>' : ''}<th>Latitude</th><th>Longitude</th></tr>
            ${shape.corners
              .map(
                (c, i) =>
                  `<tr><td><b>A${i + 1}</b></td>${
                    shape.plan ? `<td>${Math.round(shape.plan[i].x)}</td><td>${Math.round(shape.plan[i].y)}</td>` : ''
                  }<td>${c.lat.toFixed(5)}</td><td>${c.lng.toFixed(5)}</td></tr>`
              )
              .join('')}
          </table>`
        : ''
    }`
  );

  /* Cultures choisies */
  const chosenCards = d.chosen
    .map((c) => {
      const v = getVerdict(c.result.score);
      const parts: [string, number][] = [
        ['Sol', c.result.details.soilScore],
        ['Climat', c.result.details.climateScore],
        ['Eau', c.result.details.waterScore],
      ];
      return `<div class="crop">
        <div class="cropHead">
          <div><div class="cropName">${esc(c.name)}</div><div class="muted">${esc(v.label)}</div></div>
          <div class="pct" style="color:${scoreColor(c.result.score)}">${v.percent}%</div>
        </div>
        ${bar(c.result.score)}
        <table class="parts">${parts
          .map(([label, s]) => `<tr><th>${label}</th><td>${bar(s)}</td><td class="num">${getVerdict(s).percent}%</td></tr>`)
          .join('')}</table>
        ${
          c.result.alerts.length
            ? `<h4>À surveiller</h4><ul class="alerts">${c.result.alerts.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>`
            : ''
        }
        ${
          c.result.recommendations.length
            ? `<h4>Conseils</h4><ul class="tips">${c.result.recommendations.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>`
            : ''
        }
        ${c.seeds?.length ? `<h4>Semences conseillées</h4><p>${c.seeds.map(esc).join(' · ')}</p>` : ''}
        ${c.tips?.length ? `<h4>Bonnes pratiques</h4><ul class="tips">${c.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      </div>`;
    });

  // Le titre reste sur la même page que la première culture
  const head = '<h2>Vos cultures</h2><p class="sub">Note sur 100 : sol 40 %, climat de la saison 40 %, eau 20 %.</p>';
  const cropsSection = d.chosen.length
    ? `<section>${chosenCards.map((card, i) => `<div class="keep">${i === 0 ? head : ''}${card}</div>`).join('')}</section>`
    : '';

  /* Sol */
  const s = d.soil;
  const soilSection = s
    ? section(
        'Sol',
        `<div class="grid2">
          ${rows([
            ['Texture', esc(s.texture.charAt(0).toUpperCase() + s.texture.slice(1))],
            ['pH', fr(s.ph, 1)],
            ['Carbone organique', `${fr(s.organicCarbon, 1)} g/kg`],
            ['Azote total', `${fr(s.nitrogen, 2)} g/kg`],
            ['Phosphore', `${fr(s.phosphorus, 1)} ppm`],
            ['Potassium', `${fr(s.potassium, 1)} ppm`],
          ])}
          <div>
            <h3>Composition</h3>
            ${soilStack(s)}
            <p class="note">Valeurs estimées à partir d’images satellite et de modèles (iSDAsoil, 0–20 cm). Une analyse de sol au laboratoire reste la référence avant d’acheter de l’engrais.</p>
          </div>
        </div>`
      )
    : '';

  /* Climat : toute l'année */
  const cl = d.climate;
  const climateSection = cl
    ? section(
        'Pluie et température sur l’année',
        `<div class="stats">
          <div><b>${fr(cl.annualRainfall, 0)} mm</b><span>pluie par an</span></div>
          <div><b>${fr(cl.averageTemperature, 1)} °C</b><span>température moyenne</span></div>
          <div><b>${esc(rainySeason(cl.monthlyRainfall))}</b><span>saison des pluies (≥ 50 mm/mois)</span></div>
        </div>
        <h3>Pluie par mois (mm), de janvier à décembre</h3>
        ${rainChart(cl.monthlyRainfall)}
        ${climateTable(cl)}
        <p class="note">Normales climatiques 1991–2020 (NASA POWER) : moyenne de 30 ans, une année donnée peut être plus sèche ou plus humide.</p>
        ${
          d.weatherNow
            ? `<p class="note">Au moment du rapport sur la parcelle : ${fr(d.weatherNow.temp, 0)} °C, humidité ${Math.round(d.weatherNow.humidity)} %, vent ${fr(d.weatherNow.windSpeed, 1)} m/s.</p>`
            : ''
        }`
      )
    : '';

  /* Rendement et revenu */
  const profitRows = d.profits
    .map(({ name, profit: p }) => {
      const value = p.min === p.max ? cfa(p.min) : `${cfa(p.min)} à ${cfa(p.max)}`;
      const detail =
        p.rendement && p.prix
          ? `<div class="muted small">${range(p.rendement, 't/ha')}${p.rendement.source ? ` (${esc(p.rendement.source)})` : ' (à confirmer)'} × ${range(p.prix, 'F CFA/kg')}${p.prix.source ? ` (${esc(p.prix.source)})` : ' (à confirmer)'}</div>`
          : '';
      const whole = (n: number) => cfa(n * d.surfaceHa);
      const total = p.min === p.max ? whole(p.min) : `${whole(p.min)} à ${whole(p.max)}`;
      return `<tr><td><b>${esc(name)}</b>${p.verified ? '' : ' <span class="tag">à confirmer</span>'}${detail}</td><td class="num">${value}</td><td class="num">${total}</td></tr>`;
    })
    .join('');
  const economySection = section(
    'Récolte et revenu',
    `${rows([
      ['Récolte prévue', esc(d.harvest)],
      ['Rendement estimé', esc(d.yieldText)],
    ])}
    ${
      profitRows
        ? `<h3>Revenu brut indicatif</h3><table class="grid"><tr><th>Culture</th><th class="num">Par hectare</th><th class="num">Pour ${fr(d.surfaceHa, 2)} ha</th></tr>${profitRows}</table>
           <p class="note">Rendement × prix au producteur, avant les coûts (semences, engrais, main-d’œuvre). Si plusieurs cultures se partagent le champ, chaque montant ne vaut que pour la partie qui leur est consacrée.</p>`
        : ''
    }`
  );

  /* Calendrier */
  // Le titre reste sur la même page que la première culture
  const calendarSection = d.calendars.length
    ? `<section>${d.calendars
        .map(
          (c, i) => `<div class="keep">${
            i === 0
              ? '<h2>Calendrier cultural</h2><p class="sub">Calendrier type au Mali ; le mois en cours est surligné.</p>'
              : ''
          }<h3>${esc(c.name)}</h3>${calendarGrid(c.phases)}</div>`
        )
        .join('')}</section>`
    : '';

  /* Classement complet */
  const rankingSection = d.ranking.length
    ? section(
        'Classement de toutes les cultures',
        `<table class="grid rank">${d.ranking
          .map((c, i) => {
            const v = getVerdict(c.result.score);
            return `<tr${c.chosen ? ' class="mine"' : ''}><td class="num">${i + 1}</td><td><b>${esc(c.name)}</b>${c.chosen ? ' <span class="tag">votre choix</span>' : ''}</td><td>${bar(c.result.score)}</td><td class="num">${v.percent}%</td><td class="muted">${esc(v.label)}</td></tr>`;
          })
          .join('')}</table>
        ${
          d.apiRecommendations.length
            ? `<h3>Cultures suggérées pour la zone</h3><p>${d.apiRecommendations
                .slice(0, 8)
                .map((r) => `${esc(r.culture)} <span class="muted">${r.score}/100</span>`)
                .join(' · ')}</p>`
            : ''
        }`,
        `Même terrain, même climat, ${d.irrigated ? 'avec' : 'sans'} irrigation.`
      )
    : '';

  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"/>
<style>
  @page { size: A4; margin: 14mm 13mm 16mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: -apple-system, 'Helvetica Neue', Roboto, Arial, sans-serif; color: ${C.text}; font-size: 10.5pt; line-height: 1.45; margin: 0; }
  a { color: ${C.primary}; }
  .muted { color: ${C.muted}; }
  .small { font-size: 8.5pt; }
  .cover { position: relative; z-index: 0; overflow: hidden; background: ${C.primary}; color: #fff; border-radius: 18px; padding: 22px 24px 24px; }
  /* Fond vert aussi en SVG : il reste si l'impression retire les couleurs de fond */
  .coverBg { position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: -1; }
  .brand { font-weight: 700; letter-spacing: .2px; display: flex; align-items: center; gap: 8px; font-size: 11pt; }
  .dot { width: 10px; height: 10px; border-radius: 5px; background: ${C.accent}; display: inline-block; }
  .date { float: right; margin-top: -18px; opacity: .75; font-size: 9pt; }
  h1 { font-size: 24pt; line-height: 1.1; letter-spacing: -.6px; margin: 18px 0 6px; }
  .coverMeta { opacity: .85; margin: 0 0 16px; }
  .verdict { display: flex; align-items: center; gap: 16px; background: rgba(255,255,255,.07); border-radius: 14px; padding: 12px 14px; }
  .ring { position: relative; width: 74px; height: 74px; flex: none; }
  .ring svg { width: 74px; height: 74px; }
  .ring span { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 15pt; }
  .vCrop { font-size: 9pt; opacity: .8; text-transform: uppercase; letter-spacing: .6px; }
  .vLabel { font-size: 17pt; font-weight: 700; color: ${C.accent}; letter-spacing: -.3px; }
  .vNote { font-size: 9pt; opacity: .75; }
  .warn { background: #FFF6E5; color: #7A4B00; border-radius: 10px; padding: 8px 12px; margin: 12px 0 0; font-size: 9.5pt; }
  section { margin-top: 20px; }
  h2, h3 { break-after: avoid; }
  .keep, .stats, .kv, .grid2 { break-inside: avoid; }
  h2 { font-size: 14pt; letter-spacing: -.2px; margin: 0 0 2px; padding-bottom: 6px; border-bottom: 2px solid ${C.accent}; display: inline-block; }
  .sub { color: ${C.muted}; margin: 4px 0 8px; font-size: 9.5pt; }
  h3 { font-size: 10.5pt; margin: 14px 0 6px; }
  h4 { font-size: 9.5pt; margin: 10px 0 4px; color: ${C.muted}; text-transform: uppercase; letter-spacing: .5px; }
  .grid2 { display: grid; grid-template-columns: 1.1fr 1fr; gap: 16px; align-items: start; margin-top: 10px; }
  table { border-collapse: collapse; width: 100%; }
  .kv th { text-align: left; font-weight: 500; color: ${C.muted}; padding: 6px 10px 6px 0; width: 42%; vertical-align: top; border-bottom: 1px solid ${C.line}; }
  .kv td { padding: 6px 0; border-bottom: 1px solid ${C.line}; font-weight: 600; }
  .grid { margin-top: 6px; }
  .grid th { text-align: left; font-size: 8.5pt; color: ${C.muted}; font-weight: 600; padding: 6px 8px; background: ${C.field}; }
  .grid td { padding: 7px 8px; border-bottom: 1px solid ${C.line}; vertical-align: middle; }
  .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; font-weight: 600; }
  .links { font-size: 9pt; margin: 8px 0 0; }
  .sketch { display: block; }
  .sketch .side { font-size: 8.5px; fill: ${C.muted}; }
  .sketch .corner { font-size: 9px; font-weight: 700; fill: ${C.primary}; text-anchor: middle; }
  .sketch .area { font-size: 15px; font-weight: 700; fill: ${C.primary}; text-anchor: middle; }
  .sketch .north { font-size: 9px; font-weight: 700; fill: ${C.primary}; text-anchor: middle; }
  .sketch .scale { font-size: 8px; fill: ${C.muted}; }
  .nosketch { background: ${C.field}; border-radius: 14px; padding: 28px 18px; text-align: center; font-size: 9.5pt; }
  .crop { border: 1px solid ${C.line}; border-radius: 14px; padding: 14px 16px; margin-top: 10px; break-inside: avoid; }
  .cropHead { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
  .cropName { font-size: 13pt; font-weight: 700; }
  .pct { font-size: 20pt; font-weight: 700; letter-spacing: -.5px; }
  .bar { display: block; width: 100%; height: 7px; border-radius: 4px; overflow: hidden; }
  .parts { margin-top: 8px; }
  .parts th { text-align: left; font-weight: 500; color: ${C.muted}; width: 60px; padding: 3px 0; font-size: 9pt; }
  .parts td { padding: 3px 0 3px 8px; }
  .parts .num { width: 46px; font-size: 9pt; }
  ul { margin: 0; padding-left: 0; list-style: none; }
  li { position: relative; padding: 3px 0 3px 18px; }
  .alerts li::before { content: "!"; position: absolute; left: 2px; top: 3px; width: 12px; height: 12px; border-radius: 6px; background: ${C.mid}; color: #fff; font-size: 8px; font-weight: 700; text-align: center; line-height: 12px; }
  .tips li::before { content: ""; position: absolute; left: 3px; top: 8px; width: 7px; height: 7px; border-radius: 4px; background: ${C.good}; }
  .stack { display: block; }
  .stack .sLabel { font-size: 9px; font-weight: 600; text-anchor: middle; }
  .note { color: ${C.muted}; font-size: 8.5pt; margin: 8px 0 0; }
  .stats { display: grid; grid-template-columns: 1fr 1fr 1.4fr; gap: 10px; margin-top: 10px; }
  .stats div { background: ${C.field}; border-radius: 12px; padding: 10px 12px; }
  .stats b { display: block; font-size: 14pt; letter-spacing: -.3px; }
  .stats span { color: ${C.muted}; font-size: 8.5pt; }
  .chart .val { font-size: 9px; fill: ${C.text}; text-anchor: middle; font-weight: 600; }
  .chart .month { font-size: 10px; fill: ${C.muted}; text-anchor: middle; }
  .months { margin-top: 4px; font-size: 8.5pt; }
  .months th { text-align: left; color: ${C.muted}; font-weight: 500; padding: 4px 6px 4px 0; }
  .months td { text-align: center; padding: 4px 0; border-bottom: 1px solid ${C.line}; font-variant-numeric: tabular-nums; }
  .months td.head { color: ${C.muted}; font-weight: 600; border-bottom: none; }
  .months td.unit { color: ${C.muted}; text-align: left; padding-left: 6px; }
  .gantt { display: block; margin-bottom: 4px; }
  .gantt .gHead { font-size: 10px; font-weight: 600; fill: ${C.muted}; text-anchor: middle; }
  .gantt .gLabel { font-size: 11px; fill: ${C.text}; }
  .rank td { padding: 5px 8px; }
  .rank td:nth-child(3) { width: 30%; }
  .rank tr.mine td { background: #F6FBEF; }
  .tag { display: inline-block; font-size: 7.5pt; font-weight: 600; color: ${C.primary}; background: ${C.tint}; border-radius: 6px; padding: 1px 6px; }
  footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid ${C.line}; color: ${C.muted}; font-size: 8pt; }
</style></head>
<body>
  ${cover}
  ${warnings.map((w) => `<p class="warn">${esc(w)}</p>`).join('')}
  ${location}
  ${cropsSection}
  ${climateSection}
  ${soilSection}
  ${economySection}
  ${calendarSection}
  ${rankingSection}
  <footer>
    Sources : sol iSDAsoil · climat NASA POWER (normales 1991–2020) · localités RGPH5 (INSTAT) · prix et rendements indiqués ligne par ligne.
    Les fiches de cultures sont en attente de validation par un agronome : ce rapport aide à décider, il ne remplace pas le conseil d’un technicien agricole.
    <br/>Généré par SeneGundo le ${esc(date)}.
  </footer>
</body></html>`;
}
