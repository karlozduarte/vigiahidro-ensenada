import type { Feature, FeatureCollection } from 'geojson';
import arroyosEnsenadaRaw from './arroyosEnsenada.json';
import type { GisLayerRecord } from '../types/gis';

export const ENSENADA_CENTER: [number, number] = [31.8667, -116.5964];
export const ENSENADA_DEFAULT_ZOOM = 12.5;

export const MAX_LOCAL_BASIN_DISTANCE_M = 2500;

export const QUICK_TEST_POINTS = [
  {
    id: 'cuatro-milpas-el-sauzal',
    name: 'Cuatro Milpas · El Sauzal',
    detail: 'Cañón local · Subcuenca El Sauzal',
    lat: 31.8949,
    lng: -116.6764,
  },
  {
    id: 'el-sauzal-san-miguel',
    name: 'El Sauzal · Arroyo San Miguel',
    detail: 'Subcuenca norte · Desembocadura',
    lat: 31.9016,
    lng: -116.7278,
  },
  {
    id: 'arroyo-ensenada',
    name: 'Arroyo Ensenada',
    detail: 'Cauce centro · Av. Reforma',
    lat: 31.8648,
    lng: -116.6095,
  },
  {
    id: 'arroyo-el-gallo',
    name: 'Arroyo El Gallo',
    detail: 'Valle Dorado · Desembocadura',
    lat: 31.8358,
    lng: -116.6012,
  },
  {
    id: 'ladera-dona-petra',
    name: 'Ladera Doña Petra',
    detail: 'Pendiente pronunciada · Norte',
    lat: 31.8998,
    lng: -116.6062,
  },
];

const rawUserCollection = arroyosEnsenadaRaw as FeatureCollection;

function isCliffFeature(feature: Feature): boolean {
  return feature.properties?.natural === 'cliff';
}

function isPolygonFeature(feature: Feature): boolean {
  const geomType = feature.geometry?.type;
  return geomType === 'Polygon' || geomType === 'MultiPolygon';
}

const userWaterwaysCollection: FeatureCollection = {
  type: 'FeatureCollection',
  features: rawUserCollection.features.filter(
    (f) => !isCliffFeature(f) && !isPolygonFeature(f)
  ),
};

const userWaterbodiesCollection: FeatureCollection = {
  type: 'FeatureCollection',
  features: rawUserCollection.features.filter(
    (f) => !isCliffFeature(f) && isPolygonFeature(f)
  ),
};

const userCliffsCollection: FeatureCollection = {
  type: 'FeatureCollection',
  features: rawUserCollection.features.filter((f) => isCliffFeature(f)),
};

export const USER_GEOJSON_COUNTS = {
  total: rawUserCollection.features.length,
  waterways: userWaterwaysCollection.features.length,
  waterbodies: userWaterbodiesCollection.features.length,
  cliffs: userCliffsCollection.features.length,
};

/**
 * Supplemental local channels in El Sauzal not tagged in OpenStreetMap,
 * traced along verified topographic thalwegs (lowest canyon lines) using
 * Open-Meteo Elevation DEM sampling.
 */
const elSauzalLocalChannels: FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: {
        nombre: 'Arroyo Cuatro Milpas (Cauce Principal)',
        tipo: 'Cauce de cañón / No etiquetado en OSM',
        descripcion:
          'Escurrimiento principal del Cañón de Cuatro Milpas en El Sauzal, trazado por fondo topográfico (76 m → 0 msnm) hasta la costa.',
        origen: 'Trazo topográfico local (DEM Open-Meteo)',
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [-116.6750, 31.9060],
          [-116.6720, 31.9030],
          [-116.6720, 31.9000],
          [-116.6720, 31.8980],
          [-116.6720, 31.8960],
          [-116.6750, 31.8949],
          [-116.6780, 31.8940],
          [-116.6790, 31.8930],
          [-116.6810, 31.8910],
          [-116.6810, 31.8890],
          [-116.6830, 31.8870],
          [-116.6870, 31.8870],
          [-116.6890, 31.8870],
          [-116.6910, 31.8890],
          [-116.6930, 31.8890],
        ],
      },
    },
    {
      type: 'Feature',
      properties: {
        nombre: 'Tributario Oriental — Arroyo Cuatro Milpas',
        tipo: 'Arroyo estacional / Confluencia',
        descripcion:
          'Cañada tributaria este que confluye con el Arroyo Cuatro Milpas a la altura de los 41 msnm.',
        origen: 'Trazo topográfico local (DEM Open-Meteo)',
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [-116.6620, 31.8980],
          [-116.6660, 31.8960],
          [-116.6690, 31.8960],
          [-116.6720, 31.8960],
        ],
      },
    },
    {
      type: 'Feature',
      properties: {
        nombre: 'Arroyo El Sauzal (Corredor Carr. Tecate – El Sauzal)',
        tipo: 'Cauce de cañada / Drenaje costero',
        descripcion:
          'Cauce natural paralelo al oeste de Cuatro Milpas que desagua a lo largo del corredor carretero hacia la costa de El Sauzal (33 m → 4 msnm).',
        origen: 'Trazo topográfico local (DEM Open-Meteo)',
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [-116.6850, 31.9160],
          [-116.6900, 31.9120],
          [-116.6950, 31.9080],
          [-116.7000, 31.9040],
          [-116.7000, 31.9000],
          [-116.7000, 31.8960],
          [-116.7050, 31.8960],
        ],
      },
    },
  ],
};

const floodZonesFeatureCollection: FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: {
        nombre: 'Zona Baja — Arroyo Cuatro Milpas (El Sauzal)',
        tipo: 'Polígono de escurrimiento / inundación local',
        descripcion:
          'Vegas y cruces viales en la parte media-baja de Cuatro Milpas susceptibles a encharcamiento y arrastre de sedimentos.',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-116.6930, 31.8878],
            [-116.6892, 31.8856],
            [-116.6818, 31.8856],
            [-116.6788, 31.8904],
            [-116.6752, 31.8936],
            [-116.6768, 31.8958],
            [-116.6814, 31.8932],
            [-116.6838, 31.8886],
            [-116.6884, 31.8886],
            [-116.6914, 31.8904],
            [-116.6930, 31.8878],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: {
        nombre: 'Desembocadura Arroyo San Miguel (El Sauzal)',
        tipo: 'Polígono de inundación costera / fluvial',
        descripcion:
          'Zona baja y puente carretero de El Sauzal susceptible a crecidas torrenciales provenientes de la cuenca San Miguel.',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-116.7332, 31.8992],
            [-116.7274, 31.9004],
            [-116.7222, 31.9032],
            [-116.7235, 31.9056],
            [-116.7294, 31.9032],
            [-116.7339, 31.9016],
            [-116.7332, 31.8992],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: {
        nombre: 'Llanura de Inundación — Desembocadura Arroyo Ensenada',
        tipo: 'Polígono de inundación costera / fluvial',
        descripcion:
          'Zona baja cercana al Blvd. Costero y puente Reforma susceptible a encharcamiento e intrusión pluvial.',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-116.6184, 31.8554],
            [-116.6122, 31.8588],
            [-116.6088, 31.8631],
            [-116.6075, 31.8672],
            [-116.6104, 31.8677],
            [-116.6122, 31.8632],
            [-116.6152, 31.8599],
            [-116.6192, 31.8571],
            [-116.6184, 31.8554],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: {
        nombre: 'Franja de Desbordamiento — Arroyo El Gallo (Valle Dorado)',
        tipo: 'Polígono de inundación urbana',
        descripcion:
          'Vado y cruce pluvial de alta escorrentía en eventos superiores a 35 mm acumulados.',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-116.6164, 31.8315],
            [-116.6050, 31.8336],
            [-116.5948, 31.8355],
            [-116.5880, 31.8371],
            [-116.5888, 31.8394],
            [-116.5978, 31.8376],
            [-116.6062, 31.8359],
            [-116.6170, 31.8338],
            [-116.6164, 31.8315],
          ],
        ],
      },
    },
  ],
};

const slopeZonesFeatureCollection: FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: {
        nombre: 'Laderas Cañón de Cuatro Milpas (El Sauzal)',
        tipo: 'Zona de ladera vulnerable',
        descripcion:
          'Paredes pronunciadas que flanquean el cauce de Cuatro Milpas (desniveles de 60–110 m respecto al fondo del arroyo).',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-116.6796, 31.8962],
            [-116.6700, 31.8958],
            [-116.6660, 31.9010],
            [-116.6698, 31.9062],
            [-116.6788, 31.9054],
            [-116.6812, 31.8998],
            [-116.6796, 31.8962],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: {
        nombre: 'Laderas San Miguel / El Sauzal',
        tipo: 'Zona de ladera vulnerable',
        descripcion:
          'Taludes costeros y cañadas al norte de El Sauzal con escurrimiento concentrado hacia la carretera escénica.',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-116.7175, 31.8942],
            [-116.7062, 31.8962],
            [-116.7038, 31.9046],
            [-116.7124, 31.9082],
            [-116.7204, 31.9034],
            [-116.7175, 31.8942],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: {
        nombre: 'Laderas Cañón de Doña Petra',
        tipo: 'Zona de ladera vulnerable',
        descripcion:
          'Taludes pronunciados con suelo granular susceptible a erosión y desprendimientos tras saturación.',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-116.6126, 31.8944],
            [-116.6054, 31.8938],
            [-116.6034, 31.9012],
            [-116.6058, 31.9078],
            [-116.6134, 31.9062],
            [-116.6152, 31.8992],
            [-116.6126, 31.8944],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: {
        nombre: 'Laderas Loma Linda — Sector Oriental',
        tipo: 'Zona de ladera vulnerable',
        descripcion:
          'Cortes de terreno y vialidades en pendiente con escurrimiento concentrado hacia zona urbana.',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-116.5872, 31.8686],
            [-116.5784, 31.8662],
            [-116.5720, 31.8706],
            [-116.5742, 31.8764],
            [-116.5836, 31.8772],
            [-116.5886, 31.8726],
            [-116.5872, 31.8686],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: {
        nombre: 'Ladera Cerro El Vigía / Chapultepec',
        tipo: 'Zona de ladera vulnerable',
        descripcion:
          'Ladera costera de fuerte inclinación con exposición directa a precipitación orográfica.',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-116.6340, 31.8648],
            [-116.6258, 31.8642],
            [-116.6226, 31.8698],
            [-116.6264, 31.8746],
            [-116.6338, 31.8732],
            [-116.6362, 31.8686],
            [-116.6340, 31.8648],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: {
        nombre: 'Lomas de San Fernando (Sector Sur)',
        tipo: 'Zona de ladera vulnerable',
        descripcion:
          'Polígono con antecedentes históricos de deslizamientos de tierra y arrastre de lodo en tormentas.',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-116.5884, 31.7724],
            [-116.5776, 31.7718],
            [-116.5748, 31.7778],
            [-116.5798, 31.7824],
            [-116.5892, 31.7806],
            [-116.5906, 31.7754],
            [-116.5884, 31.7724],
          ],
        ],
      },
    },
  ],
};

export function createBaseEnsenadaLayers(): GisLayerRecord[] {
  return [
    {
      id: 'base-arroyos-ensenada',
      name: 'Arroyos y Cauces de Ensenada (GeoJSON)',
      source: 'base',
      category: 'waterway',
      visible: true,
      featureCount: userWaterwaysCollection.features.length,
      data: userWaterwaysCollection,
      color: '#0369a1',
    },
    {
      id: 'base-cuerpos-agua-ensenada',
      name: 'Cuerpos de Agua y Presas (GeoJSON)',
      source: 'base',
      category: 'waterway',
      visible: true,
      featureCount: userWaterbodiesCollection.features.length,
      data: userWaterbodiesCollection,
      color: '#0284c7',
      fillColor: '#38bdf8',
    },
    {
      id: 'base-arroyos-el-sauzal-local',
      name: 'Cauces El Sauzal / Cuatro Milpas (DEM local)',
      source: 'base',
      category: 'waterway',
      visible: true,
      featureCount: elSauzalLocalChannels.features.length,
      data: elSauzalLocalChannels,
      color: '#0e7490',
    },
    {
      id: 'base-acantilados-ensenada',
      name: 'Acantilados y Escarpes (GeoJSON)',
      source: 'base',
      category: 'slope',
      visible: true,
      featureCount: userCliffsCollection.features.length,
      data: userCliffsCollection,
      color: '#c2410c',
    },
    {
      id: 'base-llanuras-inundacion',
      name: 'Zonas de Desbordamiento e Inundación',
      source: 'base',
      category: 'floodzone',
      visible: true,
      featureCount: floodZonesFeatureCollection.features.length,
      data: floodZonesFeatureCollection,
      color: '#0284c7',
      fillColor: '#38bdf8',
    },
    {
      id: 'base-laderas-vulnerables',
      name: 'Laderas Vulnerables a Deslave',
      source: 'base',
      category: 'slope',
      visible: true,
      featureCount: slopeZonesFeatureCollection.features.length,
      data: slopeZonesFeatureCollection,
      color: '#c2410c',
      fillColor: '#fb923c',
    },
  ];
}
