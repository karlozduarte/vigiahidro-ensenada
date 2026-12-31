import type { Feature, FeatureCollection } from 'geojson';

export interface MapBoundsBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

const WATERWAY_LABELS_ES: Record<string, string> = {
  river: 'Río / Arroyo principal',
  stream: 'Arroyo estacional',
  canal: 'Canal pluvial',
  drain: 'Dren / Canaleta',
  wadi: 'Cauce intermitente',
  ditch: 'Zanja de drenaje',
};

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

/**
 * Fetches real OpenStreetMap waterway vectors (rivers, streams, canals, drains,
 * wadis) for the given map bounding box directly from Overpass API.
 */
export async function fetchOsmWaterwaysInBounds(bounds: MapBoundsBox): Promise<{
  featureCollection: FeatureCollection;
  namedCount: number;
}> {
  const latSpan = Math.abs(bounds.north - bounds.south);
  const lngSpan = Math.abs(bounds.east - bounds.west);

  if (latSpan > 0.45 || lngSpan > 0.55) {
    throw new Error(
      'El área visible es demasiado grande. Acerca el mapa a una delegación o valle específico (ej. El Sauzal o Maneadero) antes de consultar Overpass.'
    );
  }

  const bbox = `${bounds.south.toFixed(4)},${bounds.west.toFixed(4)},${bounds.north.toFixed(4)},${bounds.east.toFixed(4)}`;
  const query = `[out:json][timeout:18];way["waterway"~"^(river|stream|canal|drain|wadi|ditch)$"](${bbox});out tags geom;`;

  let lastError: Error | null = null;
  let data: { elements?: Array<{ type: string; id: number; tags?: Record<string, string>; geometry?: Array<{ lon: number; lat: number }> }> } | null = null;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        },
        body: `data=${encodeURIComponent(query)}`,
      });
      if (!response.ok) {
        throw new Error(`Overpass devolvió estado ${response.status}`);
      }
      const text = await response.text();
      if (!text.trim().startsWith('{')) {
        throw new Error('El servidor Overpass está temporalmente saturado.');
      }
      data = JSON.parse(text);
      break;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Error consultando Overpass API.');
    }
  }

  if (!data) {
    throw lastError ?? new Error('No fue posible conectar con Overpass API.');
  }

  const features: Feature[] = [];
  let namedCount = 0;

  for (const el of data.elements ?? []) {
    if (el.type !== 'way' || !Array.isArray(el.geometry) || el.geometry.length < 2) continue;
    const ww = el.tags?.waterway || 'stream';
    const label = WATERWAY_LABELS_ES[ww] || 'Cauce natural';
    const rawName = el.tags?.name?.trim();
    if (rawName) namedCount++;
    const displayName = rawName || `${label} (OSM #${el.id})`;

    features.push({
      type: 'Feature',
      properties: {
        nombre: displayName,
        tipo: label,
        waterway: ww,
        origen: 'OpenStreetMap (Overpass en vivo)',
      },
      geometry: {
        type: 'LineString',
        coordinates: el.geometry.map((pt) => [
          Number(pt.lon.toFixed(5)),
          Number(pt.lat.toFixed(5)),
        ]),
      },
    });
  }

  if (features.length === 0) {
    throw new Error(
      'OpenStreetMap no tiene cauces etiquetados dentro de esta vista. Puedes alejar ligeramente o cargar un archivo .GeoJSON propio.'
    );
  }

  return {
    featureCollection: {
      type: 'FeatureCollection',
      features,
    },
    namedCount,
  };
}
