import type { Feature, FeatureCollection, GeoJsonObject, Position } from 'geojson';
import type {
  CliffDistanceResult,
  ElevationCrossSample,
  GisLayerRecord,
  LatLngPoint,
  SlopeZoneMatch,
  WaterwayDistanceResult,
} from '../types/gis';

const EARTH_RADIUS_M = 6371000;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function haversineMeters(a: LatLngPoint, b: LatLngPoint): number {
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLng = (b.lng - a.lng) * DEG_TO_RAD;
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function offsetPointMeters(
  origin: LatLngPoint,
  northMeters: number,
  eastMeters: number
): LatLngPoint {
  const dLat = northMeters / 111320;
  const cosLat = Math.max(0.01, Math.cos(origin.lat * DEG_TO_RAD));
  const dLng = eastMeters / (111320 * cosLat);
  return {
    lat: Number((origin.lat + dLat).toFixed(6)),
    lng: Number((origin.lng + dLng).toFixed(6)),
  };
}

export function getSamplingGrid3x3Points(center: LatLngPoint, spacingM = 30) {
  return {
    spacingM,
    nw: offsetPointMeters(center, spacingM, -spacingM),
    n: offsetPointMeters(center, spacingM, 0),
    ne: offsetPointMeters(center, spacingM, spacingM),
    w: offsetPointMeters(center, 0, -spacingM),
    c: center,
    e: offsetPointMeters(center, 0, spacingM),
    sw: offsetPointMeters(center, -spacingM, -spacingM),
    s: offsetPointMeters(center, -spacingM, 0),
    se: offsetPointMeters(center, -spacingM, spacingM),
  };
}

/** Backwards-compatible wrapper pointing to the 3x3 grid */
export function getSamplingCrossPoints(center: LatLngPoint, offsetM = 30) {
  const g = getSamplingGrid3x3Points(center, offsetM);
  return {
    center: g.c,
    north: g.n,
    south: g.s,
    east: g.e,
    west: g.w,
  };
}

function getAspectLabel(deg: number): string {
  const normalized = ((deg % 360) + 360) % 360;
  if (normalized >= 337.5 || normalized < 22.5) return 'Norte';
  if (normalized < 67.5) return 'Noreste';
  if (normalized < 112.5) return 'Este';
  if (normalized < 157.5) return 'Sureste';
  if (normalized < 202.5) return 'Sur';
  if (normalized < 247.5) return 'Suroeste';
  if (normalized < 292.5) return 'Oeste';
  return 'Noroeste';
}

function classifyTerrainMorphology(
  slopeDeg: number,
  tpiM: number,
  isConcaveDepression: boolean
): {
  morphology: ElevationCrossSample['morphology'];
  label: string;
  detail: string;
} {
  if (slopeDeg >= 20) {
    return {
      morphology: 'ESCARPE_CRITICO',
      label: 'Escarpe crítico',
      detail: isConcaveDepression
        ? `Talud muy pronunciado con concavidad (${tpiM.toFixed(1)} m vs vecinos), propenso a concentración de flujo e inestabilidad.`
        : 'Talud muy pronunciado con alta energía gravitacional y susceptibilidad a remoción en masa.',
    };
  }
  if (slopeDeg >= 12) {
    return {
      morphology: 'LADERA_PRONUNCIADA',
      label: 'Ladera pronunciada',
      detail: isConcaveDepression
        ? `Ladera inclinada en vaguada/cárcava (${tpiM.toFixed(1)} m vs vecinos), favorable a escurrimiento concentrado.`
        : 'Ladera de pendiente fuerte con rápido escurrimiento superficial.',
    };
  }
  if (isConcaveDepression) {
    return {
      morphology: 'DEPRESION_CONCAVA',
      label: 'Depresión cóncava',
      detail: `Punto ${Math.abs(tpiM).toFixed(1)} m más bajo que el promedio de sus 8 vecinos; propenso a encharcamiento urbano.`,
    };
  }
  if (slopeDeg >= 5) {
    return {
      morphology: 'LADERA_MODERADA',
      label: 'Ladera moderada',
      detail: 'Pendiente media con drenaje superficial activo.',
    };
  }
  if (slopeDeg >= 1.5) {
    return {
      morphology: 'TERRENO_ONDULADO',
      label: 'Terreno suave',
      detail: 'Pendiente ligera sin confinamiento cóncavo marcado.',
    };
  }
  return {
    morphology: 'PLANICIE',
    label: 'Planicie',
    detail: 'Superficie casi horizontal con escurrimiento lento.',
  };
}

/**
 * Calculates real slope (degrees and %), aspect, TPI concavity/depression index,
 * and terrain morphology from a 3x3 elevation grid using Horn's finite-difference method.
 * Input order: [nw, n, ne, w, c, e, sw, s, se]
 */
export function computeTerrainFromGrid3x3(
  coords: ReturnType<typeof getSamplingGrid3x3Points>,
  elevations: [number, number, number, number, number, number, number, number, number]
): ElevationCrossSample {
  const [z1, z2, z3, z4, z5, z6, z7, z8, z9] = elevations;
  const spanNS = Math.max(2, haversineMeters(coords.s, coords.n));
  const spanEW = Math.max(2, haversineMeters(coords.w, coords.e));
  const dx = spanEW / 2;
  const dy = spanNS / 2;

  // Horn's (1981) 3x3 weighted finite-difference gradients
  const dzdx = (z3 + 2 * z6 + z9 - (z1 + 2 * z4 + z7)) / (8 * dx);
  const dzdy = (z1 + 2 * z2 + z3 - (z7 + 2 * z8 + z9)) / (8 * dy);
  const slopeRatio = Math.sqrt(dzdx * dzdx + dzdy * dzdy);
  const slopePct = slopeRatio * 100;
  const slopeDeg = Math.atan(slopeRatio) * RAD_TO_DEG;

  // Aspect points downslope (compass bearing: 0=N, 90=E, 180=S, 270=W)
  let aspectDeg: number | null = null;
  let aspectLabel = 'Plano';
  if (slopePct >= 0.8) {
    const downX = -dzdx;
    const downY = -dzdy;
    aspectDeg = (Math.atan2(downX, downY) * RAD_TO_DEG + 360) % 360;
    aspectLabel = getAspectLabel(aspectDeg);
  }

  // Concavity / depression detection against mean of the 8 surrounding neighbors
  const neighborsMeanElev = (z1 + z2 + z3 + z4 + z6 + z7 + z8 + z9) / 8;
  const tpiM = Number((z5 - neighborsMeanElev).toFixed(2));
  const isConcaveDepression = tpiM <= -0.3;

  const { morphology, label: morphologyLabel, detail: morphologyDetail } =
    classifyTerrainMorphology(slopeDeg, tpiM, isConcaveDepression);

  const grid = {
    nw: { ...coords.nw, elev: z1 },
    n: { ...coords.n, elev: z2 },
    ne: { ...coords.ne, elev: z3 },
    w: { ...coords.w, elev: z4 },
    c: { ...coords.c, elev: z5 },
    e: { ...coords.e, elev: z6 },
    sw: { ...coords.sw, elev: z7 },
    s: { ...coords.s, elev: z8 },
    se: { ...coords.se, elev: z9 },
  };

  return {
    center: grid.c,
    north: grid.n,
    south: grid.s,
    east: grid.e,
    west: grid.w,
    grid,
    spacingM: coords.spacingM,
    spanNorthSouthM: spanNS,
    spanEastWestM: spanEW,
    slopePct,
    slopeDeg,
    aspectDeg,
    aspectLabel,
    neighborsMeanElev,
    tpiM,
    isConcaveDepression,
    morphology,
    morphologyLabel,
    morphologyDetail,
  };
}

function pointToSegmentNearest(
  p: LatLngPoint,
  a: LatLngPoint,
  b: LatLngPoint
): { point: LatLngPoint; distanceM: number } {
  const cosLat = Math.cos(p.lat * DEG_TO_RAD);
  const ax = (a.lng - p.lng) * cosLat;
  const ay = a.lat - p.lat;
  const bx = (b.lng - p.lng) * cosLat;
  const by = b.lat - p.lat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  let t = 0;
  if (lenSq > 0) {
    t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
  }

  const nearest: LatLngPoint = {
    lat: a.lat + t * (b.lat - a.lat),
    lng: a.lng + t * (b.lng - a.lng),
  };

  return { point: nearest, distanceM: haversineMeters(p, nearest) };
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

function extractFeatures(obj: GeoJsonObject): Feature[] {
  if (!obj) return [];
  if (obj.type === 'FeatureCollection') {
    return (obj as FeatureCollection).features || [];
  }
  if (obj.type === 'Feature') {
    return [obj as Feature];
  }
  return [
    {
      type: 'Feature',
      properties: {},
      geometry: obj as Feature['geometry'],
    },
  ];
}

export function getFeatureTypeLabel(props: Record<string, unknown> | null | undefined): string {
  if (!props) return '';
  if (typeof props.tipo === 'string' && props.tipo.trim().length > 0) {
    return props.tipo.trim();
  }
  const waterway = typeof props.waterway === 'string' ? props.waterway : '';
  const natural = typeof props.natural === 'string' ? props.natural : '';
  const water = typeof props.water === 'string' ? props.water : '';
  const wetland = typeof props.wetland === 'string' ? props.wetland : '';

  if (waterway === 'river') return 'Río / Arroyo principal';
  if (waterway === 'stream') return 'Arroyo estacional';
  if (waterway === 'drain') return 'Dren pluvial';
  if (waterway === 'canal') return 'Canal pluvial';
  if (natural === 'cliff') return 'Acantilado / Escarpe';
  if (natural === 'wetland') return wetland === 'swamp' ? 'Humedal / Zona pantanosa' : 'Humedal';
  if (water === 'reservoir') return 'Presa / Embalse';
  if (water === 'pond') return 'Laguna / Estanque';
  if (water === 'basin') return 'Laguna / Cuenca pluvial';
  if (water === 'wastewater') return 'Laguna de aguas residuales';
  if (water === 'river') return 'Cauce de río / arroyo';
  if (natural === 'water') return 'Cuerpo de agua';
  if (waterway) return waterway;
  return '';
}

export function getFeatureDisplayName(feature: Feature, fallback: string): string {
  const props = feature.properties || {};
  const candidates = [props.nombre, props.name, props.NOMBRE, props.NAME];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim().length > 0) {
      return c.trim();
    }
  }
  const typeLabel = getFeatureTypeLabel(props);
  if (typeLabel) return typeLabel;
  for (const c of [props.description, props.descripcion]) {
    if (typeof c === 'string' && c.trim().length > 0) {
      return c.trim();
    }
  }
  return fallback;
}

export function countGeoJsonFeatures(obj: GeoJsonObject): number {
  return extractFeatures(obj).length;
}

export interface HydraulicFeatureClassification {
  featureTag: string;
  featureTypeLabel: string;
  hazardWeight: number;
  hazardTierLabel: string;
  isMajorHydraulic: boolean;
}

/**
 * Assigns a calibrated hazard weight using the real OpenStreetMap tags present
 * in the Ensenada GeoJSON (reservoir/river/stream/water vs drain/canal).
 */
export function classifyHydraulicFeature(
  props: Record<string, unknown> | null | undefined,
  layerCategory: GisLayerRecord['category'],
  featureName: string
): HydraulicFeatureClassification {
  const waterway = typeof props?.waterway === 'string' ? props.waterway.toLowerCase() : '';
  const natural = typeof props?.natural === 'string' ? props.natural.toLowerCase() : '';
  const water = typeof props?.water === 'string' ? props.water.toLowerCase() : '';
  const wetland = typeof props?.wetland === 'string' ? props.wetland.toLowerCase() : '';
  const nameLower = featureName.toLowerCase();

  // Dams & reservoirs (e.g., Presa Emilio López Zamora) carry highest hydraulic hazard
  if (
    water === 'reservoir' ||
    nameLower.includes('presa') ||
    nameLower.includes('emilio lopez zamora') ||
    nameLower.includes('emilio lópez zamora')
  ) {
    return {
      featureTag: water ? `water=${water}` : 'natural=water',
      featureTypeLabel: 'Presa / Embalse',
      hazardWeight: 1.2,
      hazardTierLabel: 'Crítico (Presa)',
      isMajorHydraulic: true,
    };
  }

  // Primary rivers / main arroyos (waterway=river or water=river)
  if (waterway === 'river' || water === 'river') {
    return {
      featureTag: waterway === 'river' ? 'waterway=river' : 'water=river',
      featureTypeLabel: 'Río / Arroyo principal',
      hazardWeight: 1.05,
      hazardTierLabel: 'Alto (Río/Arroyo principal)',
      isMajorHydraulic: true,
    };
  }

  // Explicit floodzone polygons
  if (layerCategory === 'floodzone') {
    return {
      featureTag: 'zona=inundacion',
      featureTypeLabel: 'Llanura / Franja inundable',
      hazardWeight: 1.0,
      hazardTierLabel: 'Alto (Polígono inundable)',
      isMajorHydraulic: true,
    };
  }

  // Seasonal streams & natural basins/ponds/waterbodies
  if (waterway === 'stream') {
    return {
      featureTag: 'waterway=stream',
      featureTypeLabel: 'Arroyo estacional',
      hazardWeight: 0.9,
      hazardTierLabel: 'Moderado (Arroyo)',
      isMajorHydraulic: true,
    };
  }

  if (
    natural === 'water' ||
    water === 'basin' ||
    water === 'pond' ||
    water === 'wastewater' ||
    natural === 'wetland'
  ) {
    const tag = water
      ? `water=${water}`
      : wetland
        ? `wetland=${wetland}`
        : `natural=${natural}`;
    const label = getFeatureTypeLabel(props) || 'Cuerpo de agua';
    const isLargeOrNatural = water === 'basin' || natural === 'water';
    return {
      featureTag: tag,
      featureTypeLabel: label,
      hazardWeight: isLargeOrNatural ? 0.92 : 0.78,
      hazardTierLabel: isLargeOrNatural
        ? 'Moderado (Cuerpo de agua)'
        : 'Moderado-bajo (Laguna/Humedal)',
      isMajorHydraulic: true,
    };
  }

  // Secondary drains & canals carry lower hazard weight than rivers/dams
  if (waterway === 'drain' || waterway === 'canal') {
    return {
      featureTag: `waterway=${waterway}`,
      featureTypeLabel: waterway === 'canal' ? 'Canal secundario' : 'Dren pluvial',
      hazardWeight: 0.62,
      hazardTierLabel: 'Secundario (Dren/Canal)',
      isMajorHydraulic: false,
    };
  }

  // Local DEM-traced arroyos in El Sauzal / Cuatro Milpas
  if (nameLower.includes('arroyo') || nameLower.includes('cañada') || nameLower.includes('cauce')) {
    return {
      featureTag: 'cauce=local',
      featureTypeLabel: getFeatureTypeLabel(props) || 'Arroyo local',
      hazardWeight: 0.9,
      hazardTierLabel: 'Moderado (Arroyo)',
      isMajorHydraulic: true,
    };
  }

  return {
    featureTag: waterway ? `waterway=${waterway}` : natural ? `natural=${natural}` : 'custom',
    featureTypeLabel: getFeatureTypeLabel(props) || 'Elemento hídrico',
    hazardWeight: 0.75,
    hazardTierLabel: 'Moderado-bajo',
    isMajorHydraulic: false,
  };
}

function checkPolylineCoords(
  p: LatLngPoint,
  coords: Position[],
  featureName: string,
  meta: HydraulicFeatureClassification,
  best: WaterwayDistanceResult | null
): WaterwayDistanceResult | null {
  let currentBest = best;
  for (let i = 0; i < coords.length - 1; i++) {
    const a = { lat: coords[i][1], lng: coords[i][0] };
    const b = { lat: coords[i + 1][1], lng: coords[i + 1][0] };
    const res = pointToSegmentNearest(p, a, b);
    if (!currentBest || res.distanceM < currentBest.distanceM) {
      currentBest = {
        distanceM: res.distanceM,
        nearestName: featureName,
        nearestPoint: res.point,
        insideChannel: false,
        ...meta,
      };
    }
  }
  return currentBest;
}

/**
 * Calculates minimum distance (in meters) from a clicked point to all loaded
 * waterway lines, flood polygons, and custom GeoJSON waterways.
 * Pass `{ majorOnly: true }` to locate the nearest dam, river, stream, or major waterbody.
 */
export function minDistanceToWaterways(
  p: LatLngPoint,
  layers: GisLayerRecord[],
  options?: { majorOnly?: boolean }
): WaterwayDistanceResult | null {
  let best: WaterwayDistanceResult | null = null;
  const majorOnly = options?.majorOnly ?? false;

  for (const layer of layers) {
    if (!layer.visible) continue;
    // Skip hillside slope polygons & cliffs when measuring distance to waterways/arroyos
    if (layer.category === 'slope') continue;

    const features = extractFeatures(layer.data);
    for (const feature of features) {
      const geom = feature.geometry;
      if (!geom) continue;
      const name = getFeatureDisplayName(feature, layer.name);
      const meta = classifyHydraulicFeature(
        feature.properties as Record<string, unknown> | null | undefined,
        layer.category,
        name
      );
      if (majorOnly && !meta.isMajorHydraulic) continue;

      if (geom.type === 'LineString') {
        best = checkPolylineCoords(p, geom.coordinates, name, meta, best);
      } else if (geom.type === 'MultiLineString') {
        for (const line of geom.coordinates) {
          best = checkPolylineCoords(p, line, name, meta, best);
        }
      } else if (geom.type === 'Polygon') {
        if (pointInPolygonCoords(p, geom.coordinates)) {
          return {
            distanceM: 0,
            nearestName: name,
            nearestPoint: p,
            insideChannel: true,
            ...meta,
          };
        }
        for (const ring of geom.coordinates) {
          best = checkPolylineCoords(p, ring, name, meta, best);
        }
      } else if (geom.type === 'MultiPolygon') {
        for (const poly of geom.coordinates) {
          if (pointInPolygonCoords(p, poly)) {
            return {
              distanceM: 0,
              nearestName: name,
              nearestPoint: p,
              insideChannel: true,
              ...meta,
            };
          }
          for (const ring of poly) {
            best = checkPolylineCoords(p, ring, name, meta, best);
          }
        }
      } else if (geom.type === 'Point' && layer.category === 'custom') {
        const pt = { lat: geom.coordinates[1], lng: geom.coordinates[0] };
        const d = haversineMeters(p, pt);
        if (!best || d < best.distanceM) {
          best = {
            distanceM: d,
            nearestName: name,
            nearestPoint: pt,
            insideChannel: false,
            ...meta,
          };
        }
      }
    }
  }

  return best;
}

/**
 * Calculates minimum distance (in meters) to visible natural=cliff escarpment lines.
 */
export function minDistanceToCliffs(
  p: LatLngPoint,
  layers: GisLayerRecord[]
): CliffDistanceResult | null {
  let best: CliffDistanceResult | null = null;
  for (const layer of layers) {
    if (!layer.visible || layer.category !== 'slope') continue;
    for (const feature of extractFeatures(layer.data)) {
      if (feature.properties?.natural !== 'cliff') continue;
      const geom = feature.geometry;
      if (!geom) continue;
      const name = getFeatureDisplayName(feature, 'Acantilado / Escarpe');
      const checkLine = (coords: Position[]) => {
        for (let i = 0; i < coords.length - 1; i++) {
          const r = pointToSegmentNearest(
            p,
            { lat: coords[i][1], lng: coords[i][0] },
            { lat: coords[i + 1][1], lng: coords[i + 1][0] }
          );
          if (!best || r.distanceM < best.distanceM) {
            best = { distanceM: r.distanceM, nearestName: name };
          }
        }
      };
      if (geom.type === 'LineString') checkLine(geom.coordinates);
      else if (geom.type === 'MultiLineString') geom.coordinates.forEach(checkLine);
    }
  }
  return best;
}

/**
 * Checks whether a point lies inside any visible vulnerable hillside polygon.
 */
export function checkInsideSlopeZone(
  p: LatLngPoint,
  layers: GisLayerRecord[]
): SlopeZoneMatch | null {
  for (const layer of layers) {
    if (!layer.visible || layer.category !== 'slope') continue;
    const features = extractFeatures(layer.data);
    for (const feature of features) {
      const geom = feature.geometry;
      if (!geom) continue;
      const name = getFeatureDisplayName(feature, layer.name);
      const description =
        typeof feature.properties?.descripcion === 'string'
          ? feature.properties.descripcion
          : typeof feature.properties?.description === 'string'
            ? feature.properties.description
            : undefined;

      if (geom.type === 'Polygon' && pointInPolygonCoords(p, geom.coordinates)) {
        return { name, description };
      }
      if (geom.type === 'MultiPolygon') {
        for (const poly of geom.coordinates) {
          if (pointInPolygonCoords(p, poly)) {
            return { name, description };
          }
        }
      }
    }
  }
  return null;
}

export function classifyUploadedGeoJsonCategory(obj: GeoJsonObject): GisLayerRecord['category'] {
  const features = extractFeatures(obj);
  let hasLine = false;
  let hasSlopeHint = false;
  let hasWaterHint = false;

  for (const f of features) {
    const type = f.geometry?.type;
    if (type === 'LineString' || type === 'MultiLineString') hasLine = true;
    const text = JSON.stringify(f.properties || {}).toLowerCase();
    if (/ladera|deslave|pendiente|talud|slope|landslide/.test(text)) hasSlopeHint = true;
    if (/waterway|stream|river|arroyo|canal|cauce|inund|flood|drain|water/.test(text)) {
      hasWaterHint = true;
    }
  }

  if (hasSlopeHint && !hasWaterHint) return 'slope';
  if (hasWaterHint || hasLine) return 'waterway';
  return 'custom';
}

export interface HoveredFeatureInfo {
  title: string;
  typeLabel: string;
  tags: string[];
  description: string;
  layerCategory: GisLayerRecord['category'];
}

function buildHoveredFeatureInfo(
  feature: Feature,
  layer: GisLayerRecord
): HoveredFeatureInfo {
  const props = (feature.properties || {}) as Record<string, unknown>;
  const title = getFeatureDisplayName(feature, layer.name);
  const typeLabel = getFeatureTypeLabel(props);
  const rawDesc = props.descripcion ?? props.description ?? props.riesgoBase ?? '';
  const description = typeof rawDesc === 'string' ? rawDesc : String(rawDesc || '');

  const tags: string[] = [];
  if (props.intermittent === 'yes') tags.push('Intermitente');
  if (props.tunnel === 'culvert') tags.push('Entubado / alcantarilla');
  if (props.height) tags.push(`Altura: ${String(props.height)} m`);
  if (props.width) tags.push(`Ancho: ${String(props.width)} m`);

  return {
    title: String(title),
    typeLabel: typeLabel && typeLabel !== title ? typeLabel : '',
    tags,
    description,
    layerCategory: layer.category,
  };
}

function minDistanceToLineCoords(p: LatLngPoint, coords: Position[]): number {
  let best = Infinity;
  for (let i = 0; i < coords.length - 1; i++) {
    const a = { lat: coords[i][1], lng: coords[i][0] };
    const b = { lat: coords[i + 1][1], lng: coords[i + 1][0] };
    const d = pointToSegmentNearest(p, a, b).distanceM;
    if (d < best) best = d;
  }
  return best;
}

/**
 * Pure geometric hit-test for non-interactive hover tooltips so map clicks
 * always pass straight through to Leaflet's map container without SVG interception.
 * Priority: Points -> Lines (within tolerance) -> Polygons (exact containment).
 */
export function findFeatureAtPoint(
  p: LatLngPoint,
  layers: GisLayerRecord[],
  lineToleranceM: number
): HoveredFeatureInfo | null {
  let bestPoint: { dist: number; info: HoveredFeatureInfo } | null = null;
  let bestLine: { dist: number; info: HoveredFeatureInfo } | null = null;
  let hitPolygon: HoveredFeatureInfo | null = null;

  const pointTolM = lineToleranceM * 1.4;

  // Iterate top-to-bottom (reverse render order) so upper layers win ties
  for (let li = layers.length - 1; li >= 0; li--) {
    const layer = layers[li];
    if (!layer.visible) continue;
    const features = extractFeatures(layer.data);

    for (let fi = features.length - 1; fi >= 0; fi--) {
      const feature = features[fi];
      const geom = feature.geometry;
      if (!geom) continue;

      if (geom.type === 'Point') {
        const d = haversineMeters(p, { lat: geom.coordinates[1], lng: geom.coordinates[0] });
        if (d <= pointTolM && (!bestPoint || d < bestPoint.dist)) {
          bestPoint = { dist: d, info: buildHoveredFeatureInfo(feature, layer) };
        }
      } else if (geom.type === 'LineString') {
        const d = minDistanceToLineCoords(p, geom.coordinates);
        if (d <= lineToleranceM && (!bestLine || d < bestLine.dist)) {
          bestLine = { dist: d, info: buildHoveredFeatureInfo(feature, layer) };
        }
      } else if (geom.type === 'MultiLineString') {
        let minD = Infinity;
        for (const line of geom.coordinates) {
          const d = minDistanceToLineCoords(p, line);
          if (d < minD) minD = d;
        }
        if (minD <= lineToleranceM && (!bestLine || minD < bestLine.dist)) {
          bestLine = { dist: minD, info: buildHoveredFeatureInfo(feature, layer) };
        }
      } else if (!hitPolygon && geom.type === 'Polygon') {
        if (pointInPolygonCoords(p, geom.coordinates)) {
          hitPolygon = buildHoveredFeatureInfo(feature, layer);
        }
      } else if (!hitPolygon && geom.type === 'MultiPolygon') {
        for (const poly of geom.coordinates) {
          if (pointInPolygonCoords(p, poly)) {
            hitPolygon = buildHoveredFeatureInfo(feature, layer);
            break;
          }
        }
      }
    }
  }

  if (bestPoint) return bestPoint.info;
  if (bestLine) return bestLine.info;
  return hitPolygon;
}

