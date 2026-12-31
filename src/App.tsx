import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ControlSidebar } from './components/ControlSidebar';
import { ExecutivePanel } from './components/ExecutivePanel';
import { MapViewport } from './components/MapViewport';
import { TopBar } from './components/TopBar';
import { createBaseEnsenadaLayers, USER_GEOJSON_COUNTS } from './data/ensenadaLayers';
import { REGIONAL_ZONES } from './data/ensenadaZones';
import type {
  ElevationCrossSample,
  ForecastHorizonHours,
  GisLayerRecord,
  HazardMode,
  LatLngPoint,
  LocalPointInspectionRaw,
  MapClickMode,
  RainViewerMeta,
  RegionalForecastBatchPayload,
} from './types/gis';
import { downloadStandaloneRegionalReport } from './utils/exportStandaloneHtml';
import { minDistanceToWaterways } from './utils/geoMath';
import {
  fetchLocalElevation3x3WithRef,
  fetchRegionalElevationBatch,
  fetchRegionalForecastBatch,
} from './utils/openMeteo';
import { fetchOsmWaterwaysInBounds, type MapBoundsBox } from './utils/overpass';
import { fetchRainViewerMeta, sampleRainViewerAtPoint } from './utils/radarUtils';
import {
  readForecastCache,
  readTerrainCache,
  TERRAIN_SPACING_M,
  writeForecastCache,
  writeTerrainCache,
} from './utils/regionalCache';
import {
  computeZoneHydroStats,
  evaluateLocalPointRisk,
  evaluateRegionalZoneRisk,
  pointInLatLngRing,
} from './utils/regionalRisk';

type MobileTab = 'mapa' | 'controles' | 'reporte';

export default function App() {
  const [layers, setLayers] = useState<GisLayerRecord[]>(() => createBaseEnsenadaLayers());
  const [horizonHours, setHorizonHours] = useState<ForecastHorizonHours>(24);
  const [hazardMode, setHazardMode] = useState<HazardMode>('COMPUESTO');
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<MobileTab>('mapa');

  const [terrainByZone, setTerrainByZone] = useState<Record<string, ElevationCrossSample>>({});
  const [terrainSavedAt, setTerrainSavedAt] = useState<string | null>(null);
  const [terrainLoading, setTerrainLoading] = useState<boolean>(false);

  const [forecastPayload, setForecastPayload] = useState<RegionalForecastBatchPayload | null>(null);
  const [forecastLoading, setForecastLoading] = useState<boolean>(false);
  const [forecastError, setForecastError] = useState<string | null>(null);
  const [forecastFromCache, setForecastFromCache] = useState<boolean>(false);
  const [forecastCacheAgeMin, setForecastCacheAgeMin] = useState<number | null>(null);

  const [layerMessage, setLayerMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [overpassLoading, setOverpassLoading] = useState<boolean>(false);
  const mapBoundsRef = useRef<MapBoundsBox | null>(null);

  const [zoomTargetLayer, setZoomTargetLayer] = useState<{ id: string; trigger: number } | null>(
    null
  );
  const [focusZoneRequest, setFocusZoneRequest] = useState<{
    zoneId: string;
    trigger: number;
  } | null>(null);

  const [rainViewerEnabled, setRainViewerEnabled] = useState<boolean>(false);
  const [rainViewerLoading, setRainViewerLoading] = useState<boolean>(false);
  const [rainViewerError, setRainViewerError] = useState<string | null>(null);
  const [rainViewerMeta, setRainViewerMeta] = useState<RainViewerMeta | null>(null);
  const [rainViewerOpacity, setRainViewerOpacity] = useState<number>(0.65);

  const [clickMode, setClickMode] = useState<MapClickMode>('region');
  const userManuallySetClickModeRef = useRef<boolean>(false);
  const [localRaw, setLocalRaw] = useState<LocalPointInspectionRaw | null>(null);
  const [pendingLocalPoint, setPendingLocalPoint] = useState<LatLngPoint | null>(null);
  const [localLoading, setLocalLoading] = useState<boolean>(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [focusLocalRequest, setFocusLocalRequest] = useState<{
    lat: number;
    lng: number;
    trigger: number;
  } | null>(null);
  const [resetViewTrigger, setResetViewTrigger] = useState<number>(0);
  const localRequestSeqRef = useRef<number>(0);

  const loadTerrain = useCallback(async (forceRefresh = false) => {
    const cached = !forceRefresh ? readTerrainCache() : null;
    const missingZones = cached
      ? REGIONAL_ZONES.filter((z) => !cached.byZoneId[z.id])
      : REGIONAL_ZONES;

    if (cached && missingZones.length === 0) {
      setTerrainByZone(cached.byZoneId);
      setTerrainSavedAt(cached.savedAtLabel);
      return;
    }

    if (cached) {
      setTerrainByZone(cached.byZoneId);
      setTerrainSavedAt(cached.savedAtLabel);
    }

    setTerrainLoading(true);
    try {
      const fetched = await fetchRegionalElevationBatch(missingZones, TERRAIN_SPACING_M);
      const merged = cached ? { ...cached.byZoneId, ...fetched } : fetched;
      const saved = writeTerrainCache(merged);
      setTerrainByZone(saved.byZoneId);
      setTerrainSavedAt(saved.savedAtLabel);
    } catch (err) {
      // Keep any partial cached terrain visible; surface error gracefully
      if (!cached) {
        setForecastError(
          err instanceof Error
            ? `No se pudo obtener la elevación DEM: ${err.message}`
            : 'Error consultando Open-Meteo Elevation.'
        );
      }
    } finally {
      setTerrainLoading(false);
    }
  }, []);

  const loadForecast = useCallback(async (forceRefresh = false) => {
    if (!forceRefresh) {
      const cached = readForecastCache();
      if (cached && !cached.isExpired) {
        setForecastPayload(cached.payload);
        setForecastFromCache(true);
        setForecastCacheAgeMin(cached.ageMinutes);
        setForecastError(null);
        return;
      }
      if (cached && cached.isExpired) {
        // Show stale cache immediately while refreshing in background
        setForecastPayload(cached.payload);
        setForecastFromCache(true);
        setForecastCacheAgeMin(cached.ageMinutes);
      }
    }

    setForecastLoading(true);
    setForecastError(null);
    try {
      const fresh = await fetchRegionalForecastBatch(REGIONAL_ZONES);
      writeForecastCache(fresh);
      setForecastPayload(fresh);
      setForecastFromCache(false);
      setForecastCacheAgeMin(0);
    } catch (err) {
      setForecastError(
        err instanceof Error
          ? err.message
          : 'No fue posible actualizar el pronóstico regional.'
      );
    } finally {
      setForecastLoading(false);
    }
  }, []);

  // Load cached terrain + forecast (respecting 30 min TTL) on startup
  useEffect(() => {
    loadTerrain(false);
    loadForecast(false);
  }, [loadTerrain, loadForecast]);

  // Periodically refresh cache age display every minute
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!forecastPayload?.fetchedAtIso) return;
      const ageMs = Math.max(0, Date.now() - Date.parse(forecastPayload.fetchedAtIso));
      setForecastCacheAgeMin(Math.floor(ageMs / 60000));
    }, 60000);
    return () => window.clearInterval(id);
  }, [forecastPayload?.fetchedAtIso]);

  // Precompute hydrographic distances & feature counts whenever layers change
  const hydroByZoneId = useMemo(() => {
    const map: Record<string, ReturnType<typeof computeZoneHydroStats>> = {};
    for (const zone of REGIONAL_ZONES) {
      map[zone.id] = computeZoneHydroStats(zone, layers);
    }
    return map;
  }, [layers]);

  // Evaluate all 18 regional zones reactively for the active horizon & hazard mode
  const zoneResults = useMemo(
    () =>
      REGIONAL_ZONES.map((zone) =>
        evaluateRegionalZoneRisk({
          zone,
          terrain: terrainByZone[zone.id] ?? null,
          hydro: hydroByZoneId[zone.id],
          forecast: forecastPayload?.byZoneId[zone.id] ?? null,
          horizonHours,
          hazardMode,
        })
      ),
    [terrainByZone, hydroByZoneId, forecastPayload, horizonHours, hazardMode]
  );

  // Reactive local 30 m point evaluation so switching 12/24/48/72 h, hazard mode, layers, or radar updates instantaneously
  const localInspection = useMemo(() => {
    if (!localRaw) return null;
    const zoneResult = zoneResults.find((z) => z.zone.id === localRaw.zoneId);
    if (!zoneResult) return null;
    return evaluateLocalPointRisk({
      raw: localRaw,
      zoneResult,
      layers,
      horizonHours,
      hazardMode,
      rainViewerActive: rainViewerEnabled,
    });
  }, [localRaw, zoneResults, layers, horizonHours, hazardMode, rainViewerEnabled]);

  // If RainViewer is enabled while a local point is already pinned without a radar sample, fetch its observed pixel
  useEffect(() => {
    if (!rainViewerEnabled || !rainViewerMeta || !localRaw || localRaw.liveRadarSample) return;
    const activeFrame =
      rainViewerMeta.frames[rainViewerMeta.selectedIndex] ??
      rainViewerMeta.frames[rainViewerMeta.frames.length - 1];
    if (!activeFrame) return;

    const targetLat = localRaw.lat;
    const targetLng = localRaw.lng;
    let cancelled = false;
    sampleRainViewerAtPoint({ lat: targetLat, lng: targetLng }, rainViewerMeta.host, activeFrame)
      .then((sample) => {
        if (cancelled || !sample) return;
        setLocalRaw((prev) =>
          prev && prev.lat === targetLat && prev.lng === targetLng
            ? { ...prev, liveRadarSample: sample }
            : prev
        );
      })
      .catch(() => {
        // Keep radar reading optional and non-blocking
      });

    return () => {
      cancelled = true;
    };
  }, [rainViewerEnabled, rainViewerMeta, localRaw]);

  const handleSelectZoneFromMap = useCallback((zoneId: string) => {
    setLocalRaw(null);
    setPendingLocalPoint(null);
    setLocalError(null);
    setSelectedZoneId(zoneId);
    setMobileTab('reporte');
  }, []);

  const handleSelectZoneFromList = useCallback((zoneId: string) => {
    setLocalRaw(null);
    setPendingLocalPoint(null);
    setLocalError(null);
    setSelectedZoneId(zoneId);
    setFocusZoneRequest((prev) => ({ zoneId, trigger: (prev?.trigger ?? 0) + 1 }));
  }, []);

  const handleFocusZone = useCallback((zoneId: string) => {
    setFocusZoneRequest((prev) => ({ zoneId, trigger: (prev?.trigger ?? 0) + 1 }));
    setMobileTab('mapa');
  }, []);

  const handleClickModeChange = useCallback((mode: MapClickMode) => {
    userManuallySetClickModeRef.current = true;
    setClickMode(mode);
    setLocalError(null);
  }, []);

  const handleAutoZoomModeHint = useCallback((zoom: number) => {
    if (userManuallySetClickModeRef.current) return;
    setClickMode(zoom >= 11 ? 'local' : 'region');
  }, []);

  const handleInspectLocalPoint = useCallback(
    async (point: LatLngPoint) => {
      const zone = REGIONAL_ZONES.find((z) => pointInLatLngRing(point, z.polygon));
      if (!zone) {
        setLocalError(
          'El punto seleccionado queda fuera de las 18 zonas regionales de Ensenada. Haz clic dentro del municipio.'
        );
        setMobileTab('reporte');
        return;
      }

      const reqId = ++localRequestSeqRef.current;
      setSelectedZoneId(zone.id);
      setPendingLocalPoint(point);
      setLocalLoading(true);
      setLocalError(null);
      setMobileTab('reporte');

      try {
        const majorRef = minDistanceToWaterways(point, layers, { majorOnly: true });
        const refPoint =
          majorRef && !majorRef.insideChannel && majorRef.distanceM <= 500
            ? majorRef.nearestPoint
            : null;

        const activeFrame =
          rainViewerEnabled && rainViewerMeta
            ? (rainViewerMeta.frames[rainViewerMeta.selectedIndex] ??
              rainViewerMeta.frames[rainViewerMeta.frames.length - 1] ??
              null)
            : null;

        const [elevResult, liveRadarSample] = await Promise.all([
          fetchLocalElevation3x3WithRef(point, refPoint, 30),
          activeFrame && rainViewerMeta
            ? sampleRainViewerAtPoint(point, rainViewerMeta.host, activeFrame).catch(() => null)
            : Promise.resolve(null),
        ]);

        if (reqId !== localRequestSeqRef.current) return;

        setLocalRaw({
          lat: point.lat,
          lng: point.lng,
          zoneId: zone.id,
          terrain: elevResult.terrain,
          hydraulicRefElevM: elevResult.hydraulicRefElevM,
          liveRadarSample,
          timestamp: new Date().toLocaleTimeString('es-MX', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        });
      } catch (err) {
        if (reqId !== localRequestSeqRef.current) return;
        setLocalError(
          err instanceof Error
            ? err.message
            : 'No fue posible consultar el relieve local (30 m) para este punto.'
        );
      } finally {
        if (reqId === localRequestSeqRef.current) {
          setLocalLoading(false);
          setPendingLocalPoint(null);
        }
      }
    },
    [layers, rainViewerEnabled, rainViewerMeta]
  );

  const handleStartLocalInspectInZone = useCallback((zoneId: string) => {
    userManuallySetClickModeRef.current = true;
    setClickMode('local');
    setLocalError(null);
    setSelectedZoneId(zoneId);
    setFocusZoneRequest((prev) => ({ zoneId, trigger: (prev?.trigger ?? 0) + 1 }));
    setMobileTab('mapa');
  }, []);

  const handleClearLocalInspection = useCallback(() => {
    localRequestSeqRef.current++;
    setLocalRaw(null);
    setPendingLocalPoint(null);
    setLocalLoading(false);
    setLocalError(null);
  }, []);

  const handleFocusLocalPoint = useCallback((lat: number, lng: number) => {
    setFocusLocalRequest((prev) => ({ lat, lng, trigger: (prev?.trigger ?? 0) + 1 }));
    setMobileTab('mapa');
  }, []);

  const handleResetPanel = useCallback(() => {
    localRequestSeqRef.current++;
    userManuallySetClickModeRef.current = false;
    setClickMode('region');
    setLocalRaw(null);
    setPendingLocalPoint(null);
    setLocalLoading(false);
    setLocalError(null);
    setSelectedZoneId(null);
    setFocusZoneRequest(null);
    setFocusLocalRequest(null);
    setResetViewTrigger((prev) => prev + 1);
  }, []);

  const canResetPanel = Boolean(
    localRaw || localLoading || localError || selectedZoneId || clickMode === 'local'
  );

  const handleLoadBaseLayers = useCallback(() => {
    setLayers((prev) => {
      const customOnly = prev.filter((l) => l.source === 'geojson');
      return [...createBaseEnsenadaLayers(), ...customOnly];
    });
    setLayerMessage({
      type: 'success',
      text: `Capas base restablecidas (${USER_GEOJSON_COUNTS.total} elementos reales de arroyosEnsenada.json + cauces locales).`,
    });
  }, []);

  const handleFetchOverpass = useCallback(async () => {
    const bounds = mapBoundsRef.current;
    if (!bounds) return;
    setOverpassLoading(true);
    setLayerMessage(null);
    try {
      const { featureCollection, namedCount } = await fetchOsmWaterwaysInBounds(bounds);
      const count = featureCollection.features.length;
      const newLayer: GisLayerRecord = {
        id: `osm-overpass-${Date.now()}`,
        name: `Cauces OSM (${count} tramos)`,
        source: 'geojson',
        category: 'waterway',
        visible: true,
        featureCount: count,
        data: featureCollection,
        color: '#0284c7',
      };
      setLayers((prev) => [...prev, newLayer]);
      setLayerMessage({
        type: 'success',
        text: `Se sumaron ${count} tramos de cauces OSM (${namedCount} con nombre) al cálculo regional.`,
      });
    } catch (err) {
      setLayerMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No fue posible consultar los cauces de OpenStreetMap.',
      });
    } finally {
      setOverpassLoading(false);
    }
  }, []);

  const handleToggleLayer = useCallback((id: string) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)));
  }, []);

  const handleRemoveLayer = useCallback((id: string) => {
    setLayers((prev) => prev.filter((l) => l.id !== id));
  }, []);

  const handleZoomToLayer = useCallback((id: string) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, visible: true } : l)));
    setZoomTargetLayer((prev) => ({ id, trigger: (prev?.trigger ?? 0) + 1 }));
    setMobileTab('mapa');
  }, []);

  const handleLoadRainViewer = useCallback(async () => {
    setRainViewerLoading(true);
    setRainViewerError(null);
    try {
      const meta = await fetchRainViewerMeta();
      setRainViewerMeta(meta);
      setRainViewerEnabled(true);
    } catch (err) {
      setRainViewerError(
        err instanceof Error ? err.message : 'No fue posible cargar el radar RainViewer.'
      );
      setRainViewerEnabled(false);
    } finally {
      setRainViewerLoading(false);
    }
  }, []);

  const handleToggleRainViewer = useCallback(() => {
    if (rainViewerEnabled) {
      setRainViewerEnabled(false);
      setRainViewerError(null);
      return;
    }
    if (rainViewerMeta) {
      setRainViewerEnabled(true);
      setRainViewerError(null);
      return;
    }
    handleLoadRainViewer();
  }, [rainViewerEnabled, rainViewerMeta, handleLoadRainViewer]);

  const handleExportHtml = useCallback(() => {
    downloadStandaloneRegionalReport({
      results: zoneResults,
      horizonHours,
      hazardMode,
      fetchedAtLabel: forecastPayload?.fetchedAtLabel ?? null,
    });
  }, [zoneResults, horizonHours, hazardMode, forecastPayload?.fetchedAtLabel]);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-50 text-slate-900">
      <TopBar onExportHtml={handleExportHtml} />

      {/* Mobile View Switcher */}
      <div className="lg:hidden grid grid-cols-3 border-b border-slate-200 bg-white shrink-0 z-20">
        {(
          [
            { id: 'controles', label: 'Controles' },
            { id: 'mapa', label: 'Mapa' },
            { id: 'reporte', label: localInspection ? 'Punto' : selectedZoneId ? 'Ficha' : 'Zonas' },
          ] as { id: MobileTab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobileTab(tab.id)}
            className={`py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              mobileTab === tab.id
                ? 'border-sky-700 text-sky-800 bg-sky-50/40'
                : 'border-transparent text-slate-600'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main 3-column workbench */}
      <main className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[296px_1fr_344px] xl:grid-cols-[312px_1fr_364px]">
        <div
          className={`${
            mobileTab === 'controles' ? 'flex' : 'hidden'
          } lg:flex flex-col min-h-0 h-full overflow-hidden`}
        >
          <ControlSidebar
            layers={layers}
            horizonHours={horizonHours}
            hazardMode={hazardMode}
            forecastLoading={forecastLoading}
            forecastError={forecastError}
            forecastFetchedAt={forecastPayload?.fetchedAtLabel ?? null}
            forecastCacheAgeMin={forecastCacheAgeMin}
            forecastFromCache={forecastFromCache}
            terrainLoading={terrainLoading}
            terrainSavedAt={terrainSavedAt}
            terrainZoneCount={Object.keys(terrainByZone).length}
            totalZones={REGIONAL_ZONES.length}
            layerMessage={layerMessage}
            overpassLoading={overpassLoading}
            rainViewerEnabled={rainViewerEnabled}
            rainViewerLoading={rainViewerLoading}
            rainViewerError={rainViewerError}
            rainViewerMeta={rainViewerMeta}
            rainViewerOpacity={rainViewerOpacity}
            onHorizonChange={setHorizonHours}
            onHazardModeChange={setHazardMode}
            onRefreshForecast={() => loadForecast(true)}
            onRefreshTerrain={() => loadTerrain(true)}
            onLoadBaseLayers={handleLoadBaseLayers}
            onFetchOverpass={handleFetchOverpass}
            onToggleLayer={handleToggleLayer}
            onZoomToLayer={handleZoomToLayer}
            onRemoveLayer={handleRemoveLayer}
            onToggleRainViewer={handleToggleRainViewer}
            onRefreshRainViewer={handleLoadRainViewer}
            onRainViewerOpacityChange={setRainViewerOpacity}
          />
        </div>

        <div
          className={`${
            mobileTab === 'mapa' ? 'flex' : 'hidden'
          } lg:flex flex-col min-h-0 flex-1 h-full relative`}
        >
          <MapViewport
            zoneResults={zoneResults}
            selectedZoneId={selectedZoneId}
            localInspection={localInspection}
            pendingLocalPoint={pendingLocalPoint}
            clickMode={clickMode}
            layers={layers}
            rainViewerMeta={rainViewerMeta}
            rainViewerEnabled={rainViewerEnabled}
            rainViewerOpacity={rainViewerOpacity}
            horizonHours={horizonHours}
            hazardMode={hazardMode}
            zoomTargetLayer={zoomTargetLayer}
            focusZoneRequest={focusZoneRequest}
            focusLocalRequest={focusLocalRequest}
            resetViewTrigger={resetViewTrigger}
            overpassLoading={overpassLoading}
            onHorizonChange={setHorizonHours}
            onHazardModeChange={setHazardMode}
            onClickModeChange={handleClickModeChange}
            onAutoZoomModeHint={handleAutoZoomModeHint}
            onSelectZone={handleSelectZoneFromMap}
            onInspectLocalPoint={handleInspectLocalPoint}
            onBoundsChange={(b) => {
              mapBoundsRef.current = b;
            }}
            onFetchOverpass={handleFetchOverpass}
          />
        </div>

        <div
          className={`${
            mobileTab === 'reporte' ? 'flex' : 'hidden'
          } lg:flex flex-col min-h-0 h-full overflow-hidden`}
        >
          <ExecutivePanel
            zoneResults={zoneResults}
            selectedZoneId={selectedZoneId}
            localInspection={localInspection}
            localLoading={localLoading}
            localError={localError}
            horizonHours={horizonHours}
            hazardMode={hazardMode}
            forecastLoading={forecastLoading}
            terrainLoading={terrainLoading}
            error={forecastError}
            canResetPanel={canResetPanel}
            onSelectZone={handleSelectZoneFromList}
            onClearSelection={() => setSelectedZoneId(null)}
            onClearLocalInspection={handleClearLocalInspection}
            onResetPanel={handleResetPanel}
            onStartLocalInspectInZone={handleStartLocalInspectInZone}
            onFocusZone={handleFocusZone}
            onFocusLocalPoint={handleFocusLocalPoint}
          />
        </div>
      </main>
    </div>
  );
}
