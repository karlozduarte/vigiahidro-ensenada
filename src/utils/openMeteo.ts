import type {
  ElevationCrossSample,
  ForecastHorizonHours,
  HorizonWindowSummary,
  HourlyForecastPoint,
  LatLngPoint,
  RegionalForecastBatchPayload,
  RegionalZoneDefinition,
  RegionalZoneForecast,
  SoilMoistureSnapshot,
} from '../types/gis';
import { computeTerrainFromGrid3x3, getSamplingGrid3x3Points } from './geoMath';

const HORIZONS: ForecastHorizonHours[] = [12, 24, 48, 72];
const WEEKDAYS_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

function formatIsoShortLabel(iso: string): string {
  // Expected format: YYYY-MM-DDTHH:MM (already in America/Tijuana local time)
  if (!iso || iso.length < 16) return iso;
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));
  const hour = iso.slice(11, 13);
  const dt = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const wd = Number.isFinite(dt.getUTCDay()) ? WEEKDAYS_ES[dt.getUTCDay()] : '';
  return `${wd} ${hour}h`;
}

function formatIsoDayHour(iso: string): string {
  if (!iso || iso.length < 16) return iso;
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));
  const hhmm = iso.slice(11, 16);
  const dt = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const wd = Number.isFinite(dt.getUTCDay()) ? WEEKDAYS_ES[dt.getUTCDay()] : '';
  return `${wd} ${hhmm}`;
}

function readNearestValidSoil(
  arr: (number | null | undefined)[] | undefined,
  idx: number,
  lookback = 6
): number | null {
  if (!Array.isArray(arr) || arr.length === 0) return null;
  for (let i = Math.min(arr.length - 1, idx); i >= Math.max(0, idx - lookback); i--) {
    const raw = arr[i];
    if (raw === null || raw === undefined) continue;
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 0) return Number(n.toFixed(3));
  }
  return null;
}

function computeBlendedSoil(
  sm01: number | null,
  sm13: number | null,
  sm39: number | null,
  sm927: number | null
): SoilMoistureSnapshot {
  let surfaceWeightedM3: number | null = null;
  if (sm01 !== null || sm13 !== null || sm39 !== null) {
    let weighted = 0;
    let totalW = 0;
    if (sm01 !== null) {
      weighted += sm01 * 1;
      totalW += 1;
    }
    if (sm13 !== null) {
      weighted += sm13 * 2;
      totalW += 2;
    }
    if (sm39 !== null) {
      weighted += sm39 * 6;
      totalW += 6;
    }
    surfaceWeightedM3 = totalW > 0 ? Number((weighted / totalW).toFixed(3)) : null;
  }

  const rootM3 = sm927 !== null ? Number(sm927.toFixed(3)) : null;
  let blendedM3: number | null = null;
  if (surfaceWeightedM3 !== null && rootM3 !== null) {
    blendedM3 = Number((surfaceWeightedM3 * 0.4 + rootM3 * 0.6).toFixed(3));
  } else if (surfaceWeightedM3 !== null) {
    blendedM3 = surfaceWeightedM3;
  } else if (rootM3 !== null) {
    blendedM3 = rootM3;
  }

  return {
    sm0to1cm: sm01,
    sm1to3cm: sm13,
    sm3to9cm: sm39,
    sm9to27cm: sm927,
    surfaceWeightedM3,
    rootM3,
    blendedM3,
  };
}

function parseSingleZoneForecast(
  zoneId: string,
  data: Record<string, unknown>
): RegionalZoneForecast {
  const hourly = (data?.hourly ?? {}) as {
    time?: string[];
    precipitation?: (number | null)[];
    soil_moisture_0_to_1cm?: (number | null)[];
    soil_moisture_1_to_3cm?: (number | null)[];
    soil_moisture_3_to_9cm?: (number | null)[];
    soil_moisture_9_to_27cm?: (number | null)[];
  };
  const current = (data?.current ?? {}) as {
    time?: string;
    precipitation?: number | null;
    temperature_2m?: number | null;
  };

  const times = Array.isArray(hourly.time) ? hourly.time : [];
  const precipArr = Array.isArray(hourly.precipitation) ? hourly.precipitation : [];
  const sm01Arr = hourly.soil_moisture_0_to_1cm;
  const sm13Arr = hourly.soil_moisture_1_to_3cm;
  const sm39Arr = hourly.soil_moisture_3_to_9cm;
  const sm927Arr = hourly.soil_moisture_9_to_27cm;

  const currentHourPrefix =
    typeof current.time === 'string' && current.time.length >= 13
      ? current.time.slice(0, 13)
      : '';
  let endIndex = currentHourPrefix
    ? times.findIndex((t) => t.startsWith(currentHourPrefix))
    : -1;
  if (endIndex < 0) {
    endIndex = Math.min(120, Math.max(0, precipArr.length - 1));
  }

  // Past 5 days (120 h) and past 24 h
  let past5dSum = 0;
  for (let i = Math.max(0, endIndex - 119); i <= endIndex; i++) {
    const v = Number(precipArr[i]);
    if (Number.isFinite(v) && v > 0) past5dSum += v;
  }

  let past24hSum = 0;
  for (let i = Math.max(0, endIndex - 23); i <= endIndex; i++) {
    const v = Number(precipArr[i]);
    if (Number.isFinite(v) && v > 0) past24hSum += v;
  }

  const currentSoil = computeBlendedSoil(
    readNearestValidSoil(sm01Arr, endIndex),
    readNearestValidSoil(sm13Arr, endIndex),
    readNearestValidSoil(sm39Arr, endIndex),
    readNearestValidSoil(sm927Arr, endIndex)
  );

  // Build forward hourly forecast series starting at next hour (up to 72 hours)
  const hourlySeries: HourlyForecastPoint[] = [];
  const futureStart = Math.min(times.length - 1, endIndex + 1);
  const futureEnd = Math.min(times.length - 1, endIndex + 72);
  for (let i = futureStart; i <= futureEnd; i++) {
    const rawP = Number(precipArr[i]);
    const pMm = Number.isFinite(rawP) && rawP > 0 ? Number(rawP.toFixed(1)) : 0;
    const soilAtHour = computeBlendedSoil(
      readNearestValidSoil(sm01Arr, i, 2),
      readNearestValidSoil(sm13Arr, i, 2),
      readNearestValidSoil(sm39Arr, i, 2),
      readNearestValidSoil(sm927Arr, i, 2)
    );
    const iso = times[i] ?? '';
    hourlySeries.push({
      isoTime: iso,
      shortLabel: formatIsoShortLabel(iso),
      hourLabel: iso.length >= 16 ? iso.slice(11, 16) : '',
      precipMm: pMm,
      soilMoistureM3: soilAtHour.blendedM3,
    });
  }

  const windows = {} as Record<ForecastHorizonHours, HorizonWindowSummary>;
  for (const h of HORIZONS) {
    const slice = hourlySeries.slice(0, h);
    let rainSum = 0;
    let peakHourlyMm = 0;
    let peakHourIdx = 0;
    let peakSoilM3: number | null = currentSoil.blendedM3;

    for (let i = 0; i < slice.length; i++) {
      const pt = slice[i];
      rainSum += pt.precipMm;
      if (pt.precipMm > peakHourlyMm) {
        peakHourlyMm = pt.precipMm;
        peakHourIdx = i;
      }
      if (pt.soilMoistureM3 !== null && (peakSoilM3 === null || pt.soilMoistureM3 > peakSoilM3)) {
        peakSoilM3 = pt.soilMoistureM3;
      }
    }

    // Find peak 3-hour rolling window
    let best3hSum = 0;
    let best3hStart = 0;
    const winLen = Math.min(3, slice.length);
    for (let i = 0; i <= slice.length - winLen; i++) {
      let s = 0;
      for (let j = 0; j < winLen; j++) s += slice[i + j].precipMm;
      if (s > best3hSum) {
        best3hSum = s;
        best3hStart = i;
      }
    }

    let peakWindowLabel = 'Sin lluvia prevista';
    let peakHourLabel = '—';
    if (slice.length > 0 && rainSum >= 0.2) {
      const pStart = slice[best3hStart];
      const pEndIdx = Math.min(slice.length - 1, best3hStart + winLen - 1);
      const pEnd = slice[pEndIdx];
      const endHrStr = pEnd.isoTime.length >= 16 ? pEnd.isoTime.slice(11, 16) : pEnd.hourLabel;
      peakWindowLabel =
        best3hStart === pEndIdx
          ? formatIsoDayHour(pStart.isoTime)
          : `${formatIsoDayHour(pStart.isoTime)}–${endHrStr}`;
      peakHourLabel = formatIsoDayHour(slice[peakHourIdx].isoTime);
    }

    windows[h] = {
      horizonHours: h,
      availableHours: slice.length,
      rainMm: Number(rainSum.toFixed(1)),
      peakHourlyMm: Number(peakHourlyMm.toFixed(1)),
      peakHourLabel,
      peakWindowLabel,
      peakWindowRainMm: Number(best3hSum.toFixed(1)),
      peakSoilMoistureM3: peakSoilM3 !== null ? Number(peakSoilM3.toFixed(3)) : null,
    };
  }

  return {
    zoneId,
    past5dMm: Number(past5dSum.toFixed(1)),
    past24hMm: Number(past24hSum.toFixed(1)),
    currentPrecipMmH: Number(
      (typeof current.precipitation === 'number' && Number.isFinite(current.precipitation)
        ? current.precipitation
        : 0
      ).toFixed(1)
    ),
    temperatureC:
      typeof current.temperature_2m === 'number' && Number.isFinite(current.temperature_2m)
        ? Number(current.temperature_2m.toFixed(1))
        : null,
    currentSoil,
    windows,
    hourlySeries,
    timezone: typeof data?.timezone === 'string' ? data.timezone : 'America/Tijuana',
  };
}

/**
 * Fetches batch forecasts for ALL regional zones in a single HTTP request to Open-Meteo Forecast.
 * Strictly uses soil moisture layers with real coverage in Ensenada:
 *   soil_moisture_0_to_1cm, soil_moisture_1_to_3cm, soil_moisture_3_to_9cm, soil_moisture_9_to_27cm
 */
export async function fetchRegionalForecastBatch(
  zones: RegionalZoneDefinition[]
): Promise<RegionalForecastBatchPayload> {
  if (zones.length === 0) {
    throw new Error('No hay zonas definidas para consultar el pronóstico.');
  }

  const latParam = zones.map((z) => z.center.lat.toFixed(4)).join(',');
  const lngParam = zones.map((z) => z.center.lng.toFixed(4)).join(',');
  const url =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${latParam}&longitude=${lngParam}` +
    `&current=precipitation,temperature_2m` +
    `&hourly=precipitation,soil_moisture_0_to_1cm,soil_moisture_1_to_3cm,soil_moisture_3_to_9cm,soil_moisture_9_to_27cm` +
    `&past_days=5&forecast_days=3` +
    `&timezone=America%2FTijuana`;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 16000);
  let response: Response;
  try {
    response = await fetch(url, { mode: 'cors', signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('La consulta batch a Open-Meteo Forecast tardó demasiado.');
    }
    throw new Error('No fue posible conectar con Open-Meteo Forecast.');
  } finally {
    window.clearTimeout(timeoutId);
  }

  if (!response.ok) {
    throw new Error(`Open-Meteo Forecast respondió con estado ${response.status}`);
  }

  const raw = await response.json();
  const results = Array.isArray(raw) ? raw : [raw];
  if (results.length !== zones.length) {
    throw new Error(
      `Respuesta batch incompleta de Open-Meteo (se recibieron ${results.length} de ${zones.length} zonas).`
    );
  }

  const byZoneId: Record<string, RegionalZoneForecast> = {};
  zones.forEach((z, idx) => {
    byZoneId[z.id] = parseSingleZoneForecast(z.id, (results[idx] ?? {}) as Record<string, unknown>);
  });

  const now = new Date();
  const timezone =
    typeof (results[0] as Record<string, unknown>)?.timezone === 'string'
      ? ((results[0] as Record<string, unknown>).timezone as string)
      : 'America/Tijuana';

  return {
    fetchedAtIso: now.toISOString(),
    fetchedAtLabel: now.toLocaleTimeString('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
    }),
    timezone,
    byZoneId,
  };
}

/**
 * Fetches real terrain elevation (Horn 3x3 grid, 9 points per zone) in chunked batch calls
 * respecting Open-Meteo Elevation's 100-coordinate per request limit.
 */
export async function fetchRegionalElevationBatch(
  zones: RegionalZoneDefinition[],
  spacingM = 120
): Promise<Record<string, ElevationCrossSample>> {
  const CHUNK_ZONES = 10; // 10 zones * 9 points = 90 coordinates (< 100 limit)
  const out: Record<string, ElevationCrossSample> = {};

  for (let start = 0; start < zones.length; start += CHUNK_ZONES) {
    const chunk = zones.slice(start, start + CHUNK_ZONES);
    const grids = chunk.map((z) => getSamplingGrid3x3Points(z.center, spacingM));
    const orderedPoints = grids.flatMap((g) => [
      g.nw,
      g.n,
      g.ne,
      g.w,
      g.c,
      g.e,
      g.sw,
      g.s,
      g.se,
    ]);

    const latParam = orderedPoints.map((p) => p.lat.toFixed(5)).join(',');
    const lngParam = orderedPoints.map((p) => p.lng.toFixed(5)).join(',');
    const url = `https://api.open-meteo.com/v1/elevation?latitude=${latParam}&longitude=${lngParam}`;

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 14000);
    let response: Response;
    try {
      response = await fetch(url, { mode: 'cors', signal: controller.signal });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('La consulta batch de elevación tardó demasiado.');
      }
      throw new Error('No fue posible conectar con Open-Meteo Elevation.');
    } finally {
      window.clearTimeout(timeoutId);
    }

    if (!response.ok) {
      throw new Error(`Open-Meteo Elevation respondió con estado ${response.status}`);
    }

    const data = await response.json();
    const elevs = data?.elevation;
    if (!Array.isArray(elevs) || elevs.length !== orderedPoints.length) {
      throw new Error(
        `Respuesta incompleta de elevación (se esperaban ${orderedPoints.length} puntos).`
      );
    }

    chunk.forEach((zone, idx) => {
      const slice = elevs.slice(idx * 9, idx * 9 + 9).map((v: unknown) => {
        const n = Number(v);
        if (!Number.isFinite(n)) {
          throw new Error(`Elevación inválida para la zona ${zone.name}.`);
        }
        return n;
      }) as [number, number, number, number, number, number, number, number, number];
      out[zone.id] = computeTerrainFromGrid3x3(grids[idx], slice);
    });
  }

  return out;
}

/**
 * Fetches a high-resolution 3x3 Horn DEM grid (~30 m spacing, Copernicus DEM via
 * Open-Meteo Elevation) centered at the clicked point, plus an optional 10th coordinate
 * on the nearest major dam/arroyo within 500 m for downstream exposure comparison.
 */
export async function fetchLocalElevation3x3WithRef(
  origin: LatLngPoint,
  hydraulicRefPoint?: LatLngPoint | null,
  spacingM = 30
): Promise<{ terrain: ElevationCrossSample; hydraulicRefElevM: number | null }> {
  const g = getSamplingGrid3x3Points(origin, spacingM);
  const basePts = [g.nw, g.n, g.ne, g.w, g.c, g.e, g.sw, g.s, g.se];
  const ordered = hydraulicRefPoint ? [...basePts, hydraulicRefPoint] : basePts;
  const latParam = ordered.map((p) => p.lat.toFixed(6)).join(',');
  const lngParam = ordered.map((p) => p.lng.toFixed(6)).join(',');
  const url = `https://api.open-meteo.com/v1/elevation?latitude=${latParam}&longitude=${lngParam}`;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 10000);
  let response: Response;
  try {
    response = await fetch(url, { mode: 'cors', signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('La consulta local de elevación (30 m) tardó demasiado.');
    }
    throw new Error('No fue posible conectar con Open-Meteo Elevation.');
  } finally {
    window.clearTimeout(timeoutId);
  }

  if (!response.ok) {
    throw new Error(`Open-Meteo Elevation respondió con estado ${response.status}`);
  }

  const data = await response.json();
  const elevs = data?.elevation;
  if (!Array.isArray(elevs) || elevs.length !== ordered.length) {
    throw new Error(`Respuesta incompleta de elevación (se esperaban ${ordered.length} puntos).`);
  }

  const numeric = elevs.map((v: unknown) => {
    const n = Number(v);
    if (!Number.isFinite(n)) throw new Error('Valor de elevación no válido recibido.');
    return n;
  });

  const terrain = computeTerrainFromGrid3x3(
    g,
    numeric.slice(0, 9) as [number, number, number, number, number, number, number, number, number]
  );
  const hydraulicRefElevM = hydraulicRefPoint && numeric.length >= 10 ? numeric[9] : null;
  return { terrain, hydraulicRefElevM };
}
