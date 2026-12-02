/**
 * Generates authentic, gap-free, non-overlapping Bulgaria territory maps from
 * Public Domain geoBoundaries BGR ADM1 (28 oblasts) using exact polygon union.
 *
 * Produces:
 * - Quick Match map: 11 natural Bulgarian regions
 * - Classic Match map: 18 natural Bulgarian regions
 * - National outline + Danube river + Black Sea coast + accurately projected landmarks
 */
import fs from 'node:fs';
import path from 'node:path';
import polygonClipping from 'polygon-clipping';

interface GeoFeature {
  properties: { shapeName: string; shapeISO: string };
  geometry: {
    type: 'Polygon' | 'MultiPolygon';
    coordinates: number[][][] | number[][][][];
  };
}

const raw = JSON.parse(
  fs.readFileSync(path.resolve('data/geo/geoBoundaries-BGR-ADM1.geojson'), 'utf8')
) as { features: GeoFeature[] };

const byIso = new Map<string, number[][][][]>();
for (const f of raw.features) {
  const mp: number[][][][] =
    f.geometry.type === 'Polygon'
      ? [f.geometry.coordinates as number[][][]]
      : (f.geometry.coordinates as number[][][][]);
  byIso.set(f.properties.shapeISO, mp);
}

// Compute exact bounding box of Bulgaria
let minLon = Infinity;
let maxLon = -Infinity;
let minLat = Infinity;
let maxLat = -Infinity;

for (const mp of byIso.values()) {
  for (const poly of mp) {
    for (const ring of poly) {
      for (const [lon, lat] of ring) {
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
    }
  }
}

// Equirectangular projection corrected for Bulgaria's mean latitude (42.7 deg N)
const meanLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
const cosLat = Math.cos(meanLatRad);
const spanX = (maxLon - minLon) * cosLat;
const spanY = maxLat - minLat;

const WORLD_W = 1000;
const WORLD_H = 650;
const PAD_LEFT = 72;
const PAD_RIGHT = 135; // Room for illustrated Black Sea & compass rose on the east
const PAD_TOP = 64;
const PAD_BOTTOM = 58;

const availW = WORLD_W - PAD_LEFT - PAD_RIGHT;
const availH = WORLD_H - PAD_TOP - PAD_BOTTOM;
const scale = Math.min(availW / spanX, availH / spanY);
const offsetX = PAD_LEFT + (availW - spanX * scale) / 2;
const offsetY = PAD_TOP + (availH - spanY * scale) / 2;

function project(lon: number, lat: number): [number, number] {
  const x = offsetX + (lon - minLon) * cosLat * scale;
  const y = offsetY + (maxLat - lat) * scale;
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

// Douglas-Peucker simplification for crisp organic borders (~20-60 vertices per region)
function simplifyRing(pts: [number, number][], eps: number): [number, number][] {
  if (pts.length <= 4) return pts;
  let maxDist = 0;
  let index = 0;
  const [x1, y1] = pts[0];
  const [x2, y2] = pts[pts.length - 1];
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;

  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i];
    let dist: number;
    if (lenSq === 0) {
      dist = Math.hypot(px - x1, py - y1);
    } else {
      const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
      dist = Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    }
    if (dist > maxDist) {
      maxDist = dist;
      index = i;
    }
  }

  if (maxDist > eps) {
    const left = simplifyRing(pts.slice(0, index + 1), eps);
    const right = simplifyRing(pts.slice(index), eps);
    return [...left.slice(0, -1), ...right];
  }
  return [pts[0], pts[pts.length - 1]];
}

function ringArea(pts: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}

function ringCentroid(pts: [number, number][]): [number, number] {
  let cx = 0;
  let cy = 0;
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    const f = x1 * y2 - x2 * y1;
    a += f;
    cx += (x1 + x2) * f;
    cy += (y1 + y2) * f;
  }
  if (Math.abs(a) < 1e-6) {
    return pts[0];
  }
  return [Math.round((cx / (3 * a)) * 10) / 10, Math.round((cy / (3 * a)) * 10) / 10];
}

interface RegionSpec {
  id: string;
  nameBg: string;
  regionBg: string;
  landmarkBg: string;
  baseValue: number;
  isStrategic: boolean;
  terrain: 'mountain' | 'plain' | 'coast' | 'valley';
  isos: string[];
}

// 11 natural Bulgarian regions for Quick Match (faster expansion, earlier warfare)
const QUICK_REGIONS: RegionSpec[] = [
  { id: 'severozapad', nameBg: 'Видин и Северозапад', regionBg: 'Северозападна България', landmarkBg: 'Баба Вида и Белоградчишките скали', baseValue: 250, isStrategic: false, terrain: 'mountain', isos: ['BG-05', 'BG-12', 'BG-06'] },
  { id: 'sredets', nameBg: 'Средец и Софийско', regionBg: 'Западна България', landmarkBg: 'Витоша и Боянската църква', baseValue: 300, isStrategic: true, terrain: 'valley', isos: ['BG-22', 'BG-23', 'BG-14'] },
  { id: 'pirin_rila', nameBg: 'Рила и Пирин', regionBg: 'Югозападна България', landmarkBg: 'Рилският манастир и Мелник', baseValue: 250, isStrategic: false, terrain: 'mountain', isos: ['BG-10', 'BG-01'] },
  { id: 'dunav_zapad', nameBg: 'Плевен и Ловеч', regionBg: 'Западна Дунавска равнина', landmarkBg: 'Деветашката пещера и Ловешката крепост', baseValue: 250, isStrategic: false, terrain: 'plain', isos: ['BG-15', 'BG-11'] },
  { id: 'tarnovgrad', nameBg: 'Търновград и Балкана', regionBg: 'Централен Предбалкан', landmarkBg: 'Крепост Царевец и Шипка', baseValue: 300, isStrategic: true, terrain: 'mountain', isos: ['BG-04', 'BG-07'] },
  { id: 'dunav_iztok', nameBg: 'Русе и Лудогорие', regionBg: 'Долен Дунав', landmarkBg: 'Крепост Червен и Свещари', baseValue: 250, isStrategic: false, terrain: 'plain', isos: ['BG-18', 'BG-17', 'BG-19'] },
  { id: 'dobrudzha_varna', nameBg: 'Добруджа и Варна', regionBg: 'Северно Черноморие', landmarkBg: 'Нос Калиакра и Мадарският конник', baseValue: 300, isStrategic: false, terrain: 'coast', isos: ['BG-08', 'BG-03', 'BG-27', 'BG-25'] },
  { id: 'trakiya', nameBg: 'Горна Тракия (Пловдив)', regionBg: 'Тракийска низина', landmarkBg: 'Старият Пловдив и река Марица', baseValue: 300, isStrategic: true, terrain: 'plain', isos: ['BG-16', 'BG-13'] },
  { id: 'rodopi', nameBg: 'Родопи', regionBg: 'Южна България', landmarkBg: 'Перперикон и Асеновата крепост', baseValue: 250, isStrategic: false, terrain: 'mountain', isos: ['BG-21', 'BG-09'] },
  { id: 'zagora', nameBg: 'Загора и Долината на розите', regionBg: 'Подбалкански котловини', landmarkBg: 'Казанлъшката гробница и Сините камъни', baseValue: 250, isStrategic: false, terrain: 'valley', isos: ['BG-24', 'BG-20', 'BG-26'] },
  { id: 'strandzha_burgas', nameBg: 'Бургас и Странджа', regionBg: 'Южно Черноморие', landmarkBg: 'Старият Несебър и Созопол', baseValue: 300, isStrategic: false, terrain: 'coast', isos: ['BG-02', 'BG-28'] },
];

// 18 natural Bulgarian regions for Classic Match (deeper expansion & multi-front warfare)
const CLASSIC_REGIONS: RegionSpec[] = [
  { id: 'vidin', nameBg: 'Видинско', regionBg: 'Северозапад', landmarkBg: 'Крепост Баба Вида и Белоградчик', baseValue: 200, isStrategic: false, terrain: 'plain', isos: ['BG-05'] },
  { id: 'montana_vratsa', nameBg: 'Врачански Балкан', regionBg: 'Западен Предбалкан', landmarkBg: 'Врачанският Балкан и Околчица', baseValue: 200, isStrategic: false, terrain: 'mountain', isos: ['BG-12', 'BG-06'] },
  { id: 'pleven', nameBg: 'Плевенско', regionBg: 'Дунавска равнина', landmarkBg: 'Река Вит и Искър', baseValue: 200, isStrategic: false, terrain: 'plain', isos: ['BG-15'] },
  { id: 'lovech', nameBg: 'Ловешко', regionBg: 'Централен Предбалкан', landmarkBg: 'Троянският проход и Ловеч', baseValue: 200, isStrategic: false, terrain: 'mountain', isos: ['BG-11'] },
  { id: 'tarnovo', nameBg: 'Търновград', regionBg: 'Царска столица', landmarkBg: 'Крепост Царевец и Шипка', baseValue: 300, isStrategic: true, terrain: 'mountain', isos: ['BG-04', 'BG-07'] },
  { id: 'ruse_razgrad', nameBg: 'Русе и Лудогорие', regionBg: 'Северна България', landmarkBg: 'Крепост Червен и Свещари', baseValue: 250, isStrategic: false, terrain: 'plain', isos: ['BG-18', 'BG-17'] },
  { id: 'silistra_dobrich', nameBg: 'Добруджа', regionBg: 'Североизточна България', landmarkBg: 'Дръстър и нос Калиакра', baseValue: 250, isStrategic: false, terrain: 'coast', isos: ['BG-19', 'BG-08'] },
  { id: 'shumen_preslav', nameBg: 'Велики Преслав и Шумен', regionBg: 'Старопрестолен край', landmarkBg: 'Мадарският конник и Велики Преслав', baseValue: 300, isStrategic: true, terrain: 'valley', isos: ['BG-27', 'BG-25'] },
  { id: 'varna', nameBg: 'Варненско', regionBg: 'Северно Черноморие', landmarkBg: 'Варненският залив и Аладжа манастир', baseValue: 250, isStrategic: false, terrain: 'coast', isos: ['BG-03'] },
  { id: 'sofia', nameBg: 'Средец (Софийско)', regionBg: 'Западна България', landmarkBg: 'Витоша и Боянската църква', baseValue: 300, isStrategic: true, terrain: 'valley', isos: ['BG-22', 'BG-23', 'BG-14'] },
  { id: 'kyustendil', nameBg: 'Велбъжд (Кюстендилско)', regionBg: 'Струмски край', landmarkBg: 'Рилският манастир и Осогово', baseValue: 200, isStrategic: false, terrain: 'mountain', isos: ['BG-10'] },
  { id: 'pirin', nameBg: 'Пиринско', regionBg: 'Югозападна България', landmarkBg: 'Връх Вихрен и Мелник', baseValue: 250, isStrategic: false, terrain: 'mountain', isos: ['BG-01'] },
  { id: 'plovdiv', nameBg: 'Пловдив и Тракия', regionBg: 'Горнотракийска низина', landmarkBg: 'Седемте тепета и Асеновата крепост', baseValue: 300, isStrategic: true, terrain: 'plain', isos: ['BG-16', 'BG-13'] },
  { id: 'rodopi_zapad', nameBg: 'Западни Родопи', regionBg: 'Родопски масив', landmarkBg: 'Смолянските езера и Триград', baseValue: 200, isStrategic: false, terrain: 'mountain', isos: ['BG-21'] },
  { id: 'rodopi_iztok', nameBg: 'Източни Родопи и Сакар', regionBg: 'Южна Тракия', landmarkBg: 'Перперикон и Татул', baseValue: 250, isStrategic: false, terrain: 'mountain', isos: ['BG-09', 'BG-26'] },
  { id: 'stara_zagora', nameBg: 'Загора', regionBg: 'Долината на розите', landmarkBg: 'Връх Шипка и Казанлък', baseValue: 250, isStrategic: false, terrain: 'valley', isos: ['BG-24'] },
  { id: 'sliven_yambol', nameBg: 'Сливен и Тунджа', regionBg: 'Източна Тракия', landmarkBg: 'Сините камъни и Кабиле', baseValue: 200, isStrategic: false, terrain: 'valley', isos: ['BG-20', 'BG-28'] },
  { id: 'burgas', nameBg: 'Бургас и Странджа', regionBg: 'Южно Черноморие', landmarkBg: 'Старият Несебър и Созопол', baseValue: 250, isStrategic: false, terrain: 'coast', isos: ['BG-02'] },
];

// Check if two raw MultiPolygons share a border (any vertices within 0.025 deg ~ 2.5km)
function polygonsTouch(mpA: number[][][][], mpB: number[][][][]): boolean {
  const ptsA: [number, number][] = [];
  for (const p of mpA) for (const [x, y] of p[0]) ptsA.push([x, y]);
  const ptsB: [number, number][] = [];
  for (const p of mpB) for (const [x, y] of p[0]) ptsB.push([x, y]);

  const tolSq = 0.025 * 0.025;
  for (const [ax, ay] of ptsA) {
    for (const [bx, by] of ptsB) {
      const dx = ax - bx;
      const dy = ay - by;
      if (dx * dx + dy * dy <= tolSq) return true;
    }
  }
  return false;
}

function buildMapSet(specs: RegionSpec[]) {
  const unions: Array<{ spec: RegionSpec; mp: number[][][][]; polygon: [number, number][]; center: [number, number] }> = [];

  for (const spec of specs) {
    const geoms = spec.isos.map((iso) => {
      const g = byIso.get(iso);
      if (!g) throw new Error(`Missing ISO ${iso}`);
      return g as unknown as polygonClipping.Geom;
    });
    const merged = (geoms.length === 1
      ? geoms[0]
      : polygonClipping.union(geoms[0], ...geoms.slice(1))) as number[][][][];

    // Pick largest outer ring (main contiguous region)
    let bestRing: [number, number][] = [];
    let bestArea = -1;
    for (const poly of merged) {
      const projected = poly[0].map(([lon, lat]) => project(lon, lat));
      const a = ringArea(projected);
      if (a > bestArea) {
        bestArea = a;
        bestRing = projected;
      }
    }

    const simplified = simplifyRing(bestRing, 1.35);
    const center = ringCentroid(simplified);
    unions.push({ spec, mp: merged, polygon: simplified, center });
  }

  return unions.map((item, idx) => {
    const neighbors: string[] = [];
    for (let j = 0; j < unions.length; j++) {
      if (idx === j) continue;
      if (polygonsTouch(item.mp, unions[j].mp)) {
        neighbors.push(unions[j].spec.id);
      }
    }
    return {
      id: item.spec.id,
      nameBg: item.spec.nameBg,
      regionBg: item.spec.regionBg,
      landmarkBg: item.spec.landmarkBg,
      baseValue: item.spec.baseValue,
      isStrategic: item.spec.isStrategic,
      isCastleCandidate: true,
      terrain: item.spec.terrain,
      center: item.center,
      polygon: item.polygon,
      neighbors,
    };
  });
}

// Compute exact national outline of Bulgaria by unioning all 28 oblasts
const allGeoms = [...byIso.values()] as unknown as polygonClipping.Geom[];
const nationalUnion = polygonClipping.union(allGeoms[0], ...allGeoms.slice(1)) as number[][][][];
let nationalRing: [number, number][] = [];
let maxNatArea = -1;
for (const poly of nationalUnion) {
  const proj = poly[0].map(([lon, lat]) => project(lon, lat));
  const a = ringArea(proj);
  if (a > maxNatArea) {
    maxNatArea = a;
    nationalRing = proj;
  }
}
const simplifiedOutline = simplifyRing(nationalRing, 1.1);

// Geographically accurate rivers & iconic landmarks (real lat/lon projected through the exact same transform)
const geoFeatures = {
  worldWidth: WORLD_W,
  worldHeight: WORLD_H,
  outline: simplifiedOutline,
  danubeRiver: [
    [22.66, 44.21], [22.88, 43.99], [23.25, 43.82], [23.96, 43.73],
    [24.65, 43.71], [25.35, 43.62], [25.96, 43.85], [26.62, 44.04], [27.26, 44.12],
  ].map(([lon, lat]) => project(lon, lat)),
  maritsaRiver: [
    [23.62, 42.18], [24.33, 42.19], [24.75, 42.15], [25.55, 42.06], [26.19, 41.77],
  ].map(([lon, lat]) => project(lon, lat)),
  iskarRiver: [
    [23.56, 42.33], [23.42, 42.73], [23.75, 43.15], [24.16, 43.45], [24.45, 43.70],
  ].map(([lon, lat]) => project(lon, lat)),
  strumaRiver: [
    [23.15, 42.58], [22.98, 42.26], [23.09, 42.01], [23.28, 41.55],
  ].map(([lon, lat]) => project(lon, lat)),
  yantraRiver: [
    [25.32, 42.87], [25.63, 43.08], [25.72, 43.42], [25.58, 43.64],
  ].map(([lon, lat]) => project(lon, lat)),
  mountainPeaks: [
    // Stara Planina (Balkan Mountains)
    [22.85, 43.42, 11], [23.35, 43.18, 12], [24.05, 42.85, 13], [24.91, 42.72, 15], // Botev
    [25.32, 42.74, 14], [26.05, 42.82, 12], [26.85, 42.85, 11],
    // Rila (Musala 2925m)
    [23.58, 42.18, 18], [23.38, 42.13, 15],
    // Pirin (Vihren 2914m)
    [23.40, 41.77, 17], [23.58, 41.68, 14],
    // Vitosha (Cherni Vrah 2290m)
    [23.28, 42.56, 13],
    // Rhodopes
    [24.18, 41.88, 14], [24.68, 41.65, 15], [25.18, 41.58, 13], [25.62, 41.55, 12],
    // Strandzha
    [27.52, 42.02, 11],
  ].map(([lon, lat, size]) => {
    const [x, y] = project(lon, lat);
    return [x, y, size];
  }),
  landmarks: [
    { id: 'belogradchik', nameBg: 'Белоградчишки скали', kind: 'rocks', pos: project(22.68, 43.62) },
    { id: 'baba_vida', nameBg: 'Баба Вида', kind: 'fortress', pos: project(22.89, 43.99) },
    { id: 'rila_monastery', nameBg: 'Рилски манастир', kind: 'monastery', pos: project(23.34, 42.13) },
    { id: 'boyana', nameBg: 'Боянска църква', kind: 'monastery', pos: project(23.26, 42.64) },
    { id: 'plovdiv_old_town', nameBg: 'Пловдивският стар град', kind: 'fortress', pos: project(24.75, 42.15) },
    { id: 'tsarevets', nameBg: 'Царевец', kind: 'fortress', pos: project(25.65, 43.08) },
    { id: 'shipka', nameBg: 'Паметникът на Шипка', kind: 'monument', pos: project(25.32, 42.75) },
    { id: 'madara', nameBg: 'Мадарски конник', kind: 'rocks', pos: project(27.12, 43.28) },
    { id: 'pobiti_kamani', nameBg: 'Побити камъни', kind: 'rocks', pos: project(27.71, 43.23) },
    { id: 'kaliakra', nameBg: 'Нос Калиакра', kind: 'cape', pos: project(28.46, 43.36) },
    { id: 'nessebar', nameBg: 'Старият Несебър', kind: 'port', pos: project(27.73, 42.66) },
    { id: 'perperikon', nameBg: 'Перперикон', kind: 'fortress', pos: project(25.47, 41.71) },
  ],
};

const quickTerritories = buildMapSet(QUICK_REGIONS);
const classicTerritories = buildMapSet(CLASSIC_REGIONS);

const outDir = path.resolve('packages/shared/src/map');
fs.writeFileSync(
  path.join(outDir, 'bulgariaGeoData.json'),
  JSON.stringify({ geoFeatures, quickTerritories, classicTerritories }, null, 2),
  'utf8'
);

console.log(
  `Generated bulgariaGeoData.json: outline=${simplifiedOutline.length} pts, quick=${quickTerritories.length} regions, classic=${classicTerritories.length} regions`
);
for (const t of quickTerritories) {
  console.log(`  [Q] ${t.id}: ${t.polygon.length}v, neighbors(${t.neighbors.length})=[${t.neighbors.join(',')}]`);
}
for (const t of classicTerritories) {
  console.log(`  [C] ${t.id}: ${t.polygon.length}v, neighbors(${t.neighbors.length})=[${t.neighbors.join(',')}]`);
}
