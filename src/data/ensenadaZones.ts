import type { LatLngPoint, RegionalZoneDefinition } from '../types/gis';

/**
 * Simplified land footprint for the Municipality of Ensenada (north to Punta Colonet,
 * Pacific coast west to Sierra de Juárez east). Used to clip Voronoi cells cleanly
 * with zero gaps, zero overlaps, and realistic coastal alignment.
 */
const MUNICIPAL_LAND_CLIP_LNGLAT: [number, number][] = [
  [-116.905, 32.145], // North coast (La Misión)
  [-116.820, 32.180], // North edge west
  [-116.450, 32.195], // North Valle de Guadalupe / Tecate border
  [-115.865, 32.150], // NE Sierra de Juárez
  [-115.865, 31.820], // East Sierra de Juárez central
  [-115.900, 31.520], // East Sierra south / El Álamo
  [-116.030, 31.180], // SE near San Vicente
  [-116.060, 30.975], // SE Punta Colonet inland
  [-116.320, 30.975], // South coast Colonet
  [-116.340, 31.120], // Colonet bay
  [-116.415, 31.265], // Eréndira coast
  [-116.565, 31.425], // Puerto San José / coast
  [-116.655, 31.555], // Santo Tomás coast
  [-116.685, 31.665], // South of Punta Banda
  [-116.755, 31.725], // Punta Banda / La Bufadora tip
  [-116.665, 31.765], // Bahía Todos Santos south
  [-116.628, 31.825], // Estero / Chapultepec coast
  [-116.645, 31.872], // Ensenada port / bay
  [-116.725, 31.902], // El Sauzal / San Miguel coast
  [-116.815, 31.995], // Salsipuedes / north highway coast
  [-116.905, 32.145], // Close ring
];

interface SeedZone {
  id: string;
  name: string;
  shortName: string;
  delegation: string;
  sector: RegionalZoneDefinition['sector'];
  center: LatLngPoint;
  description: string;
}

const ENSENADA_ZONE_SEEDS: SeedZone[] = [
  {
    id: 'la-mision',
    name: 'La Misión',
    shortName: 'La Misión',
    delegation: 'Delegación La Misión',
    sector: 'Valle Norte',
    center: { lat: 32.092, lng: -116.825 },
    description: 'Corredor costero norte, cuenca baja del Arroyo Guadalupe y taludes de la Escénica.',
  },
  {
    id: 'valle-guadalupe',
    name: 'Valle de Guadalupe / Francisco Zarco',
    shortName: 'Valle de Guadalupe',
    delegation: 'Delegación Francisco Zarco',
    sector: 'Valle Norte',
    center: { lat: 32.095, lng: -116.578 },
    description: 'Valle agrícola y vitivinícola sobre la cuenca media del Arroyo Guadalupe.',
  },
  {
    id: 'san-antonio-necua',
    name: 'Valle de San Rafael / Necua',
    shortName: 'San Antonio Necua',
    delegation: 'Valle de Guadalupe – Oriente',
    sector: 'Valle Norte',
    center: { lat: 32.048, lng: -116.365 },
    description: 'Cuenca alta que drena hacia el Valle de Guadalupe y conecta con Ojos Negros.',
  },
  {
    id: 'san-antonio-minas',
    name: 'San Antonio de las Minas',
    shortName: 'San Antonio Minas',
    delegation: 'Delegación San Antonio de las Minas',
    sector: 'Valle Norte',
    center: { lat: 31.976, lng: -116.618 },
    description: 'Acceso norte al Valle de Guadalupe con lomeríos y escurrimientos hacia El Sauzal.',
  },
  {
    id: 'el-sauzal',
    name: 'El Sauzal',
    shortName: 'El Sauzal',
    delegation: 'Delegación El Sauzal',
    sector: 'Urbano / Bahía',
    center: { lat: 31.898, lng: -116.688 },
    description: 'Zona costera e industrial norte; incluye arroyos San Miguel, Cuatro Milpas y taludes costeros.',
  },
  {
    id: 'ensenada-centro',
    name: 'Ensenada Centro',
    shortName: 'Ensenada Centro',
    delegation: 'Zona Urbana Centro',
    sector: 'Urbano / Bahía',
    center: { lat: 31.868, lng: -116.602 },
    description: 'Núcleo urbano principal, Arroyo Ensenada, Doña Petra y cuenca de la Presa Emilio López Zamora.',
  },
  {
    id: 'chapultepec',
    name: 'Chapultepec',
    shortName: 'Chapultepec',
    delegation: 'Delegación Chapultepec',
    sector: 'Urbano / Bahía',
    center: { lat: 31.820, lng: -116.588 },
    description: 'Sector sur urbano (Valle Dorado, Arroyo El Gallo, Cerro El Vigía y Estero).',
  },
  {
    id: 'ojos-negros',
    name: 'Ojos Negros',
    shortName: 'Ojos Negros',
    delegation: 'Delegación Real del Castillo',
    sector: 'Valle / Sierra',
    center: { lat: 31.912, lng: -116.255 },
    description: 'Valle interior al este de Ensenada con abanicos aluviales y escurrimiento serrano.',
  },
  {
    id: 'sierra-juarez-norte',
    name: 'Sierra de Juárez',
    shortName: 'Sierra de Juárez',
    delegation: 'Sierra de Juárez · Laguna Hanson',
    sector: 'Valle / Sierra',
    center: { lat: 32.025, lng: -115.965 },
    description: 'Zona serrana alta (Parque Nacional Constitución de 1857) de recarga y tormentas orográficas.',
  },
  {
    id: 'maneadero',
    name: 'Maneadero',
    shortName: 'Maneadero',
    delegation: 'Delegación Maneadero',
    sector: 'Urbano / Bahía',
    center: { lat: 31.715, lng: -116.555 },
    description: 'Valle agrícola de cota baja al sur de la bahía, expuesto a escurrimientos de San Carlos.',
  },
  {
    id: 'la-bufadora',
    name: 'La Bufadora / Punta Banda',
    shortName: 'La Bufadora',
    delegation: 'Península de Punta Banda',
    sector: 'Urbano / Bahía',
    center: { lat: 31.722, lng: -116.706 },
    description: 'Península rocosa con laderas costeras pronunciadas y acantilados expuestos a lluvia intensa.',
  },
  {
    id: 'sierra-juarez-sur',
    name: 'Sierra de Juárez Sur / El Álamo',
    shortName: 'El Álamo / Sierra Sur',
    delegation: 'Región Sierra Sur',
    sector: 'Valle / Sierra',
    center: { lat: 31.660, lng: -116.055 },
    description: 'Mesa serrana y cañadas que aportan escurrimientos hacia Santo Tomás y San Vicente.',
  },
  {
    id: 'uruapan',
    name: 'Uruapan / La Grulla',
    shortName: 'Uruapan',
    delegation: 'Corredor Maneadero – Santo Tomás',
    sector: 'Corredor Sur',
    center: { lat: 31.635, lng: -116.445 },
    description: 'Tramo serrano y agrícola de la Carretera Transpeninsular entre Maneadero y Santo Tomás.',
  },
  {
    id: 'santo-tomas',
    name: 'Santo Tomás',
    shortName: 'Santo Tomás',
    delegation: 'Delegación Santo Tomás',
    sector: 'Corredor Sur',
    center: { lat: 31.545, lng: -116.395 },
    description: 'Valle vitivinícola y cauce del Arroyo Santo Tomás rodeado de laderas medias.',
  },
  {
    id: 'puerto-san-jose',
    name: 'Puerto San José / Costa Sur',
    shortName: 'Costa Sur',
    delegation: 'Litoral Santo Tomás – Eréndira',
    sector: 'Corredor Sur',
    center: { lat: 31.425, lng: -116.495 },
    description: 'Franja costera de acantilados, terrazas marinas y arroyos intermitentes.',
  },
  {
    id: 'san-vicente',
    name: 'San Vicente',
    shortName: 'San Vicente',
    delegation: 'Delegación San Vicente',
    sector: 'Corredor Sur',
    center: { lat: 31.326, lng: -116.235 },
    description: 'Delegación sur sobre el valle y cuenca del Río San Vicente, cruce crítico de la Carretera 1.',
  },
  {
    id: 'erendira',
    name: 'Eréndira',
    shortName: 'Eréndira',
    delegation: 'Delegación Eréndira',
    sector: 'Corredor Sur',
    center: { lat: 31.275, lng: -116.365 },
    description: 'Comunidad costera al oeste de San Vicente en la desembocadura del corredor fluvial.',
  },
  {
    id: 'punta-colonet',
    name: 'Punta Colonet',
    shortName: 'Punta Colonet',
    delegation: 'Delegación Punta Colonet',
    sector: 'Corredor Sur',
    center: { lat: 31.068, lng: -116.215 },
    description: 'Planicie costera y mesa litoral sur expuesta a avenidas de arroyos estacionales.',
  },
];

/**
 * Clips a polygon [lng, lat][] against the half-plane defined by:
 *   dot(x - mid, normal) <= 0
 * where `normal` points FROM seed `p` TOWARD neighbor `q` (in aspect-corrected degrees).
 * Because every Voronoi cell is convex, Sutherland–Hodgman clipping preserves exact
 * contiguity with zero gaps and zero overlaps.
 */
function clipPolygonByHalfPlane(
  poly: [number, number][],
  midLng: number,
  midLat: number,
  nx: number,
  ny: number,
  cosLat: number
): [number, number][] {
  if (poly.length === 0) return [];
  const inside = (pt: [number, number]) => {
    const dx = (pt[0] - midLng) * cosLat;
    const dy = pt[1] - midLat;
    return dx * nx + dy * ny <= 1e-12;
  };
  const intersect = (a: [number, number], b: [number, number]): [number, number] => {
    const ax = (a[0] - midLng) * cosLat;
    const ay = a[1] - midLat;
    const bx = (b[0] - midLng) * cosLat;
    const by = b[1] - midLat;
    const da = ax * nx + ay * ny;
    const db = bx * nx + by * ny;
    const t = Math.abs(da - db) < 1e-15 ? 0 : da / (da - db);
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  };

  const out: [number, number][] = [];
  for (let i = 0; i < poly.length; i++) {
    const curr = poly[i];
    const prev = poly[(i + poly.length - 1) % poly.length];
    const currIn = inside(curr);
    const prevIn = inside(prev);
    if (currIn) {
      if (!prevIn) out.push(intersect(prev, curr));
      out.push(curr);
    } else if (prevIn) {
      out.push(intersect(prev, curr));
    }
  }
  return out;
}

function buildVoronoiZones(): RegionalZoneDefinition[] {
  const baseRing = MUNICIPAL_LAND_CLIP_LNGLAT.slice(0, -1); // open ring for clipping
  const cosLat = Math.cos((31.65 * Math.PI) / 180);

  return ENSENADA_ZONE_SEEDS.map((seed) => {
    let cell: [number, number][] = baseRing.map(([lng, lat]) => [lng, lat]);
    for (const other of ENSENADA_ZONE_SEEDS) {
      if (other.id === seed.id) continue;
      const midLng = (seed.center.lng + other.center.lng) / 2;
      const midLat = (seed.center.lat + other.center.lat) / 2;
      const nx = (other.center.lng - seed.center.lng) * cosLat;
      const ny = other.center.lat - seed.center.lat;
      cell = clipPolygonByHalfPlane(cell, midLng, midLat, nx, ny, cosLat);
      if (cell.length === 0) break;
    }

    // Close ring in [lat, lng] format for Leaflet & GeoJSON conversions
    const closedLatLng: [number, number][] = cell.map(([lng, lat]) => [
      Number(lat.toFixed(5)),
      Number(lng.toFixed(5)),
    ]);
    if (closedLatLng.length > 0) {
      closedLatLng.push([closedLatLng[0][0], closedLatLng[0][1]]);
    }

    return {
      ...seed,
      polygon: closedLatLng,
    };
  });
}

export const REGIONAL_ZONES: RegionalZoneDefinition[] = buildVoronoiZones();

export const MUNICIPAL_CENTER: [number, number] = [31.63, -116.38];
export const MUNICIPAL_DEFAULT_ZOOM = 8.5;
export const URBAN_FOCUS_CENTER: [number, number] = [31.862, -116.615];
export const URBAN_FOCUS_ZOOM = 12;
