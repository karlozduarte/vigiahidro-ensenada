import type { GeoJsonObject } from 'geojson';

export type LayerCategory = 'waterway' | 'floodzone' | 'slope' | 'custom';

export interface GisLayerRecord {
  id: string;
  name: string;
  source: 'base' | 'geojson';
  category: LayerCategory;
  visible: boolean;
  featureCount: number;
  data: GeoJsonObject;
  color: string;
  fillColor?: string;
}

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export type TerrainMorphology =
  | 'PLANICIE'
  | 'TERRENO_ONDULADO'
  | 'DEPRESION_CONCAVA'
  | 'LADERA_MODERADA'
  | 'LADERA_PRONUNCIADA'
  | 'ESCARPE_CRITICO';

export type ElevationPointWithZ = LatLngPoint & { elev: number };

export interface ElevationGrid3x3 {
  nw: ElevationPointWithZ;
  n: ElevationPointWithZ;
  ne: ElevationPointWithZ;
  w: ElevationPointWithZ;
  c: ElevationPointWithZ;
  e: ElevationPointWithZ;
  sw: ElevationPointWithZ;
  s: ElevationPointWithZ;
  se: ElevationPointWithZ;
}

export interface ElevationCrossSample {
  center: ElevationPointWithZ;
  north: ElevationPointWithZ;
  south: ElevationPointWithZ;
  east: ElevationPointWithZ;
  west: ElevationPointWithZ;
  grid: ElevationGrid3x3;
  spacingM: number;
  spanNorthSouthM: number;
  spanEastWestM: number;
  slopePct: number;
  slopeDeg: number;
  aspectDeg: number | null;
  aspectLabel: string;
  neighborsMeanElev: number;
  tpiM: number;
  isConcaveDepression: boolean;
  morphology: TerrainMorphology;
  morphologyLabel: string;
  morphologyDetail: string;
}

export interface WaterwayDistanceResult {
  distanceM: number;
  nearestName: string;
  nearestPoint: LatLngPoint;
  insideChannel: boolean;
  featureTag: string;
  featureTypeLabel: string;
  hazardWeight: number;
  hazardTierLabel: string;
  isMajorHydraulic: boolean;
}

export interface DownstreamExposureResult {
  referenceName: string;
  referenceTag: string;
  referenceDistanceM: number;
  referenceElevM: number;
  dropM: number;
  isDownstream: boolean;
}

export interface CliffDistanceResult {
  distanceM: number;
  nearestName: string;
}

export interface SlopeZoneMatch {
  name: string;
  description?: string;
}

export type RiskLevel = 'BAJO' | 'MEDIO' | 'CRITICO';
export type RegionalRiskLevel = 'BAJO' | 'MEDIO' | 'ALTO' | 'CRITICO';
export type HazardMode = 'COMPUESTO' | 'INUNDACION' | 'DESLIZAMIENTO';
export type ForecastHorizonHours = 12 | 24 | 48 | 72;
export type HazardDominant = 'INUNDACION' | 'DESLAVE' | 'COMBINADO' | 'MINIMO';
export type SoilSaturationLevel = 'BAJO' | 'MEDIO' | 'ALTO';

export interface RainViewerFrame {
  time: number;
  path: string;
  label: string;
}

export interface RainViewerMeta {
  host: string;
  frames: RainViewerFrame[];
  selectedIndex: number;
  fetchedAt: string;
}

export interface RadarModeUnused {
  _?: never;
}

export type RadarMode =
  | 'sar_flood'
  | 'sar_soil_moisture'
  | 'insar_deform'
  | 'gpm_precip'
  | 'generic_index';

export interface RadarLayerRecord {
  id: string;
  name: string;
  visible: boolean;
  featureCount: number;
  data: GeoJsonObject;
  mode: RadarMode;
  valueField: string;
  availableNumericFields: string[];
  unit: string;
  minValue: number;
  maxValue: number;
  captureRadiusM: number;
  hasCategoricalMask: boolean;
}

export interface RadarPointReading {
  source: 'preprocessed' | 'rainviewer';
  layerName: string;
  mode: RadarMode | 'rainviewer_dbz';
  modeLabel: string;
  rawValue: number | null;
  valueText: string;
  unit: string;
  normalizedScore: number;
  dbz?: number;
  rainRateMmH?: number;
  matchType: 'inside' | 'nearest' | 'tile_pixel' | 'no_echo';
  distanceM: number | null;
  propertyKey?: string;
  timestampLabel?: string;
  hasSignal: boolean;
}

export interface RiskSubFactorItem {
  id: 'lluvia' | 'saturacion' | 'hidrografia' | 'topografia';
  label: string;
  score: number;
  weightPct: number;
  contribution: number;
  detail: string;
}

export interface RegionalZoneDefinition {
  id: string;
  name: string;
  shortName: string;
  delegation: string;
  sector: 'Urbano / Bahía' | 'Valle Norte' | 'Valle / Sierra' | 'Corredor Sur';
  center: LatLngPoint;
  polygon: [number, number][]; // [lat, lng][] closed ring
  description: string;
}

export interface SoilMoistureSnapshot {
  sm0to1cm: number | null;
  sm1to3cm: number | null;
  sm3to9cm: number | null;
  sm9to27cm: number | null;
  surfaceWeightedM3: number | null; // 0-9 cm weighted average
  rootM3: number | null; // 9-27 cm
  blendedM3: number | null; // 40% surface + 60% root
}

export interface HourlyForecastPoint {
  isoTime: string;
  shortLabel: string; // e.g. "Mié 14h"
  hourLabel: string; // e.g. "14:00"
  precipMm: number;
  soilMoistureM3: number | null;
}

export interface HorizonWindowSummary {
  horizonHours: ForecastHorizonHours;
  availableHours: number;
  rainMm: number;
  peakHourlyMm: number;
  peakHourLabel: string;
  peakWindowLabel: string; // 3-hour window label
  peakWindowRainMm: number;
  peakSoilMoistureM3: number | null;
}

export interface RegionalZoneForecast {
  zoneId: string;
  past5dMm: number;
  past24hMm: number;
  currentPrecipMmH: number;
  temperatureC: number | null;
  currentSoil: SoilMoistureSnapshot;
  windows: Record<ForecastHorizonHours, HorizonWindowSummary>;
  hourlySeries: HourlyForecastPoint[];
  timezone: string;
}

export interface RegionalForecastBatchPayload {
  fetchedAtIso: string;
  fetchedAtLabel: string;
  timezone: string;
  byZoneId: Record<string, RegionalZoneForecast>;
}

export interface RegionalTerrainCachePayload {
  version: number;
  spacingM: number;
  savedAtIso: string;
  savedAtLabel: string;
  byZoneId: Record<string, ElevationCrossSample>;
}

export interface RegionalHydroStats {
  waterway: WaterwayDistanceResult | null;
  cliffDistance: CliffDistanceResult | null;
  inSlopeZone: SlopeZoneMatch | null;
  waterwayCountInside: number;
  waterbodyCountInside: number;
  cliffCountInside: number;
  hasLocalHydroCoverage: boolean;
}

export interface RegionalZoneRiskResult {
  zone: RegionalZoneDefinition;
  terrain: ElevationCrossSample | null;
  hydro: RegionalHydroStats;
  forecast: RegionalZoneForecast | null;
  horizon: HorizonWindowSummary | null;
  compositeScore: number;
  floodScore: number;
  landslideScore: number;
  activeScore: number;
  level: RegionalRiskLevel;
  levelLabel: string;
  primaryCause: string;
  dominant: HazardDominant;
  soilSaturationLevel: SoilSaturationLevel;
  soilSaturationLabel: string;
  effectiveSoilMoistureM3: number | null;
  relativeSaturationPct: number | null;
  subFactors: RiskSubFactorItem[];
  actions: [string, string];
  diagnosis: string;
}

export type BasemapType = 'osm' | 'topo';

export type MapClickMode = 'region' | 'local';

export interface LocalPointInspectionRaw {
  lat: number;
  lng: number;
  zoneId: string;
  terrain: ElevationCrossSample;
  hydraulicRefElevM: number | null;
  liveRadarSample: RadarPointReading | null;
  timestamp: string;
}

export interface LocalPointRiskResult {
  lat: number;
  lng: number;
  timestamp: string;
  zone: RegionalZoneDefinition;
  zoneScoreAtHorizon: number;
  deltaVsZone: number;
  terrain: ElevationCrossSample;
  waterway: WaterwayDistanceResult | null;
  majorWaterwayRef: WaterwayDistanceResult | null;
  downstreamExposure: DownstreamExposureResult | null;
  cliffDistance: CliffDistanceResult | null;
  inSlopeZone: SlopeZoneMatch | null;
  forecast: RegionalZoneForecast | null;
  horizon: HorizonWindowSummary | null;
  liveRadarSample: RadarPointReading | null;
  baseSoilMoistureM3: number | null;
  topoMoistureDeltaM3: number;
  topoMoistureReasons: string[];
  adjustedSoilMoistureM3: number | null;
  relativeSaturationPct: number | null;
  soilSaturationLevel: SoilSaturationLevel;
  soilSaturationLabel: string;
  compositeScore: number;
  floodScore: number;
  landslideScore: number;
  activeScore: number;
  level: RegionalRiskLevel;
  levelLabel: string;
  primaryCause: string;
  dominant: HazardDominant;
  subFactors: RiskSubFactorItem[];
  diagnosis: string;
  actions: [string, string];
}
