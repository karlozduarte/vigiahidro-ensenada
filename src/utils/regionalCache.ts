import type {
  RegionalForecastBatchPayload,
  RegionalTerrainCachePayload,
} from '../types/gis';

const TERRAIN_CACHE_KEY = 'ensenada_regional_terrain_v1';
const FORECAST_CACHE_KEY = 'ensenada_regional_forecast_v1';
export const FORECAST_TTL_MS = 30 * 60 * 1000; // 30 minutes

export const TERRAIN_CACHE_VERSION = 1;
export const TERRAIN_SPACING_M = 120;

export function readTerrainCache(): RegionalTerrainCachePayload | null {
  try {
    const raw = window.localStorage.getItem(TERRAIN_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RegionalTerrainCachePayload;
    if (
      !parsed ||
      parsed.version !== TERRAIN_CACHE_VERSION ||
      parsed.spacingM !== TERRAIN_SPACING_M ||
      typeof parsed.byZoneId !== 'object'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeTerrainCache(byZoneId: RegionalTerrainCachePayload['byZoneId']): RegionalTerrainCachePayload {
  const now = new Date();
  const payload: RegionalTerrainCachePayload = {
    version: TERRAIN_CACHE_VERSION,
    spacingM: TERRAIN_SPACING_M,
    savedAtIso: now.toISOString(),
    savedAtLabel: now.toLocaleDateString('es-MX', {
      day: '2-digit',
      month: 'short',
    }),
    byZoneId,
  };
  try {
    window.localStorage.setItem(TERRAIN_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return payload;
}

export function readForecastCache(): {
  payload: RegionalForecastBatchPayload;
  isExpired: boolean;
  ageMinutes: number;
} | null {
  try {
    const raw = window.localStorage.getItem(FORECAST_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RegionalForecastBatchPayload;
    if (!parsed || !parsed.fetchedAtIso || typeof parsed.byZoneId !== 'object') {
      return null;
    }
    const fetchedMs = Date.parse(parsed.fetchedAtIso);
    if (!Number.isFinite(fetchedMs)) return null;
    const ageMs = Math.max(0, Date.now() - fetchedMs);
    return {
      payload: parsed,
      isExpired: ageMs > FORECAST_TTL_MS,
      ageMinutes: Math.floor(ageMs / 60000),
    };
  } catch {
    return null;
  }
}

export function writeForecastCache(payload: RegionalForecastBatchPayload): void {
  try {
    window.localStorage.setItem(FORECAST_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors gracefully
  }
}
