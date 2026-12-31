import type { Feature, FeatureCollection, Position } from 'geojson';
import { MAX_LOCAL_BASIN_DISTANCE_M } from '../data/ensenadaLayers';
import type {
  DownstreamExposureResult,
  ElevationCrossSample,
  ForecastHorizonHours,
  GisLayerRecord,
  HazardDominant,
  HazardMode,
  LatLngPoint,
  LocalPointInspectionRaw,
  LocalPointRiskResult,
  RegionalHydroStats,
  RegionalRiskLevel,
  RegionalZoneDefinition,
  RegionalZoneForecast,
  RegionalZoneRiskResult,
  RiskSubFactorItem,
  SoilSaturationLevel,
} from '../types/gis';
import {
  checkInsideSlopeZone,
  minDistanceToCliffs,
  minDistanceToWaterways,
} from './geoMath';

export const REGIONAL_RISK_META: Record<
  RegionalRiskLevel,
  {
    label: string;
    fillHex: string;
    strokeHex: string;
    badgeBg: string;
    badgeText: string;
    badgeBorder: string;
    rangeLabel: string;
  }
> = {
  BAJO: {
    label: 'Bajo',
    fillHex: '#22c55e',
    strokeHex: '#15803d',
    badgeBg: 'bg-emerald-50',
    badgeText: 'text-emerald-800',
    badgeBorder: 'border-emerald-200',
    rangeLabel: '0–29',
  },
  MEDIO: {
    label: 'Medio',
    fillHex: '#eab308',
    strokeHex: '#a16207',
    badgeBg: 'bg-yellow-50',
    badgeText: 'text-yellow-900',
    badgeBorder: 'border-yellow-300',
    rangeLabel: '30–54',
  },
  ALTO: {
    label: 'Alto',
    fillHex: '#f97316',
    strokeHex: '#c2410c',
    badgeBg: 'bg-orange-50',
    badgeText: 'text-orange-900',
    badgeBorder: 'border-orange-300',
    rangeLabel: '55–74',
  },
  CRITICO: {
    label: 'Crítico',
    fillHex: '#ef4444',
    strokeHex: '#b91c1c',
    badgeBg: 'bg-rose-50',
    badgeText: 'text-rose-900',
    badgeBorder: 'border-rose-300',
    rangeLabel: '75–100',
  },
};

export function classifyRegionalRiskLevel(score: number): RegionalRiskLevel {
  if (score >= 75) return 'CRITICO';
  if (score >= 55) return 'ALTO';
  if (score >= 30) return 'MEDIO';
  return 'BAJO';
}

const HORIZON_RAIN_SCALE_MM: Record<ForecastHorizonHours, number> = {
  12: 38,
  24: 58,
  48: 82,
  72: 105,
};

export function pointInLatLngRing(p: LatLngPoint, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const yi = ring[i][0];
    const xi = ring[i][1];
    const yj = ring[j][0];
    const xj = ring[j][1];
    const intersect =
      yi > p.lat !== yj > p.lat &&
      p.lng < ((xj - xi) * (p.lat - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function getRepresentativeCoords(feature: Feature): LatLngPoint[] {
  const g = feature.geometry;
  if (!g) return [];
  const pts: LatLngPoint[] = [];
  const pushPos = (pos: Position) => {
    if (pos.length >= 2) pts.push({ lat: pos[1], lng: pos[0] });
  };
  if (g.type === 'Point') {
    pushPos(g.coordinates);
  } else if (g.type === 'LineString') {
    const len = g.coordinates.length;
    if (len > 0) pushPos(g.coordinates[0]);
    if (len > 2) pushPos(g.coordinates[Math.floor(len / 2)]);
    if (len > 1) pushPos(g.coordinates[len - 1]);
  } else if (g.type === 'MultiLineString') {
    g.coordinates.forEach((line) => {
      if (line.length > 0) pushPos(line[0]);
      if (line.length > 1) pushPos(line[Math.floor(line.length / 2)]);
    });
  } else if (g.type === 'Polygon') {
    const ring = g.coordinates[0] ?? [];
    if (ring.length > 0) pushPos(ring[0]);
    if (ring.length > 2) pushPos(ring[Math.floor(ring.length / 2)]);
  } else if (g.type === 'MultiPolygon') {
    g.coordinates.forEach((poly) => {
      const ring = poly[0] ?? [];
      if (ring.length > 0) pushPos(ring[0]);
    });
  }
  return pts;
}

/**
 * Computes hydrographic/cliff proximity and inside-zone feature counts from
 * all visible GIS layers (including the 75 real features in arroyosEnsenada.json
 * plus any Overpass OSM waterways loaded by the user).
 */
export function computeZoneHydroStats(
  zone: RegionalZoneDefinition,
  layers: GisLayerRecord[]
): RegionalHydroStats {
  const waterway = minDistanceToWaterways(zone.center, layers);
  const cliffDistance = minDistanceToCliffs(zone.center, layers);
  const inSlopeZone = checkInsideSlopeZone(zone.center, layers);

  let waterwayCountInside = 0;
  let waterbodyCountInside = 0;
  let cliffCountInside = 0;

  for (const layer of layers) {
    if (!layer.visible) continue;
    const fc = layer.data as FeatureCollection;
    const features = fc?.type === 'FeatureCollection' ? fc.features : [];
    for (const f of features) {
      const samplePts = getRepresentativeCoords(f);
      const hitsZone = samplePts.some((pt) => pointInLatLngRing(pt, zone.polygon));
      if (!hitsZone) continue;

      if (f.properties?.natural === 'cliff') {
        cliffCountInside++;
      } else if (layer.category === 'waterway' || layer.category === 'floodzone') {
        const gType = f.geometry?.type;
        if (gType === 'Polygon' || gType === 'MultiPolygon') {
          waterbodyCountInside++;
        } else {
          waterwayCountInside++;
        }
      }
    }
  }

  const hasLocalHydroCoverage = Boolean(
    waterwayCountInside > 0 ||
      waterbodyCountInside > 0 ||
      (waterway && (waterway.insideChannel || waterway.distanceM <= MAX_LOCAL_BASIN_DISTANCE_M))
  );

  return {
    waterway,
    cliffDistance,
    inSlopeZone,
    waterwayCountInside,
    waterbodyCountInside,
    cliffCountInside,
    hasLocalHydroCoverage,
  };
}

function classifySaturationLevel(
  past5dMm: number,
  effectiveSoilM3: number | null
): { level: SoilSaturationLevel; label: string; thresholdMult: number; pctReduction: number } {
  const rainRank = past5dMm > 30 ? 2 : past5dMm >= 12 ? 1 : 0;
  const soilRank =
    effectiveSoilM3 === null ? 0 : effectiveSoilM3 >= 0.30 ? 2 : effectiveSoilM3 >= 0.21 ? 1 : 0;
  const rank = Math.max(rainRank, soilRank);
  if (rank === 2) {
    return { level: 'ALTO', label: 'Alto', thresholdMult: 0.65, pctReduction: 35 };
  }
  if (rank === 1) {
    return { level: 'MEDIO', label: 'Medio', thresholdMult: 0.85, pctReduction: 15 };
  }
  return { level: 'BAJO', label: 'Bajo', thresholdMult: 1.0, pctReduction: 0 };
}

export function evaluateRegionalZoneRisk(params: {
  zone: RegionalZoneDefinition;
  terrain: ElevationCrossSample | null;
  hydro: RegionalHydroStats;
  forecast: RegionalZoneForecast | null;
  horizonHours: ForecastHorizonHours;
  hazardMode: HazardMode;
}): RegionalZoneRiskResult {
  const { zone, terrain, hydro, forecast, horizonHours, hazardMode } = params;
  const horizon = forecast ? forecast.windows[horizonHours] : null;

  const elevM = terrain?.center.elev ?? 80;
  const slopePct = terrain?.slopePct ?? 4;
  const slopeDeg = terrain?.slopeDeg ?? 2.3;
  const isConcave = terrain?.isConcaveDepression ?? false;

  // --- 1. Soil moisture modulated by local Horn 3x3 relief ---
  const baseSoilM3 = forecast?.currentSoil.blendedM3 ?? null;
  let topoMoistureDelta = 0;
  if (terrain) {
    if (isConcave) topoMoistureDelta += terrain.tpiM <= -2.0 ? 0.04 : 0.025;
    if (elevM <= 25 && slopeDeg < 3) topoMoistureDelta += 0.018;
    else if (slopeDeg >= 16) topoMoistureDelta -= 0.03;
    else if (slopeDeg >= 9) topoMoistureDelta -= 0.015;
  }
  const effectiveSoilMoistureM3 =
    baseSoilM3 !== null
      ? Number(Math.max(0.02, Math.min(0.5, baseSoilM3 + topoMoistureDelta)).toFixed(3))
      : null;

  // Use peak forecast soil moisture slightly when evaluating longer windows
  const soilForSat =
    horizon?.peakSoilMoistureM3 !== null &&
    horizon?.peakSoilMoistureM3 !== undefined &&
    effectiveSoilMoistureM3 !== null
      ? Number(
          Math.max(
            effectiveSoilMoistureM3,
            effectiveSoilMoistureM3 * 0.55 + (horizon.peakSoilMoistureM3 + topoMoistureDelta) * 0.45
          ).toFixed(3)
        )
      : effectiveSoilMoistureM3;

  const relativeSaturationPct =
    effectiveSoilMoistureM3 !== null
      ? Math.round(Math.max(0, Math.min(100, (effectiveSoilMoistureM3 / 0.4) * 100)))
      : null;

  const past5dMm = forecast?.past5dMm ?? 0;
  const satMeta = classifySaturationLevel(past5dMm, soilForSat);

  // --- 2. Sub-factor: Forecast Rain (35%) ---
  const rainMm = horizon?.rainMm ?? 0;
  const peakHourlyMm = horizon?.peakHourlyMm ?? 0;
  const effectiveScaleMm = Math.round(HORIZON_RAIN_SCALE_MM[horizonHours] * satMeta.thresholdMult);
  const volumeRatio = Math.min(1, rainMm / Math.max(12, effectiveScaleMm));
  const peakIntensityRatio = Math.min(1, peakHourlyMm / (11 * satMeta.thresholdMult));
  const rainScore = Math.round(
    Math.min(100, (volumeRatio * 0.72 + peakIntensityRatio * 0.28) * 100)
  );

  // --- 3. Sub-factor: Antecedent Saturation / Soil Moisture (20%) ---
  const rainSatScore = Math.min(100, (past5dMm / 35) * 100);
  const soilSatScore = soilForSat !== null ? Math.min(100, (soilForSat / 0.4) * 100) : 0;
  const satScore = Math.round(
    soilForSat !== null ? Math.max(rainSatScore, soilSatScore * 0.96) : rainSatScore
  );

  // --- 4. Sub-factor: Hydrography / Flood Susceptibility (25%) ---
  const lowElevScore =
    elevM <= 12 ? 0.95 : elevM <= 35 ? 0.74 : elevM <= 85 ? 0.48 : elevM <= 200 ? 0.26 : 0.14;
  const concavityScore = isConcave ? (terrain && terrain.tpiM <= -2.0 ? 0.35 : 0.22) : 0;

  let channelScore = 0.28; // Conservative baseline for regional valleys without OSM detail yet
  if (hydro.hasLocalHydroCoverage) {
    const ww = hydro.waterway;
    const densityBonus = Math.min(
      0.42,
      hydro.waterwayCountInside * 0.035 + hydro.waterbodyCountInside * 0.08
    );
    const prox = ww
      ? ww.insideChannel || ww.distanceM <= 120
        ? 0.92
        : ww.distanceM <= 400
          ? 0.75
          : ww.distanceM <= 1000
            ? 0.56
            : ww.distanceM <= 2500
              ? 0.38
              : 0.2
      : 0.2;
    const weight = ww ? Math.min(1.2, Math.max(0.65, ww.hazardWeight)) : 0.85;
    channelScore = Math.min(1, prox * 0.68 * weight + densityBonus);
  }
  const hydroScore = Math.round(
    Math.min(100, (channelScore * 0.62 + lowElevScore * 0.32 + concavityScore) * 100)
  );

  // --- 5. Sub-factor: Topography / Landslide Susceptibility (20%) ---
  let slopeBase = 0.08;
  if (slopePct >= 26) slopeBase = 1.0;
  else if (slopePct >= 18) slopeBase = 0.84;
  else if (slopePct >= 12) slopeBase = 0.64;
  else if (slopePct >= 7) slopeBase = 0.42;
  else if (slopePct >= 3) slopeBase = 0.22;

  const cliffBonus =
    hydro.cliffCountInside > 0 || (hydro.cliffDistance && hydro.cliffDistance.distanceM <= 500)
      ? 0.22
      : 0;
  const slopeZoneBonus = hydro.inSlopeZone ? 0.2 : 0;
  const topoSusceptibility = Math.min(1, slopeBase * 0.85 + cliffBonus + slopeZoneBonus);
  const topoScore = Math.round(topoSusceptibility * 100);

  // --- 6. Dedicated Hazard Scores & Auditable Composite ---
  const subFactors: RiskSubFactorItem[] = [
    {
      id: 'lluvia',
      label: `Lluvia pronosticada (${horizonHours} h)`,
      score: rainScore,
      weightPct: 35,
      contribution: Number((rainScore * 0.35).toFixed(1)),
      detail: forecast && horizon
        ? `${rainMm.toFixed(1)} mm (pico ${peakHourlyMm.toFixed(1)} mm/h · escala ${effectiveScaleMm} mm)`
        : 'Cargando pronóstico Open-Meteo…',
    },
    {
      id: 'saturacion',
      label: 'Saturación / Humedad del suelo',
      score: satScore,
      weightPct: 20,
      contribution: Number((satScore * 0.2).toFixed(1)),
      detail:
        effectiveSoilMoistureM3 !== null
          ? `${effectiveSoilMoistureM3.toFixed(3)} m³/m³ (${relativeSaturationPct}%) · ${past5dMm.toFixed(1)} mm/5d`
          : forecast
            ? `${past5dMm.toFixed(1)} mm acum. en 5 días · Nivel ${satMeta.label}`
            : 'Sin datos de humedad previos',
    },
    {
      id: 'hidrografia',
      label: 'Susceptibilidad hídrica',
      score: hydroScore,
      weightPct: 25,
      contribution: Number((hydroScore * 0.25).toFixed(1)),
      detail: hydro.hasLocalHydroCoverage
        ? `${hydro.waterwayCountInside + hydro.waterbodyCountInside} elem. en zona · cota ${elevM.toFixed(0)} msnm`
        : `Cobertura regional base · cota ${elevM.toFixed(0)} msnm`,
    },
    {
      id: 'topografia',
      label: 'Pendiente y laderas',
      score: topoScore,
      weightPct: 20,
      contribution: Number((topoScore * 0.2).toFixed(1)),
      detail: terrain
        ? `${slopeDeg.toFixed(1)}° (${slopePct.toFixed(1)}%) · ${terrain.morphologyLabel}`
        : 'Consultando DEM Open-Meteo…',
    },
  ];

  // Trigger multiplier keeps dry sunny days clearly Bajo even in steep/coastal terrain
  const activeWeatherFactor = Math.min(1, 0.26 + (rainScore / 100) * 0.62 + (satScore / 100) * 0.22);

  const floodScore = Math.round(
    Math.min(
      100,
      (rainScore * 0.40 + satScore * 0.22 + hydroScore * 0.38) * Math.min(1.08, activeWeatherFactor + 0.08)
    )
  );
  const landslideScore = Math.round(
    Math.min(
      100,
      (rainScore * 0.34 + satScore * 0.24 + topoScore * 0.42) * Math.min(1.08, activeWeatherFactor + 0.06)
    )
  );

  // Exact transparent weighted sum from subFactors
  const rawComposite = subFactors.reduce(
    (acc, item) => acc + item.score * (item.weightPct / 100),
    0
  );
  const compositeScore = Math.round(
    Math.min(100, rawComposite)
  );

  const activeScore =
    hazardMode === 'INUNDACION'
      ? floodScore
      : hazardMode === 'DESLIZAMIENTO'
        ? landslideScore
        : compositeScore;

  const level = classifyRegionalRiskLevel(activeScore);
  const levelLabel = `Riesgo ${REGIONAL_RISK_META[level].label}`;

  let dominant: HazardDominant = 'MINIMO';
  let primaryCause = 'Condiciones estables';

  if (hazardMode === 'INUNDACION') {
    dominant = 'INUNDACION';
    primaryCause =
      rainScore >= 55 && hydroScore >= 50
        ? 'Lluvia fuerte sobre cauce / cota baja'
        : satScore >= 60
          ? 'Suelo saturado + escurrimiento'
          : hydro.hasLocalHydroCoverage && hydroScore >= 55
            ? 'Proximidad a cauces / embalse'
            : rainScore >= 40
              ? 'Precipitación acumulada prevista'
              : elevM <= 25
                ? 'Cota baja costera'
                : 'Exposición hídrica baja';
  } else if (hazardMode === 'DESLIZAMIENTO') {
    dominant = 'DESLIZAMIENTO' as HazardDominant;
    primaryCause =
      slopePct >= 14 && (rainScore >= 45 || satScore >= 55)
        ? 'Ladera pronunciada + suelo húmedo'
        : hydro.cliffCountInside > 0 || (hydro.cliffDistance && hydro.cliffDistance.distanceM <= 500)
          ? 'Escarpado / acantilado cercano'
          : slopePct >= 10
            ? 'Pendiente media-alta'
            : satScore >= 55
              ? 'Saturación del suelo'
              : 'Pendiente estable';
  } else {
    if (level === 'BAJO' && rainScore < 25) {
      dominant = 'MINIMO';
      primaryCause =
        slopePct >= 12
          ? 'Susceptibilidad por pendiente (baja lluvia)'
          : hydro.hasLocalHydroCoverage
            ? 'Susceptibilidad hídrica (baja lluvia)'
            : 'Sin lluvia significativa prevista';
    } else if (Math.abs(floodScore - landslideScore) <= 12 && floodScore >= 32) {
      dominant = 'COMBINADO';
      primaryCause = 'Inundación y deslizamiento';
    } else if (floodScore >= landslideScore) {
      dominant = 'INUNDACION';
      primaryCause =
        rainScore >= 55
          ? 'Lluvia intensa / escurrimiento'
          : satScore >= 58
            ? 'Suelo saturado + cota baja'
            : hydro.hasLocalHydroCoverage
              ? 'Cercanía a arroyos / presas'
              : 'Escurrimiento en valle / costa';
    } else {
      dominant = 'DESLAVE';
      primaryCause =
        rainScore >= 45 || satScore >= 55
          ? 'Pendiente fuerte + humedad'
          : 'Relieve inclinado / acantilados';
    }
  }

  // Fix HazardDominant union value if landslide mode ran above
  if ((dominant as string) === 'DESLIZAMIENTO') dominant = 'DESLAVE';

  const peakNote =
    horizon && horizon.rainMm >= 0.5
      ? ` con ventana pico prevista ${horizon.peakWindowLabel} (${horizon.peakWindowRainMm.toFixed(1)} mm en 3 h, máx. ${horizon.peakHourlyMm.toFixed(1)} mm/h)`
      : ' sin acumulados relevantes previstos en la ventana';

  const diagnosis =
    `${zone.name} (${zone.delegation}) registra un índice ${REGIONAL_RISK_META[level].label.toLowerCase()} ` +
    `(${activeScore}/100) para las próximas ${horizonHours} h. ` +
    `Se pronostican ${rainMm.toFixed(1)} mm${peakNote}, con lluvia previa de ${past5dMm.toFixed(1)} mm en 5 días` +
    `${effectiveSoilMoistureM3 !== null ? `, humedad estimada del suelo de ${effectiveSoilMoistureM3.toFixed(3)} m³/m³` : ''}` +
    ` y pendiente representativa de ${slopeDeg.toFixed(1)}° (${slopePct.toFixed(1)}%, Horn 3×3) a ${elevM.toFixed(0)} msnm.`;

  let actions: [string, string];
  if (level === 'CRITICO') {
    actions =
      dominant === 'DESLAVE'
        ? [
            'Activar restricción preventiva en taludes, cortes carreteros y acantilados de la delegación; inspeccionar grietas y desprendimientos.',
            'Preparar evacuación preventiva de viviendas en laderas saturadas hacia refugios temporales antes de la hora pico prevista.',
          ]
        : [
            'Emitir alerta operativa para cierre preventivo de vados, puentes bajos y cruces de arroyos antes de la ventana de lluvia pico.',
            'Desplegar brigadas de Protección Civil y Obras Públicas con bombeo/maquinaria en zonas bajas y verificar niveles de embalses.',
          ];
  } else if (level === 'ALTO') {
    actions =
      dominant === 'DESLAVE'
        ? [
            'Realizar monitoreo continuo en tramos de pendiente pronunciada y rutas serranas/costeras susceptibles a caída de rocas.',
            'Emitir aviso preventivo a residentes en laderas sobre señales de alerta (grietas, ruidos o escurrimiento lodoso) y línea 9-1-1.',
          ]
        : [
            'Posicionar personal y señalización vial en cruces históricos de arroyos y zonas de encharcamiento previo a la hora pico.',
            'Confirmar desazolve de drenes pluviales y comunicar precaución a conductores en Carretera 1 y accesos a la delegación.',
          ];
  } else if (level === 'MEDIO') {
    actions = [
      'Mantener vigilancia meteorológica y rondines preventivos en cauces secundarios, alcantarillas y taludes húmedos.',
      'Actualizar seguimiento en la siguiente corrida de pronóstico (cada 30 min) para detectar intensificación localizada.',
    ];
  } else {
    actions = [
      'Mantener monitoreo ordinario de pronósticos regionales y operatividad de líneas de reporte ciudadano (9-1-1).',
      'Aprovechar ventana estable para limpieza preventiva de cunetas y verificación de cauces locales.',
    ];
  }

  return {
    zone,
    terrain,
    hydro,
    forecast,
    horizon,
    compositeScore,
    floodScore,
    landslideScore,
    activeScore,
    level,
    levelLabel,
    primaryCause,
    dominant,
    soilSaturationLevel: satMeta.level,
    soilSaturationLabel: satMeta.label,
    effectiveSoilMoistureM3,
    relativeSaturationPct,
    subFactors,
    actions,
    diagnosis,
  };
}

/**
 * Evaluates a specific clicked point at true 30 m local terrain & waterway resolution
 * while HONESTLY inheriting the meteorological forecast (~9–11 km grid) and base soil
 * moisture from its containing regional zone. Optional live RainViewer echo (~1.2 km)
 * is surfaced strictly as observed/recent rain, never blended as fake future forecast.
 */
export function evaluateLocalPointRisk(params: {
  raw: LocalPointInspectionRaw;
  zoneResult: RegionalZoneRiskResult;
  layers: GisLayerRecord[];
  horizonHours: ForecastHorizonHours;
  hazardMode: HazardMode;
  rainViewerActive: boolean;
}): LocalPointRiskResult {
  const { raw, zoneResult, layers, horizonHours, hazardMode, rainViewerActive } = params;
  const { zone, forecast, horizon } = zoneResult;
  const terrain = raw.terrain;
  const pt: LatLngPoint = { lat: raw.lat, lng: raw.lng };

  const waterway = minDistanceToWaterways(pt, layers);
  const majorWaterwayRef = minDistanceToWaterways(pt, layers, { majorOnly: true });
  const cliffDistance = minDistanceToCliffs(pt, layers);
  const inSlopeZone = checkInsideSlopeZone(pt, layers);

  const elevM = terrain.center.elev;
  const slopeDeg = terrain.slopeDeg;
  const slopePct = terrain.slopePct;
  const isConcave = terrain.isConcaveDepression;

  let downstreamExposure: DownstreamExposureResult | null = null;
  if (
    majorWaterwayRef &&
    raw.hydraulicRefElevM !== null &&
    Number.isFinite(raw.hydraulicRefElevM) &&
    !majorWaterwayRef.insideChannel &&
    majorWaterwayRef.distanceM <= 500
  ) {
    const dropM = Number((raw.hydraulicRefElevM - elevM).toFixed(1));
    downstreamExposure = {
      referenceName: majorWaterwayRef.nearestName,
      referenceTag: majorWaterwayRef.featureTag,
      referenceDistanceM: majorWaterwayRef.distanceM,
      referenceElevM: raw.hydraulicRefElevM,
      dropM,
      isDownstream: dropM >= 0.5,
    };
  }

  // Honest physical relief modulation of the regional base volumetric soil moisture
  const baseSoilMoistureM3 = forecast?.currentSoil.blendedM3 ?? null;
  let topoMoistureDeltaM3 = 0;
  const topoMoistureReasons: string[] = [];
  if (isConcave) {
    topoMoistureDeltaM3 += terrain.tpiM <= -1.5 ? 0.045 : 0.028;
    topoMoistureReasons.push('retención cóncava');
  }
  if (elevM <= 15 && slopeDeg < 2.5) {
    topoMoistureDeltaM3 += 0.02;
    topoMoistureReasons.push('cota baja plana');
  } else if (slopeDeg >= 15) {
    topoMoistureDeltaM3 -= 0.035;
    topoMoistureReasons.push('drenaje en ladera');
  } else if (slopeDeg >= 8) {
    topoMoistureDeltaM3 -= 0.018;
    topoMoistureReasons.push('drenaje moderado');
  }
  topoMoistureDeltaM3 = Number(topoMoistureDeltaM3.toFixed(3));

  const adjustedSoilMoistureM3 =
    baseSoilMoistureM3 !== null
      ? Number(Math.max(0.02, Math.min(0.5, baseSoilMoistureM3 + topoMoistureDeltaM3)).toFixed(3))
      : null;

  const soilForSat =
    horizon?.peakSoilMoistureM3 !== null &&
    horizon?.peakSoilMoistureM3 !== undefined &&
    adjustedSoilMoistureM3 !== null
      ? Number(
          Math.max(
            adjustedSoilMoistureM3,
            adjustedSoilMoistureM3 * 0.55 + (horizon.peakSoilMoistureM3 + topoMoistureDeltaM3) * 0.45
          ).toFixed(3)
        )
      : adjustedSoilMoistureM3;

  const relativeSaturationPct =
    adjustedSoilMoistureM3 !== null
      ? Math.round(Math.max(0, Math.min(100, (adjustedSoilMoistureM3 / 0.4) * 100)))
      : null;

  const past5dMm = forecast?.past5dMm ?? 0;
  const satMeta = classifySaturationLevel(past5dMm, soilForSat);

  // Sub-factor 1: Inherited Forecast Rain (35%, strictly labeled as regional cell)
  const rainMm = horizon?.rainMm ?? 0;
  const peakHourlyMm = horizon?.peakHourlyMm ?? 0;
  const effectiveScaleMm = Math.round(HORIZON_RAIN_SCALE_MM[horizonHours] * satMeta.thresholdMult);
  const volumeRatio = Math.min(1, rainMm / Math.max(12, effectiveScaleMm));
  const peakIntensityRatio = Math.min(1, peakHourlyMm / (11 * satMeta.thresholdMult));
  const rainScore = Math.round(
    Math.min(100, (volumeRatio * 0.72 + peakIntensityRatio * 0.28) * 100)
  );

  // Sub-factor 2: Soil Saturation (20%)
  const rainSatScore = Math.min(100, (past5dMm / 35) * 100);
  const soilSatScore = soilForSat !== null ? Math.min(100, (soilForSat / 0.4) * 100) : 0;
  const satScore = Math.round(
    soilForSat !== null ? Math.max(rainSatScore, soilSatScore * 0.96) : rainSatScore
  );

  // Sub-factor 3: Exact Local Hydrography (25%, meters from real arroyos/dams/floodzones)
  const withinLocalBasin = Boolean(
    waterway && (waterway.insideChannel || waterway.distanceM <= MAX_LOCAL_BASIN_DISTANCE_M)
  );
  let hydroProx = 0.08;
  if (withinLocalBasin && waterway) {
    const d = waterway.distanceM;
    if (waterway.insideChannel || d <= 50) hydroProx = 1.0;
    else if (d <= 150) hydroProx = 0.85;
    else if (d <= 300) hydroProx = 0.65;
    else if (d <= 600) hydroProx = 0.44;
    else if (d <= 1100) hydroProx = 0.25;
    else hydroProx = 0.14;
    hydroProx = Math.min(1, hydroProx * waterway.hazardWeight);
  }
  const lowElevScore =
    elevM <= 10 ? 0.96 : elevM <= 25 ? 0.76 : elevM <= 55 ? 0.48 : elevM <= 120 ? 0.25 : 0.12;
  const concavityBonus = isConcave ? (terrain.tpiM <= -1.5 ? 0.36 : 0.24) : 0;
  const downstreamBoost = downstreamExposure?.isDownstream
    ? majorWaterwayRef?.featureTag === 'water=reservoir'
      ? downstreamExposure.dropM >= 5
        ? 0.3
        : 0.2
      : downstreamExposure.dropM >= 3
        ? 0.2
        : 0.12
    : 0;
  const hydroScore = Math.round(
    Math.min(100, (hydroProx * 0.62 + lowElevScore * 0.24 + concavityBonus + downstreamBoost) * 100)
  );

  // Sub-factor 4: Exact 30 m Horn Topography & Cliffs (20%)
  let slopeBase = 0.05;
  if (slopePct >= 28) slopeBase = 1.0;
  else if (slopePct >= 18) slopeBase = 0.82;
  else if (slopePct >= 12) slopeBase = 0.6;
  else if (slopePct >= 7) slopeBase = 0.36;
  else if (slopePct >= 3) slopeBase = 0.16;
  const cliffBonus =
    cliffDistance && cliffDistance.distanceM <= 120
      ? cliffDistance.distanceM <= 50
        ? 0.24
        : 0.14
      : 0;
  const slopeZoneBonus = inSlopeZone ? 0.22 : 0;
  const topoScore = Math.round(
    Math.min(100, (slopeBase * 0.84 + cliffBonus + slopeZoneBonus) * 100)
  );

  const subFactors: RiskSubFactorItem[] = [
    {
      id: 'lluvia',
      label: `Lluvia regional (+${horizonHours} h)`,
      score: rainScore,
      weightPct: 35,
      contribution: Number((rainScore * 0.35).toFixed(1)),
      detail: forecast && horizon
        ? `Heredada de ${zone.shortName} (~9–11 km): ${rainMm.toFixed(1)} mm`
        : 'Sin pronóstico cargado',
    },
    {
      id: 'saturacion',
      label: 'Humedad / saturación local',
      score: satScore,
      weightPct: 20,
      contribution: Number((satScore * 0.2).toFixed(1)),
      detail:
        adjustedSoilMoistureM3 !== null
          ? `${adjustedSoilMoistureM3.toFixed(3)} m³/m³ (base ${baseSoilMoistureM3?.toFixed(3)} · ${past5dMm.toFixed(1)} mm/5d)`
          : `${past5dMm.toFixed(1)} mm acum. en 5 días`,
    },
    {
      id: 'hidrografia',
      label: 'Hidrografía local (metros)',
      score: hydroScore,
      weightPct: 25,
      contribution: Number((hydroScore * 0.25).toFixed(1)),
      detail: withinLocalBasin && waterway
        ? `${waterway.insideChannel ? 'Dentro de cauce' : `${Math.round(waterway.distanceM)} m`} · ${waterway.featureTypeLabel}${downstreamExposure?.isDownstream ? ' · Aguas abajo' : ''}`
        : isConcave
          ? `Sin cauce < 2.5 km · Depresión cóncava (${terrain.tpiM.toFixed(1)} m)`
          : 'Sin cauce local cargado (< 2.5 km)',
    },
    {
      id: 'topografia',
      label: 'Relieve Horn 3×3 (30 m)',
      score: topoScore,
      weightPct: 20,
      contribution: Number((topoScore * 0.2).toFixed(1)),
      detail: `${slopeDeg.toFixed(1)}° (${slopePct.toFixed(1)}%) · ${terrain.morphologyLabel}${cliffDistance && cliffDistance.distanceM <= 120 ? ` · Acantilado a ${Math.round(cliffDistance.distanceM)} m` : ''}`,
    },
  ];

  const activeWeatherFactor = Math.min(1, 0.26 + (rainScore / 100) * 0.62 + (satScore / 100) * 0.22);
  const floodScore = Math.round(
    Math.min(
      100,
      (rainScore * 0.38 + satScore * 0.22 + hydroScore * 0.40) *
        Math.min(1.08, activeWeatherFactor + 0.08)
    )
  );
  const landslideScore = Math.round(
    Math.min(
      100,
      (rainScore * 0.32 + satScore * 0.24 + topoScore * 0.44) *
        Math.min(1.08, activeWeatherFactor + 0.06)
    )
  );
  const compositeScore = Math.round(
    Math.min(
      100,
      subFactors.reduce((acc, item) => acc + item.score * (item.weightPct / 100), 0)
    )
  );

  const activeScore =
    hazardMode === 'INUNDACION'
      ? floodScore
      : hazardMode === 'DESLIZAMIENTO'
        ? landslideScore
        : compositeScore;

  const level = classifyRegionalRiskLevel(activeScore);
  const levelLabel = `Riesgo ${REGIONAL_RISK_META[level].label}`;
  const deltaVsZone = activeScore - zoneResult.activeScore;

  let dominant: HazardDominant = 'MINIMO';
  let primaryCause = 'Condiciones estables en este sitio';
  if (hazardMode === 'INUNDACION' || (hazardMode === 'COMPUESTO' && floodScore >= landslideScore)) {
    if (level !== 'BAJO' || floodScore >= 25) {
      dominant = 'INUNDACION';
      primaryCause = withinLocalBasin && waterway?.insideChannel
        ? `Dentro de ${waterway.featureTypeLabel.toLowerCase()}`
        : downstreamExposure?.isDownstream
          ? `Aguas abajo de ${downstreamExposure.referenceName}`
          : isConcave
            ? 'Depresión cóncava (encharcamiento)'
            : withinLocalBasin
              ? `Proximidad a cauce (${Math.round(waterway?.distanceM ?? 0)} m)`
              : 'Lluvia regional sobre cota baja';
    }
  } else {
    if (level !== 'BAJO' || landslideScore >= 25) {
      dominant = 'DESLAVE';
      primaryCause =
        cliffDistance && cliffDistance.distanceM <= 120
          ? `Cerca de acantilado (${Math.round(cliffDistance.distanceM)} m)`
          : inSlopeZone
            ? 'Dentro de ladera vulnerable'
            : `Pendiente local ${slopeDeg.toFixed(1)}° (Horn 30 m)`;
    }
  }

  const cauceClause = withinLocalBasin && waterway
    ? waterway.insideChannel
      ? `dentro de ${waterway.nearestName}`
      : `a ${Math.round(waterway.distanceM)} m de ${waterway.nearestName}`
    : 'sin cauce mapeado a < 2.5 km';

  const diagnosis =
    `Este punto (${elevM.toFixed(1)} msnm, pendiente real ${slopeDeg.toFixed(1)}° / ${slopePct.toFixed(1)}%, ` +
    `${terrain.morphologyLabel.toLowerCase()}, ${cauceClause}${downstreamExposure?.isDownstream ? `, aguas abajo −${downstreamExposure.dropM.toFixed(1)} m` : ''}) ` +
    `obtiene ${activeScore}/100 (${deltaVsZone >= 0 ? '+' : ''}${deltaVsZone} pts frente al promedio regional de ${zone.shortName}). ` +
    `Nota: la lluvia prevista (${rainMm.toFixed(1)} mm en ${horizonHours} h) proviene de la celda regional Open-Meteo (~9–11 km), no de un pronóstico de 30 m.`;

  let actions: [string, string];
  if (level === 'CRITICO') {
    actions =
      dominant === 'DESLAVE'
        ? [
            'Acordonar pie y corona del talud en este sitio y evitar tránsito junto a acantilados o cortes saturados durante la ventana pico.',
            'Realizar inspección geotécnica local para identificar grietas de tensión, filtraciones o desplome previo al pico de lluvia.',
          ]
        : [
            'Restringir acceso vehicular y peatonal en este punto antes de la hora pico regional por alto riesgo de encharcamiento o avenida súbita.',
            'Preparar bombeo, desazolve o evacuación preventiva si el punto corresponde a viviendas o cruces bajos.',
          ];
  } else if (level === 'ALTO') {
    actions =
      dominant === 'DESLAVE'
        ? [
            'Vigilar visualmente taludes, muros y escurrimientos concentrados en este predio/tramo tras lluvia acumulada.',
            'Definir ruta de salida alterna libre de laderas inestables si se supera el umbral de lluvia previsto.',
          ]
        : [
            'Verificar rejillas pluviales, alcantarillas y escurrimiento natural en el entorno inmediato antes del pulso de lluvia.',
            'Mantener monitoreo visual del nivel de agua y evitar estacionar en depresiones cóncavas o márgenes de arroyo.',
          ];
  } else {
    actions = [
      'Condiciones físicas favorables o lluvia prevista limitada en el horizonte activo; mantener vigilancia ordinaria.',
      'Revisa zonas vecinas más bajas o cercanas a cauces arrastrando el marcador para comparar susceptibilidad real.',
    ];
  }

  return {
    lat: raw.lat,
    lng: raw.lng,
    timestamp: raw.timestamp,
    zone,
    zoneScoreAtHorizon: zoneResult.activeScore,
    deltaVsZone,
    terrain,
    waterway,
    majorWaterwayRef,
    downstreamExposure,
    cliffDistance,
    inSlopeZone,
    forecast,
    horizon,
    liveRadarSample: rainViewerActive ? raw.liveRadarSample : null,
    baseSoilMoistureM3,
    topoMoistureDeltaM3,
    topoMoistureReasons,
    adjustedSoilMoistureM3,
    relativeSaturationPct,
    soilSaturationLevel: satMeta.level,
    soilSaturationLabel: satMeta.label,
    compositeScore,
    floodScore,
    landslideScore,
    activeScore,
    level,
    levelLabel,
    primaryCause,
    dominant,
    subFactors,
    diagnosis,
    actions,
  };
}
