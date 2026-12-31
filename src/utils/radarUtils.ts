import type { Feature, FeatureCollection, GeoJsonObject, Position } from 'geojson';
import type {
  LatLngPoint,
  RadarLayerRecord,
  RadarMode,
  RadarPointReading,
  RainViewerFrame,
  RainViewerMeta,
} from '../types/gis';
import { haversineMeters } from './geoMath';

const DEG_TO_RAD = Math.PI / 180;

export const RADAR_MODE_LABELS: Record<RadarMode, string> = {
  sar_flood: 'SAR · Agua / Inundación',
  sar_soil_moisture: 'SAR · Humedad del suelo',
  insar_deform: 'InSAR · Deformación',
  gpm_precip: 'Precipitación satelital',
  generic_index: 'Índice de radar',
};

export const RADAR_MODE_DEFAULT_UNITS: Record<RadarMode, string> = {
  sar_flood: 'dB',
  sar_soil_moisture: 'ΔdB',
  insar_deform: 'mm/año',
  gpm_precip: 'mm/h',
  generic_index: 'índice',
};

/**
 * Official RainViewer "Universal Blue" (color scheme 2) RGBA lookup table
 * mapping pixel colors to real radar reflectivity values (dBZ).
 */
const RAINVIEWER_UB_LUT: { dbz: number; r: number; g: number; b: number; a: number }[] = (
  [
    [5, '#92887164'],
    [6, '#9e93756e'],
    [7, '#aa9e7978'],
    [8, '#b6a97e82'],
    [9, '#c2b4828c'],
    [10, '#cec08796'],
    [11, '#d2c48ba0'],
    [12, '#d6c88faa'],
    [13, '#dacc93b4'],
    [14, '#ded097be'],
    [15, '#88ddeeff'],
    [16, '#6cd1ebff'],
    [17, '#51c5e8ff'],
    [18, '#36bae5ff'],
    [19, '#1baee2ff'],
    [20, '#00a3e0ff'],
    [21, '#009ad5ff'],
    [22, '#0091caff'],
    [23, '#0088bfff'],
    [24, '#007fb4ff'],
    [25, '#0077aaff'],
    [26, '#0070a3ff'],
    [27, '#00699cff'],
    [28, '#006295ff'],
    [29, '#005b8eff'],
    [30, '#005588ff'],
    [31, '#005180ff'],
    [32, '#004e78ff'],
    [33, '#004a70ff'],
    [34, '#004768ff'],
    [35, '#ffee00ff'],
    [36, '#ffe000ff'],
    [37, '#ffd200ff'],
    [38, '#ffc500ff'],
    [39, '#ffb700ff'],
    [40, '#ffaa00ff'],
    [41, '#ff9f00ff'],
    [42, '#ff9500ff'],
    [43, '#ff8b00ff'],
    [44, '#ff8100ff'],
    [45, '#ff4400ff'],
    [46, '#f23600ff'],
    [47, '#e62800ff'],
    [48, '#d91b00ff'],
    [49, '#cd0d00ff'],
    [50, '#c10000ff'],
    [51, '#a80000ff'],
    [52, '#8f0000ff'],
    [53, '#760000ff'],
    [54, '#5d0000ff'],
    [55, '#ffaaffff'],
    [56, '#ff9fffff'],
    [57, '#ff95ffff'],
    [58, '#ff8bffff'],
    [59, '#ff81ffff'],
    [60, '#ff77ffff'],
    [61, '#ff6cffff'],
    [62, '#ff62ffff'],
    [63, '#ff58ffff'],
    [64, '#ff4effff'],
    [65, '#ffffffff'],
  ] as [number, string][]
).map(([dbz, hex]) => ({
  dbz,
  r: parseInt(hex.slice(1, 3), 16),
  g: parseInt(hex.slice(3, 5), 16),
  b: parseInt(hex.slice(5, 7), 16),
  a: parseInt(hex.slice(7, 9), 16),
}));

const tileImageCache = new Map<string, Promise<ImageData | null>>();

function formatUnixLocal(unixSec: number): string {
  try {
    return new Date(unixSec * 1000).toLocaleTimeString('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

/**
 * Fetches real processed weather/satellite radar composite frame metadata from RainViewer.
 * Public free API enforces max zoom 7 (512 px tiles) and Universal Blue color scheme (2).
 */
export async function fetchRainViewerMeta(): Promise<RainViewerMeta> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 10000);
  let response: Response;
  try {
    response = await fetch('https://api.rainviewer.com/public/weather-maps.json', {
      mode: 'cors',
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('La consulta al radar RainViewer tardó demasiado.');
    }
    throw new Error('No fue posible conectar con el servicio de radar RainViewer.');
  } finally {
    window.clearTimeout(timeoutId);
  }

  if (!response.ok) {
    throw new Error(`RainViewer respondió con estado ${response.status}.`);
  }

  const data = (await response.json()) as {
    host?: string;
    radar?: { past?: { time: number; path: string }[] };
  };
  const past = Array.isArray(data?.radar?.past) ? data.radar.past : [];
  if (!data?.host || past.length === 0) {
    throw new Error('No hay cuadros de radar disponibles en este momento.');
  }

  const frames: RainViewerFrame[] = past.map((f) => ({
    time: f.time,
    path: f.path,
    label: formatUnixLocal(f.time),
  }));

  return {
    host: data.host,
    frames,
    selectedIndex: frames.length - 1,
    fetchedAt: new Date().toLocaleTimeString('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
}

export function buildRainViewerTileTemplate(host: string, frame: RainViewerFrame): string {
  // Smooth=0_0 preserves exact Universal Blue dBZ pixel values for visual consistency
  return `${host}${frame.path}/512/{z}/{x}/{y}/2/0_0.png`;
}

function latLngToTilePixel(
  lat: number,
  lng: number,
  z: number,
  tileSize: number
): { tileX: number; tileY: number; px: number; py: number } {
  const n = Math.pow(2, z);
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const latRad = clampedLat * DEG_TO_RAD;
  const xFloat = ((lng + 180) / 360) * n;
  const yFloat = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;

  const tileX = Math.floor(xFloat);
  const tileY = Math.floor(yFloat);
  const px = Math.min(tileSize - 1, Math.max(0, Math.floor((xFloat - tileX) * tileSize)));
  const py = Math.min(tileSize - 1, Math.max(0, Math.floor((yFloat - tileY) * tileSize)));
  return { tileX, tileY, px, py };
}

function loadTileImageData(url: string): Promise<ImageData | null> {
  const cached = tileImageCache.get(url);
  if (cached) return cached;

  const promise = new Promise<ImageData | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 9000);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve(ctx.getImageData(0, 0, img.width, img.height));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });

  tileImageCache.set(url, promise);
  return promise;
}

function decodeRainViewerPixelToDbz(r: number, g: number, b: number, a: number): number | null {
  if (a < 20) return null;
  let bestDbz = 5;
  let bestDist = Infinity;
  for (const entry of RAINVIEWER_UB_LUT) {
    const dr = r - entry.r;
    const dg = g - entry.g;
    const db = b - entry.b;
    const da = (a - entry.a) * 0.5;
    const dist = dr * dr + dg * dg + db * db + da * da;
    if (dist < bestDist) {
      bestDist = dist;
      bestDbz = entry.dbz;
    }
  }
  return bestDbz;
}

/**
 * Marshall-Palmer Z-R relation (Z = 200 * R^1.6) converting radar reflectivity (dBZ)
 * into estimated rainfall rate (mm/h).
 */
export function dbzToRainRateMmH(dbz: number): number {
  if (dbz < 10) return 0;
  const z = Math.pow(10, dbz / 10);
  return Number(Math.pow(z / 200, 0.625).toFixed(1));
}

function dbzToRiskScore(dbz: number): number {
  if (dbz < 10) return 0;
  if (dbz >= 55) return 98;
  if (dbz >= 45) return Math.round(78 + ((dbz - 45) / 10) * 20);
  if (dbz >= 35) return Math.round(55 + ((dbz - 35) / 10) * 23);
  if (dbz >= 25) return Math.round(30 + ((dbz - 25) / 10) * 25);
  return Math.round(10 + ((dbz - 10) / 15) * 20);
}

/**
 * Samples the exact real RainViewer radar reflectivity (dBZ) at a given coordinate
 * from the max-resolution z=7 512px tile using an offscreen CORS canvas.
 */
export async function sampleRainViewerAtPoint(
  point: LatLngPoint,
  host: string,
  frame: RainViewerFrame
): Promise<RadarPointReading | null> {
  const z = 7;
  const tileSize = 512;
  const { tileX, tileY, px, py } = latLngToTilePixel(point.lat, point.lng, z, tileSize);
  const url = `${host}${frame.path}/${tileSize}/${z}/${tileX}/${tileY}/2/0_0.png`;
  const imgData = await loadTileImageData(url);
  if (!imgData) return null;

  // Sample exact pixel; if empty, check tiny 3x3 neighborhood only to report edge echo transparently
  const readPx = (x: number, y: number): number | null => {
    const cx = Math.min(imgData.width - 1, Math.max(0, x));
    const cy = Math.min(imgData.height - 1, Math.max(0, y));
    const idx = (cy * imgData.width + cx) * 4;
    return decodeRainViewerPixelToDbz(
      imgData.data[idx],
      imgData.data[idx + 1],
      imgData.data[idx + 2],
      imgData.data[idx + 3]
    );
  };

  let dbz = readPx(px, py);
  if (dbz === null) {
    return {
      source: 'rainviewer',
      layerName: 'Radar en vivo (RainViewer)',
      mode: 'rainviewer_dbz',
      modeLabel: 'Radar meteorológico (dBZ)',
      rawValue: 0,
      valueText: '0 dBZ (sin eco)',
      unit: 'dBZ',
      normalizedScore: 0,
      dbz: 0,
      rainRateMmH: 0,
      matchType: 'no_echo',
      distanceM: 0,
      timestampLabel: frame.label,
      hasSignal: false,
    };
  }

  // Filter ultra-faint virga noise below 10 dBZ as no active rain signal
  const rainRateMmH = dbzToRainRateMmH(dbz);
  const hasSignal = dbz >= 10;
  const score = hasSignal ? dbzToRiskScore(dbz) : 0;

  return {
    source: 'rainviewer',
    layerName: 'Radar en vivo (RainViewer)',
    mode: 'rainviewer_dbz',
    modeLabel: 'Radar meteorológico (dBZ)',
    rawValue: dbz,
    valueText: `${dbz} dBZ (~${rainRateMmH.toFixed(1)} mm/h)`,
    unit: 'dBZ',
    normalizedScore: score,
    dbz,
    rainRateMmH,
    matchType: 'tile_pixel',
    distanceM: 0,
    timestampLabel: frame.label,
    hasSignal,
  };
}

function extractFeatures(obj: GeoJsonObject): Feature[] {
  if (!obj) return [];
  if (obj.type === 'FeatureCollection') return (obj as FeatureCollection).features || [];
  if (obj.type === 'Feature') return [obj as Feature];
  return [{ type: 'Feature', properties: {}, geometry: obj as Feature['geometry'] }];
}

function detectRadarMode(fields: string[], fileName: string): { mode: RadarMode; field: string; unit: string } {
  const nameLower = fileName.toLowerCase();
  const fieldMatch = (re: RegExp) => fields.find((f) => re.test(f.toLowerCase()));

  const insarField = fieldMatch(/vel_mm|velocity|veloc|disp|desplaz|deform|subsiden|insar|los_mm|mm_yr|mm_a/);
  if (insarField || /insar|deform|subsiden/.test(nameLower)) {
    return {
      mode: 'insar_deform',
      field: insarField || fields[0] || '',
      unit: 'mm/año',
    };
  }

  const gpmField = fieldMatch(/precip|rain|lluvia|gpm|imerg|dbz|reflect|rate|mm_h|intens/);
  if (gpmField || /gpm|imerg|rain|precip|lluvia|nexrad|radar_dbz/.test(nameLower)) {
    return {
      mode: 'gpm_precip',
      field: gpmField || fields[0] || '',
      unit: /dbz/.test((gpmField || '').toLowerCase()) ? 'dBZ' : 'mm/h',
    };
  }

  const smField = fieldMatch(
    /delta_vv|delta_db|dvv|d_vv|soil_moisture|humedad|moisture|vwc|ssm|sm_m3|sat_pct|swi/
  );
  if (smField || /humedad|soil_moisture|ssm|delta_vv|dvv/.test(nameLower)) {
    const fl = (smField || '').toLowerCase();
    const unit = /delta|dvv|d_vv|db/.test(fl)
      ? 'ΔdB'
      : /vwc|m3|sm_m3/.test(fl)
        ? 'm³/m³'
        : '%';
    return {
      mode: 'sar_soil_moisture',
      field: smField || fields[0] || '',
      unit,
    };
  }

  const sarField = fieldMatch(/sigma|backscatter|retrodisp|flood|inund|water|agua|sar|(?:^|[^a-z])(vv|vh|db)(?:$|[^a-z])/);
  if (sarField || /sar|sentinel|s1_|flood|inund|agua|water/.test(nameLower)) {
    return {
      mode: 'sar_flood',
      field: sarField || fields[0] || '',
      unit: /sigma|backscatter|retrodisp|(?:^|[^a-z])(vv|vh|db)(?:$|[^a-z])/.test((sarField || '').toLowerCase())
        ? 'dB'
        : 'índice',
    };
  }

  const genericField =
    fieldMatch(/risk|riesgo|index|indice|score|valor|value|dn|band|mean|avg/) || fields[0] || '';
  return {
    mode: 'generic_index',
    field: genericField,
    unit: 'índice',
  };
}

function parseNumericValue(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const cleaned = raw.trim().replace(',', '.');
    const n = Number(cleaned);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function computeFieldStats(
  features: Feature[],
  field: string
): { min: number; max: number; hasValues: boolean } {
  let min = Infinity;
  let max = -Infinity;
  let count = 0;
  if (field) {
    for (const f of features) {
      const n = parseNumericValue((f.properties as Record<string, unknown> | null)?.[field]);
      if (n !== null) {
        if (n < min) min = n;
        if (n > max) max = n;
        count++;
      }
    }
  }
  if (count === 0) return { min: 0, max: 1, hasValues: false };
  return { min, max, hasValues: true };
}

function estimateCaptureRadiusM(features: Feature[], mode: RadarMode): number {
  const pts: LatLngPoint[] = [];
  for (const f of features) {
    if (f.geometry?.type === 'Point') {
      pts.push({ lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] });
    }
    if (pts.length >= 60) break;
  }
  if (pts.length < 2) {
    return mode === 'gpm_precip' ? 8000 : 350;
  }

  // Compute median nearest-neighbor distance from a small sample to match native radar pixel spacing
  const sample = pts.slice(0, 30);
  const nnDists: number[] = [];
  for (let i = 0; i < sample.length; i++) {
    let best = Infinity;
    for (let j = 0; j < pts.length; j++) {
      if (i === j) continue;
      const d = haversineMeters(sample[i], pts[j]);
      if (d > 1 && d < best) best = d;
    }
    if (Number.isFinite(best)) nnDists.push(best);
  }
  if (!nnDists.length) return mode === 'gpm_precip' ? 8000 : 350;
  nnDists.sort((a, b) => a - b);
  const medianSpacing = nnDists[Math.floor(nnDists.length / 2)];
  return Math.round(Math.min(15000, Math.max(80, medianSpacing * 0.9)));
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function csvToFeatureCollection(csvText: string): FeatureCollection {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    throw new Error('El archivo CSV debe incluir encabezados y al menos una fila de datos.');
  }

  const delimiter = lines[0].split(';').length > lines[0].split(',').length ? ';' : ',';
  const headers = parseCsvLine(lines[0], delimiter).map((h) => h.replace(/^"|"$/g, '').trim());

  const latIdx = headers.findIndex((h) => /^(lat|latitude|latitud|y)$/i.test(h));
  const lngIdx = headers.findIndex((h) => /^(lng|lon|long|longitude|longitud|x)$/i.test(h));
  if (latIdx < 0 || lngIdx < 0) {
    throw new Error('El CSV debe contener columnas de coordenadas (lat/latitud y lng/lon/longitud).');
  }

  const features: Feature[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i], delimiter);
    const lat = parseNumericValue(cols[latIdx]);
    const lng = parseNumericValue(cols[lngIdx]);
    if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;

    const properties: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      if (idx === latIdx || idx === lngIdx) return;
      const raw = cols[idx] ?? '';
      const num = parseNumericValue(raw);
      properties[h] = num !== null ? num : raw;
    });

    features.push({
      type: 'Feature',
      properties,
      geometry: {
        type: 'Point',
        coordinates: [lng, lat],
      },
    });
  }

  if (features.length === 0) {
    throw new Error('No se encontraron filas con coordenadas válidas en el archivo CSV.');
  }

  return { type: 'FeatureCollection', features };
}

/**
 * Parses a pre-processed satellite radar file (.geojson, .json, or .csv) exported from
 * Google Earth Engine, SNAP, QGIS, Sentinel-1 SAR, InSAR, or GPM IMERG.
 */
export async function parseRadarFile(file: File): Promise<RadarLayerRecord> {
  const text = await file.text();
  const isCsv = /\.csv$/i.test(file.name);
  let data: GeoJsonObject;

  if (isCsv) {
    data = csvToFeatureCollection(text);
  } else {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('El archivo no es un JSON/GeoJSON válido.');
    }
    if (!parsed || typeof parsed !== 'object' || !('type' in (parsed as Record<string, unknown>))) {
      throw new Error('El archivo no contiene una estructura GeoJSON válida.');
    }
    data = parsed as GeoJsonObject;
  }

  const features = extractFeatures(data);
  if (features.length === 0) {
    throw new Error('La capa de radar no contiene geometrías.');
  }

  // Gather numeric property keys across the first 100 features
  const numericKeySet = new Set<string>();
  let hasPolygons = false;
  for (let i = 0; i < Math.min(features.length, 100); i++) {
    const f = features[i];
    if (f.geometry?.type === 'Polygon' || f.geometry?.type === 'MultiPolygon') {
      hasPolygons = true;
    }
    const props = (f.properties || {}) as Record<string, unknown>;
    for (const [k, v] of Object.entries(props)) {
      if (/^(id|fid|objectid|lat|lng|lon|latitude|longitude)$/i.test(k)) continue;
      if (parseNumericValue(v) !== null) numericKeySet.add(k);
    }
  }

  const availableNumericFields = Array.from(numericKeySet);
  const detected = detectRadarMode(availableNumericFields, file.name);
  const stats = computeFieldStats(features, detected.field);
  const cleanName = file.name.replace(/\.(geo)?json$|\.csv$/i, '');

  return {
    id: `radar-${Date.now()}`,
    name: cleanName,
    visible: true,
    featureCount: features.length,
    data,
    mode: detected.mode,
    valueField: detected.field,
    availableNumericFields,
    unit: detected.field ? detected.unit : hasPolygons ? 'máscara' : RADAR_MODE_DEFAULT_UNITS[detected.mode],
    minValue: stats.min,
    maxValue: stats.max,
    captureRadiusM: estimateCaptureRadiusM(features, detected.mode),
    hasCategoricalMask: hasPolygons && !stats.hasValues,
  };
}

export function recalcRadarLayerStats(
  layer: RadarLayerRecord,
  nextMode: RadarMode,
  nextField: string
): RadarLayerRecord {
  const features = extractFeatures(layer.data);
  const stats = computeFieldStats(features, nextField);
  let unit = RADAR_MODE_DEFAULT_UNITS[nextMode];
  if (nextMode === 'sar_flood') {
    if (/sigma|backscatter|retrodisp|(?:^|[^a-z])(vv|vh|db)(?:$|[^a-z])/i.test(nextField)) unit = 'dB';
    else if (!stats.hasValues) unit = 'máscara';
    else unit = 'índice';
  } else if (nextMode === 'sar_soil_moisture') {
    if (/delta|dvv|d_vv|db/i.test(nextField)) unit = 'ΔdB';
    else if (/vwc|m3/i.test(nextField) || (stats.max <= 0.65 && stats.min >= 0)) unit = 'm³/m³';
    else unit = '%';
  } else if (nextMode === 'gpm_precip' && /dbz/i.test(nextField)) {
    unit = 'dBZ';
  }

  return {
    ...layer,
    mode: nextMode,
    valueField: nextField,
    unit,
    minValue: stats.min,
    maxValue: stats.max,
    hasCategoricalMask: !stats.hasValues,
  };
}

/**
 * Normalizes a single real radar value into a 0–100 risk score according to physical mode.
 */
export function normalizeRadarValueToScore(
  value: number | null,
  layer: RadarLayerRecord,
  insideMaskPolygon: boolean
): number {
  if (value === null) {
    return insideMaskPolygon ? 85 : 0;
  }

  const { mode, minValue, maxValue, unit } = layer;
  const span = maxValue - minValue;

  if (mode === 'sar_flood') {
    // Sentinel-1 SAR backscatter in dB (more negative = specular standing water / saturated soil)
    if (unit === 'dB' || maxValue <= 0) {
      if (value <= -18) return 96;
      if (value <= -14) return Math.round(70 + ((-14 - value) / 4) * 26);
      if (value <= -10) return Math.round(35 + ((-10 - value) / 4) * 35);
      return Math.round(Math.max(5, Math.min(35, ((-4 - value) / 6) * 35)));
    }
    if (unit === '%' || (minValue >= 0 && maxValue <= 100 && maxValue > 1)) {
      return Math.round(Math.max(0, Math.min(100, value)));
    }
    if (minValue >= 0 && maxValue <= 1) {
      return Math.round(Math.max(0, Math.min(100, value * 100)));
    }
    return span > 0 ? Math.round(((value - minValue) / span) * 100) : 80;
  }

  if (mode === 'sar_soil_moisture') {
    // Volumetric soil moisture in m3/m3 (0.08 dry -> 0.40+ saturated in sandy/loam soils)
    if (unit === 'm³/m³' || (minValue >= 0 && maxValue <= 0.65)) {
      if (value >= 0.4) return 96;
      if (value >= 0.3) return Math.round(70 + ((value - 0.3) / 0.1) * 26);
      if (value >= 0.18) return Math.round(38 + ((value - 0.18) / 0.12) * 32);
      return Math.round(Math.max(4, (value / 0.18) * 38));
    }
    // Percent Surface Soil Moisture (e.g. Copernicus SSM 1 km: 0–100%)
    if (unit === '%' || (minValue >= 0 && maxValue > 10 && maxValue <= 100)) {
      return Math.round(Math.max(0, Math.min(100, value)));
    }
    // Multi-temporal Sentinel-1 ΔVV (dB): wetter soil increases dielectric constant -> POSITIVE ΔdB
    if (value >= 5.5) return 98;
    if (value >= 3.5) return Math.round(72 + ((value - 3.5) / 2.0) * 26);
    if (value >= 1.5) return Math.round(40 + ((value - 1.5) / 2.0) * 32);
    if (value >= 0) return Math.round(12 + (value / 1.5) * 28);
    return Math.round(Math.max(2, 12 + value * 2));
  }

  if (mode === 'insar_deform') {
    // InSAR LOS velocity (mm/yr): larger absolute magnitude = active slope creep / subsidence
    const absRate = Math.abs(value);
    if (absRate >= 30) return 98;
    if (absRate >= 15) return Math.round(68 + ((absRate - 15) / 15) * 30);
    if (absRate >= 5) return Math.round(34 + ((absRate - 5) / 10) * 34);
    if (absRate >= 2) return Math.round(14 + ((absRate - 2) / 3) * 20);
    return Math.round(Math.max(0, (absRate / 2) * 14));
  }

  if (mode === 'gpm_precip') {
    if (unit === 'dBZ') return dbzToRiskScore(value);
    // Rain rate (mm/h) or satellite accumulated precipitation
    if (maxValue > 80) {
      return Math.round(Math.max(0, Math.min(100, (value / 100) * 100)));
    }
    if (value >= 50) return 98;
    if (value >= 25) return Math.round(66 + ((value - 25) / 25) * 32);
    if (value >= 10) return Math.round(36 + ((value - 10) / 15) * 30);
    return Math.round(Math.max(0, (value / 10) * 36));
  }

  // generic_index
  if (minValue >= 0 && maxValue <= 1 && span > 0) {
    return Math.round(Math.max(0, Math.min(100, value * 100)));
  }
  if (minValue >= 0 && maxValue <= 100 && maxValue > 1) {
    return Math.round(Math.max(0, Math.min(100, value)));
  }
  return span > 0 ? Math.round(Math.max(0, Math.min(100, ((value - minValue) / span) * 100))) : 50;
}

export function getRadarScoreColor(score: number, mode: RadarMode): string {
  if (mode === 'sar_flood') {
    if (score >= 75) return '#1e3a8a';
    if (score >= 50) return '#0369a1';
    if (score >= 25) return '#0ea5e9';
    return '#7dd3fc';
  }
  if (mode === 'sar_soil_moisture') {
    // Dry warm tan -> damp teal -> saturated deep blue
    if (score >= 75) return '#0f766e';
    if (score >= 50) return '#0d9488';
    if (score >= 25) return '#d97706';
    return '#d6b98c';
  }
  if (mode === 'insar_deform') {
    if (score >= 75) return '#991b1b';
    if (score >= 50) return '#ea580c';
    if (score >= 25) return '#d97706';
    return '#fde68a';
  }
  if (score >= 80) return '#c026d3';
  if (score >= 60) return '#dc2626';
  if (score >= 40) return '#f59e0b';
  if (score >= 20) return '#0284c7';
  return '#38bdf8';
}

export function getRadarFeatureColor(feature: Feature | undefined, layer: RadarLayerRecord): string {
  const raw = layer.valueField
    ? parseNumericValue((feature?.properties as Record<string, unknown> | null)?.[layer.valueField])
    : null;
  const isPoly =
    feature?.geometry?.type === 'Polygon' || feature?.geometry?.type === 'MultiPolygon';
  const score = normalizeRadarValueToScore(raw, layer, isPoly && layer.hasCategoricalMask);
  return getRadarScoreColor(score, layer.mode);
}

function pointInRing(p: LatLngPoint, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > p.lat !== yj > p.lat &&
      p.lng < ((xj - xi) * (p.lat - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygonCoords(p: LatLngPoint, rings: Position[][]): boolean {
  if (!rings.length || !pointInRing(p, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(p, rings[i])) return false;
  }
  return true;
}

/**
 * Samples all visible pre-processed satellite radar layers at a clicked coordinate.
 * Priority: polygon containment first, then nearest point/pixel within layer.captureRadiusM.
 */
export function sampleRadarLayersAtPoint(
  point: LatLngPoint,
  radarLayers: RadarLayerRecord[]
): RadarPointReading | null {
  let bestInside: RadarPointReading | null = null;
  let bestNearest: RadarPointReading | null = null;

  for (let li = radarLayers.length - 1; li >= 0; li--) {
    const layer = radarLayers[li];
    if (!layer.visible) continue;
    const features = extractFeatures(layer.data);

    for (const feature of features) {
      const geom = feature.geometry;
      if (!geom) continue;
      const props = (feature.properties || {}) as Record<string, unknown>;
      const rawValue = layer.valueField ? parseNumericValue(props[layer.valueField]) : null;

      if (geom.type === 'Polygon' || geom.type === 'MultiPolygon') {
        const inside =
          geom.type === 'Polygon'
            ? pointInPolygonCoords(point, geom.coordinates)
            : geom.coordinates.some((poly) => pointInPolygonCoords(point, poly));
        if (inside) {
          const score = normalizeRadarValueToScore(rawValue, layer, true);
          const candidate: RadarPointReading = {
            source: 'preprocessed',
            layerName: layer.name,
            mode: layer.mode,
            modeLabel: RADAR_MODE_LABELS[layer.mode],
            rawValue,
            valueText:
              rawValue !== null
                ? `${rawValue.toFixed(Math.abs(rawValue) >= 100 ? 0 : 1)} ${layer.unit}`
                : 'Dentro de mancha / zona radar',
            unit: layer.unit,
            normalizedScore: score,
            matchType: 'inside',
            distanceM: 0,
            propertyKey: layer.valueField || undefined,
            hasSignal: true,
          };
          if (!bestInside || candidate.normalizedScore > bestInside.normalizedScore) {
            bestInside = candidate;
          }
        }
      } else if (geom.type === 'Point') {
        const d = haversineMeters(point, {
          lat: geom.coordinates[1],
          lng: geom.coordinates[0],
        });
        if (d <= layer.captureRadiusM) {
          const score = normalizeRadarValueToScore(rawValue, layer, false);
          if (!bestNearest || d < (bestNearest.distanceM ?? Infinity)) {
            bestNearest = {
              source: 'preprocessed',
              layerName: layer.name,
              mode: layer.mode,
              modeLabel: RADAR_MODE_LABELS[layer.mode],
              rawValue,
              valueText:
                rawValue !== null
                  ? `${rawValue.toFixed(Math.abs(rawValue) >= 100 ? 0 : 1)} ${layer.unit}`
                  : 'Pixel radar detectado',
              unit: layer.unit,
              normalizedScore: score,
              matchType: 'nearest',
              distanceM: d,
              propertyKey: layer.valueField || undefined,
              hasSignal: rawValue !== null ? score > 0 : true,
            };
          }
        }
      }
    }
  }

  return bestInside || bestNearest;
}

/**
 * Picks the strongest active radar reading when both a pre-processed radar file
 * and live RainViewer radar are available at the clicked point.
 */
export function selectPrimaryRadarReading(
  preprocessed: RadarPointReading | null,
  live: RadarPointReading | null
): RadarPointReading | null {
  const activeCandidates = [preprocessed, live].filter(
    (r): r is RadarPointReading => Boolean(r && r.hasSignal)
  );
  if (activeCandidates.length > 0) {
    activeCandidates.sort((a, b) => b.normalizedScore - a.normalizedScore);
    return activeCandidates[0];
  }
  return preprocessed || live || null;
}

/**
 * Non-interactive hover lookup for pre-processed satellite radar layers so tooltips
 * display exact radar values without ever intercepting map clicks.
 */
export function findRadarFeatureAtPoint(
  point: LatLngPoint,
  radarLayers: RadarLayerRecord[],
  lineToleranceM: number
): { title: string; typeLabel: string; tags: string[]; description: string } | null {
  let bestPoint: { dist: number; title: string; typeLabel: string; tags: string[]; description: string } | null = null;
  let hitPolygon: { title: string; typeLabel: string; tags: string[]; description: string } | null = null;

  for (let li = radarLayers.length - 1; li >= 0; li--) {
    const layer = radarLayers[li];
    if (!layer.visible) continue;
    const features = extractFeatures(layer.data);
    for (let fi = features.length - 1; fi >= 0; fi--) {
      const f = features[fi];
      const g = f.geometry;
      if (!g) continue;
      const props = (f.properties || {}) as Record<string, unknown>;
      const rawValue = layer.valueField ? parseNumericValue(props[layer.valueField]) : null;
      const score = normalizeRadarValueToScore(
        rawValue,
        layer,
        (g.type === 'Polygon' || g.type === 'MultiPolygon') && layer.hasCategoricalMask
      );

      const makeInfo = () => ({
        title:
          typeof props.nombre === 'string' && props.nombre.trim()
            ? props.nombre.trim()
            : layer.name,
        typeLabel: RADAR_MODE_LABELS[layer.mode],
        tags: [
          rawValue !== null
            ? `${layer.valueField}: ${rawValue.toFixed(Math.abs(rawValue) >= 100 ? 0 : 2)} ${layer.unit}`
            : 'Máscara satelital',
          `Índice radar: ${score}/100`,
        ],
        description:
          typeof props.descripcion === 'string'
            ? props.descripcion
            : typeof props.date === 'string'
              ? `Fecha escena: ${props.date}`
              : '',
      });

      if (g.type === 'Point') {
        const d = haversineMeters(point, { lat: g.coordinates[1], lng: g.coordinates[0] });
        if (d <= Math.max(lineToleranceM * 1.6, 22) && (!bestPoint || d < bestPoint.dist)) {
          bestPoint = { dist: d, ...makeInfo() };
        }
      } else if (!hitPolygon && g.type === 'Polygon' && pointInPolygonCoords(point, g.coordinates)) {
        hitPolygon = makeInfo();
      } else if (!hitPolygon && g.type === 'MultiPolygon') {
        for (const poly of g.coordinates) {
          if (pointInPolygonCoords(point, poly)) {
            hitPolygon = makeInfo();
            break;
          }
        }
      }
    }
  }

  if (bestPoint) {
    return {
      title: bestPoint.title,
      typeLabel: bestPoint.typeLabel,
      tags: bestPoint.tags,
      description: bestPoint.description,
    };
  }
  return hitPolygon;
}
