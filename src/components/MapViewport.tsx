import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Building2,
  Crosshair,
  Loader2,
  Map as MapIcon,
  Minus,
  Plus,
  ScanSearch,
  Waves,
  X,
} from 'lucide-react';
import { MAX_LOCAL_BASIN_DISTANCE_M } from '../data/ensenadaLayers';
import {
  MUNICIPAL_CENTER,
  MUNICIPAL_DEFAULT_ZOOM,
  URBAN_FOCUS_CENTER,
  URBAN_FOCUS_ZOOM,
} from '../data/ensenadaZones';
import { REGIONAL_RISK_META } from '../utils/regionalRisk';
import { buildRainViewerTileTemplate } from '../utils/radarUtils';
import type { MapBoundsBox } from '../utils/overpass';
import type {
  BasemapType,
  ForecastHorizonHours,
  GisLayerRecord,
  HazardMode,
  LatLngPoint,
  LocalPointRiskResult,
  MapClickMode,
  RainViewerMeta,
  RegionalZoneRiskResult,
} from '../types/gis';

interface MapViewportProps {
  zoneResults: RegionalZoneRiskResult[];
  selectedZoneId: string | null;
  localInspection: LocalPointRiskResult | null;
  pendingLocalPoint: LatLngPoint | null;
  clickMode: MapClickMode;
  layers: GisLayerRecord[];
  rainViewerMeta: RainViewerMeta | null;
  rainViewerEnabled: boolean;
  rainViewerOpacity: number;
  horizonHours: ForecastHorizonHours;
  hazardMode: HazardMode;
  zoomTargetLayer: { id: string; trigger: number } | null;
  focusZoneRequest: { zoneId: string; trigger: number } | null;
  focusLocalRequest: { lat: number; lng: number; trigger: number } | null;
  resetViewTrigger: number;
  overpassLoading: boolean;
  onHorizonChange: (hours: ForecastHorizonHours) => void;
  onHazardModeChange: (mode: HazardMode) => void;
  onClickModeChange: (mode: MapClickMode) => void;
  onAutoZoomModeHint: (zoom: number) => void;
  onSelectZone: (zoneId: string) => void;
  onInspectLocalPoint: (point: LatLngPoint) => void;
  onBoundsChange: (bounds: MapBoundsBox) => void;
  onFetchOverpass: () => void;
}

const MIN_ZOOM = 7.5;
const MAX_ZOOM = 18;
const HORIZON_OPTIONS: ForecastHorizonHours[] = [12, 24, 48, 72];
const HAZARD_OPTIONS: { id: HazardMode; label: string }[] = [
  { id: 'COMPUESTO', label: 'Compuesto' },
  { id: 'INUNDACION', label: 'Inundación' },
  { id: 'DESLIZAMIENTO', label: 'Deslizamiento' },
];

const URBAN_CLUSTER_IDS = new Set(['el-sauzal', 'ensenada-centro', 'chapultepec']);

function pointInRingLatLng(lat: number, lng: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const yi = ring[i][0];
    const xi = ring[i][1];
    const yj = ring[j][0];
    const xj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createLocalPinIcon(color: string): L.DivIcon {
  return L.divIcon({
    className: 'custom-risk-pin',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `
      <div style="
        width: 28px;
        height: 28px;
        border-radius: 50%;
        background: ${color}2a;
        border: 2px solid ${color};
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 2px 8px rgba(15,23,42,0.32);
        pointer-events: none;
      ">
        <div style="
          width: 10px;
          height: 10px;
          border-radius: 50%;
          background: ${color};
          border: 2px solid #ffffff;
          pointer-events: none;
        "></div>
      </div>
    `,
  });
}

export function MapViewport({
  zoneResults,
  selectedZoneId,
  localInspection,
  pendingLocalPoint,
  clickMode,
  layers,
  rainViewerMeta,
  rainViewerEnabled,
  rainViewerOpacity,
  horizonHours,
  hazardMode,
  zoomTargetLayer,
  focusZoneRequest,
  focusLocalRequest,
  resetViewTrigger,
  overpassLoading,
  onHorizonChange,
  onHazardModeChange,
  onClickModeChange,
  onAutoZoomModeHint,
  onSelectZone,
  onInspectLocalPoint,
  onBoundsChange,
  onFetchOverpass,
}: MapViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseTileRef = useRef<L.TileLayer | null>(null);
  const rainViewerTileRef = useRef<L.TileLayer | null>(null);
  const zonesLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const labelsLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const dataLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const localOverlayGroupRef = useRef<L.LayerGroup | null>(null);
  const zonePolysByIdRef = useRef<Map<string, L.Polygon>>(new Map());
  const leafletLayersByIdRef = useRef<Map<string, L.GeoJSON>>(new Map());

  const boxOverlayRef = useRef<HTMLDivElement>(null);
  const boxPreviewRef = useRef<HTMLDivElement>(null);
  const boxSizeBadgeRef = useRef<HTMLDivElement>(null);
  const hoverTooltipRef = useRef<HTMLDivElement>(null);
  const hoverPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastHoverIdRef = useRef<string>('');
  const zoneResultsRef = useRef<RegionalZoneRiskResult[]>(zoneResults);
  const clickModeRef = useRef<MapClickMode>(clickMode);
  const onSelectZoneRef = useRef(onSelectZone);
  const onInspectLocalPointRef = useRef(onInspectLocalPoint);
  const onAutoZoomModeHintRef = useRef(onAutoZoomModeHint);
  const onBoundsChangeRef = useRef(onBoundsChange);
  const boxZoomModeRef = useRef(false);
  const resizeRafRef = useRef<number | null>(null);
  const lastSizeRef = useRef<string>('');

  const [basemap, setBasemap] = useState<BasemapType>('osm');
  const [cursorCoord, setCursorCoord] = useState<LatLngPoint | null>(null);
  const [hoveredZone, setHoveredZone] = useState<RegionalZoneRiskResult | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(MUNICIPAL_DEFAULT_ZOOM);
  const [boxZoomMode, setBoxZoomMode] = useState<boolean>(false);

  useEffect(() => {
    zoneResultsRef.current = zoneResults;
  }, [zoneResults]);

  useEffect(() => {
    clickModeRef.current = clickMode;
  }, [clickMode]);

  useEffect(() => {
    onSelectZoneRef.current = onSelectZone;
  }, [onSelectZone]);

  useEffect(() => {
    onInspectLocalPointRef.current = onInspectLocalPoint;
  }, [onInspectLocalPoint]);

  useEffect(() => {
    onAutoZoomModeHintRef.current = onAutoZoomModeHint;
  }, [onAutoZoomModeHint]);

  useEffect(() => {
    onBoundsChangeRef.current = onBoundsChange;
  }, [onBoundsChange]);

  useEffect(() => {
    boxZoomModeRef.current = boxZoomMode;
    if (boxZoomMode) {
      lastHoverIdRef.current = '';
      setHoveredZone(null);
    }
    const map = mapRef.current;
    if (!map) return;
    if (boxZoomMode) {
      map.dragging.disable();
      map.doubleClickZoom.disable();
    } else {
      map.dragging.enable();
      map.doubleClickZoom.enable();
    }
  }, [boxZoomMode]);

  useEffect(() => {
    const el = hoverTooltipRef.current;
    const pos = hoverPosRef.current;
    if (!el || !pos || !hoveredZone) return;
    el.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0)`;
  }, [hoveredZone]);

  // Initialize Leaflet map once with strictly layered non-blocking panes
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: MUNICIPAL_CENTER,
      zoom: MUNICIPAL_DEFAULT_ZOOM,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
      zoomSnap: 0.5,
      zoomDelta: 0.5,
      wheelPxPerZoomLevel: 80,
      scrollWheelZoom: true,
      doubleClickZoom: true,
      touchZoom: true,
      boxZoom: true,
      zoomControl: false,
    });

    const osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxNativeZoom: 19,
      maxZoom: MAX_ZOOM,
    }).addTo(map);

    L.control.scale({ imperial: false, metric: true, position: 'bottomright' }).addTo(map);

    const radarPane = map.createPane('radarPane');
    radarPane.style.zIndex = '240';
    radarPane.style.pointerEvents = 'none';

    const regionsPane = map.createPane('regionsPane');
    regionsPane.style.zIndex = '310';

    const vectorsPane = map.createPane('vectorsPane');
    vectorsPane.style.zIndex = '350';
    vectorsPane.style.pointerEvents = 'none';

    const labelsPane = map.createPane('labelsPane');
    labelsPane.style.zIndex = '420';
    labelsPane.style.pointerEvents = 'none';

    baseTileRef.current = osmLayer;
    zonesLayerGroupRef.current = L.layerGroup().addTo(map);
    dataLayerGroupRef.current = L.layerGroup().addTo(map);
    labelsLayerGroupRef.current = L.layerGroup().addTo(map);
    localOverlayGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const reportBounds = () => {
      const b = map.getBounds();
      onBoundsChangeRef.current({
        south: b.getSouth(),
        west: b.getWest(),
        north: b.getNorth(),
        east: b.getEast(),
      });
    };
    reportBounds();

    map.on('moveend', reportBounds);
    map.on('zoomend', () => {
      const z = map.getZoom();
      setZoomLevel(z);
      onAutoZoomModeHintRef.current(z);
      reportBounds();
    });

    // Reliable fallback click hit-test routing to local 30 m inspection or regional selection
    map.on('click', (e: L.LeafletMouseEvent) => {
      if (boxZoomModeRef.current) return;
      const { lat, lng } = e.latlng;
      const hit = zoneResultsRef.current.find((r) =>
        pointInRingLatLng(lat, lng, r.zone.polygon)
      );
      if (!hit) return;
      if (clickModeRef.current === 'local') {
        onInspectLocalPointRef.current({ lat, lng });
      } else {
        onSelectZoneRef.current(hit.zone.id);
      }
    });

    const clearHover = () => {
      lastHoverIdRef.current = '';
      hoverPosRef.current = null;
      setHoveredZone(null);
    };

    map.on('movestart', clearHover);
    map.on('zoomstart', clearHover);

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      setCursorCoord({ lat: e.latlng.lat, lng: e.latlng.lng });
      if (boxZoomModeRef.current) {
        clearHover();
        return;
      }

      const hit = zoneResultsRef.current.find((r) =>
        pointInRingLatLng(e.latlng.lat, e.latlng.lng, r.zone.polygon)
      );

      if (!hit) {
        if (lastHoverIdRef.current !== '') clearHover();
        return;
      }

      const size = map.getSize();
      const tipW = 248;
      const tipH = 122;
      let tx = e.containerPoint.x + 14;
      let ty = e.containerPoint.y - tipH - 8;
      if (tx + tipW > size.x - 8) tx = Math.max(8, e.containerPoint.x - tipW - 14);
      if (ty < 8) ty = Math.min(size.y - 40, e.containerPoint.y + 16);
      hoverPosRef.current = { x: Math.round(tx), y: Math.round(ty) };

      const el = hoverTooltipRef.current;
      if (el) {
        el.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
      }

      const key = `${hit.zone.id}|${hit.activeScore}|${hit.level}|${hit.horizon?.rainMm ?? ''}`;
      if (key !== lastHoverIdRef.current) {
        lastHoverIdRef.current = key;
        setHoveredZone(hit);
      }
    });

    map.on('mouseout', () => {
      setCursorCoord(null);
      clearHover();
    });

    const handleResize = () => {
      if (resizeRafRef.current !== null) {
        window.cancelAnimationFrame(resizeRafRef.current);
      }
      resizeRafRef.current = window.requestAnimationFrame(() => {
        resizeRafRef.current = null;
        const el = containerRef.current;
        if (!el || !mapRef.current) return;
        const rect = el.getBoundingClientRect();
        const w = Math.round(rect.width);
        const h = Math.round(rect.height);
        const key = `${w}x${h}`;
        if (key === lastSizeRef.current || w <= 0 || h <= 0) return;
        lastSizeRef.current = key;
        map.invalidateSize({ animate: false });
      });
    };

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    if (observer && containerRef.current) {
      observer.observe(containerRef.current);
    }

    const initTimer = window.setTimeout(handleResize, 120);

    return () => {
      window.clearTimeout(initTimer);
      if (resizeRafRef.current !== null) {
        window.cancelAnimationFrame(resizeRafRef.current);
      }
      observer?.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Native box-zoom drag overlay
  useEffect(() => {
    if (!boxZoomMode) return;
    const overlay = boxOverlayRef.current;
    if (!overlay) return;

    let active = false;
    let activeMode: 'pointer' | 'mouse' | 'touch' | null = null;
    let activePointerId: number | null = null;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;

    const getLocalXY = (clientX: number, clientY: number) => {
      const rect = overlay.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(rect.width, clientX - rect.left)),
        y: Math.max(0, Math.min(rect.height, clientY - rect.top)),
      };
    };

    const renderPreview = (x: number, y: number, visible: boolean) => {
      const preview = boxPreviewRef.current;
      if (!preview) return;
      if (!visible) {
        preview.style.display = 'none';
        return;
      }
      const left = Math.min(startX, x);
      const top = Math.min(startY, y);
      const width = Math.abs(x - startX);
      const height = Math.abs(y - startY);
      preview.style.display = 'block';
      preview.style.left = `${left}px`;
      preview.style.top = `${top}px`;
      preview.style.width = `${width}px`;
      preview.style.height = `${height}px`;
      const badge = boxSizeBadgeRef.current;
      if (badge) {
        badge.style.display = Math.hypot(width, height) >= 24 ? 'block' : 'none';
        badge.textContent = 'Suelta para acercar';
      }
    };

    const beginDrag = (
      mode: 'pointer' | 'mouse' | 'touch',
      clientX: number,
      clientY: number,
      pointerId: number | null
    ) => {
      const { x, y } = getLocalXY(clientX, clientY);
      active = true;
      activeMode = mode;
      activePointerId = pointerId;
      startX = x;
      startY = y;
      lastX = x;
      lastY = y;
      renderPreview(x, y, true);
    };

    const updateDrag = (clientX: number, clientY: number) => {
      if (!active) return;
      const { x, y } = getLocalXY(clientX, clientY);
      lastX = x;
      lastY = y;
      renderPreview(x, y, true);
    };

    const finishDrag = (applyZoom: boolean) => {
      if (!active) return;
      active = false;
      activeMode = null;
      activePointerId = null;
      renderPreview(0, 0, false);

      const map = mapRef.current;
      if (applyZoom && map && Math.hypot(lastX - startX, lastY - startY) >= 12) {
        const nw = map.containerPointToLatLng([Math.min(startX, lastX), Math.min(startY, lastY)]);
        const se = map.containerPointToLatLng([Math.max(startX, lastX), Math.max(startY, lastY)]);
        const bounds = L.latLngBounds(nw, se);
        if (bounds.isValid()) {
          map.fitBounds(bounds, { padding: [24, 24], maxZoom: 16, animate: true });
        }
        setBoxZoomMode(false);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (active || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.stopPropagation();
      beginDrag('pointer', e.clientX, e.clientY, e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!active || activeMode !== 'pointer') return;
      if (activePointerId !== null && e.pointerId !== activePointerId) return;
      e.preventDefault();
      updateDrag(e.clientX, e.clientY);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!active || activeMode !== 'pointer') return;
      if (activePointerId !== null && e.pointerId !== activePointerId) return;
      e.preventDefault();
      updateDrag(e.clientX, e.clientY);
      finishDrag(true);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 || active) return;
      e.preventDefault();
      e.stopPropagation();
      beginDrag('mouse', e.clientX, e.clientY, null);
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!active || (activeMode !== 'mouse' && activeMode !== 'pointer')) return;
      updateDrag(e.clientX, e.clientY);
    };
    const onMouseUp = (e: MouseEvent) => {
      if (!active || (activeMode !== 'mouse' && activeMode !== 'pointer')) return;
      updateDrag(e.clientX, e.clientY);
      finishDrag(true);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        finishDrag(false);
        setBoxZoomMode(false);
      }
    };

    overlay.addEventListener('pointerdown', onPointerDown);
    overlay.addEventListener('mousedown', onMouseDown);
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp, { passive: false });
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      renderPreview(0, 0, false);
      overlay.removeEventListener('pointerdown', onPointerDown);
      overlay.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [boxZoomMode]);

  // Switch basemap tiles (OSM / OpenTopoMap)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (baseTileRef.current) map.removeLayer(baseTileRef.current);

    const isTopo = basemap === 'topo';
    const tileUrl = isTopo
      ? 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png'
      : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    const attribution = isTopo
      ? '&copy; OpenStreetMap · &copy; OpenTopoMap'
      : '&copy; OpenStreetMap contributors';

    baseTileRef.current = L.tileLayer(tileUrl, {
      attribution,
      maxNativeZoom: isTopo ? 17 : 19,
      maxZoom: MAX_ZOOM,
    }).addTo(map);
    baseTileRef.current.bringToBack();
  }, [basemap]);

  // Live RainViewer radar overlay (non-blocking pane)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (rainViewerTileRef.current) {
      map.removeLayer(rainViewerTileRef.current);
      rainViewerTileRef.current = null;
    }
    if (!rainViewerEnabled || !rainViewerMeta || rainViewerMeta.frames.length === 0) return;
    const frame = rainViewerMeta.frames[rainViewerMeta.selectedIndex];
    if (!frame) return;

    const tileUrl = buildRainViewerTileTemplate(rainViewerMeta.host, frame);
    rainViewerTileRef.current = L.tileLayer(tileUrl, {
      tileSize: 512,
      zoomOffset: -1,
      maxNativeZoom: 7,
      maxZoom: MAX_ZOOM,
      opacity: rainViewerOpacity,
      pane: 'radarPane',
      crossOrigin: true,
      attribution: 'Radar &copy; RainViewer',
    }).addTo(map);
  }, [rainViewerEnabled, rainViewerMeta, rainViewerOpacity]);

  // Render colored regional Voronoi polygons + non-blocking score labels
  useEffect(() => {
    const group = zonesLayerGroupRef.current;
    const labelGroup = labelsLayerGroupRef.current;
    if (!group || !labelGroup) return;

    group.clearLayers();
    labelGroup.clearLayers();
    zonePolysByIdRef.current.clear();

    const showAllUrbanLabels = zoomLevel >= 10.5;

    for (const res of zoneResults) {
      const meta = REGIONAL_RISK_META[res.level];
      const isSelected = res.zone.id === selectedZoneId;

      const poly = L.polygon(res.zone.polygon, {
        pane: 'regionsPane',
        color: isSelected ? '#0f172a' : meta.strokeHex,
        weight: isSelected ? 3 : 1.5,
        opacity: isSelected ? 1 : 0.85,
        fillColor: meta.fillHex,
        fillOpacity: isSelected ? 0.56 : 0.40,
        interactive: true,
      });

      poly.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        if (boxZoomModeRef.current) return;
        if (clickModeRef.current === 'local') {
          onInspectLocalPointRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
        } else {
          onSelectZoneRef.current(res.zone.id);
        }
      });

      poly.addTo(group);
      zonePolysByIdRef.current.set(res.zone.id, poly);
      if (isSelected) poly.bringToFront();

      // When zoomed all the way out, keep Ensenada Centro and El Sauzal visible;
      // only hide Chapultepec unless zoomed in or selected to avoid crowding the bay.
      const skipLabel =
        !showAllUrbanLabels &&
        URBAN_CLUSTER_IDS.has(res.zone.id) &&
        res.zone.id !== 'ensenada-centro' &&
        res.zone.id !== 'el-sauzal' &&
        !isSelected;
      if (skipLabel) continue;

      const useSauzalCallout = !showAllUrbanLabels && res.zone.id === 'el-sauzal';
      const scoreText = res.forecast ? String(res.activeScore) : '—';
      const pillHtml = `<div style="
        display:inline-flex;
        align-items:center;
        gap:4px;
        padding:2px 6px;
        border-radius:4px;
        background:${isSelected ? '#0f172a' : 'rgba(255,255,255,0.92)'};
        color:${isSelected ? '#ffffff' : '#0f172a'};
        border:1px solid ${isSelected ? '#0f172a' : meta.strokeHex};
        box-shadow:0 1px 4px rgba(15,23,42,0.18);
        font-family:'Public Sans',sans-serif;
        font-size:10.5px;
        font-weight:600;
        line-height:1.2;
        white-space:nowrap;
        pointer-events:none;
        ${useSauzalCallout ? '' : 'transform:translate(-50%,-50%);'}
      ">
        <span>${escapeHtml(res.zone.shortName)}</span>
        <span style="
          font-family:'IBM Plex Mono',monospace;
          font-size:10px;
          font-weight:700;
          padding:0 4px;
          border-radius:3px;
          background:${meta.fillHex};
          color:${res.level === 'MEDIO' ? '#1e293b' : '#ffffff'};
        ">${scoreText}</span>
      </div>`;

      const labelHtml = useSauzalCallout
        ? `<div style="
            position:relative;
            width:0;
            height:0;
            pointer-events:none;
          ">
            <span style="
              position:absolute;
              left:-3px;
              top:-3px;
              width:6px;
              height:6px;
              border-radius:9999px;
              background:${isSelected ? '#0f172a' : meta.strokeHex};
              border:1.5px solid #ffffff;
              box-shadow:0 1px 2px rgba(15,23,42,0.3);
            "></span>
            <span style="
              position:absolute;
              right:3px;
              top:0;
              width:52px;
              height:1.5px;
              background:${isSelected ? '#0f172a' : meta.strokeHex};
              transform:translateY(-50%);
              opacity:0.85;
            "></span>
            <div style="
              position:absolute;
              right:55px;
              top:0;
              transform:translateY(-50%);
              pointer-events:none;
            ">${pillHtml}</div>
          </div>`
        : pillHtml;

      L.marker([res.zone.center.lat, res.zone.center.lng], {
        pane: 'labelsPane',
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: '',
          html: labelHtml,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        }),
      }).addTo(labelGroup);
    }
  }, [zoneResults, selectedZoneId, zoomLevel]);

  // Render real GeoJSON vector overlays (arroyosEnsenada.json + Overpass OSM) — strictly non-interactive!
  useEffect(() => {
    const group = dataLayerGroupRef.current;
    if (!group) return;
    group.clearLayers();
    leafletLayersByIdRef.current.clear();

    for (const layer of layers) {
      if (!layer.visible) continue;
      const geoLayer = L.geoJSON(layer.data, {
        pane: 'vectorsPane',
        interactive: false,
        style: (feature) => {
          const isLine =
            feature?.geometry?.type === 'LineString' ||
            feature?.geometry?.type === 'MultiLineString';

          if (layer.category === 'waterway') {
            return {
              color: layer.color,
              weight: isLine ? 2.6 : 1.5,
              opacity: 0.9,
              fillColor: layer.fillColor ?? '#38bdf8',
              fillOpacity: isLine ? 0 : 0.36,
              interactive: false,
            };
          }
          if (layer.category === 'floodzone') {
            return {
              color: layer.color,
              weight: 1.5,
              dashArray: '4 3',
              opacity: 0.85,
              fillColor: layer.fillColor ?? '#38bdf8',
              fillOpacity: 0.16,
              interactive: false,
            };
          }
          return {
            color: layer.color,
            weight: isLine ? 2.5 : 1.5,
            opacity: 0.85,
            dashArray: isLine ? '4 3' : undefined,
            fillColor: layer.fillColor ?? '#fb923c',
            fillOpacity: isLine ? 0 : 0.16,
            interactive: false,
          };
        },
        pointToLayer: (_feature, latlng) =>
          L.circleMarker(latlng, {
            pane: 'vectorsPane',
            radius: 4,
            color: layer.color,
            fillColor: layer.fillColor ?? layer.color,
            fillOpacity: 0.85,
            weight: 1.2,
            interactive: false,
          }),
      });
      geoLayer.addTo(group);
      leafletLayersByIdRef.current.set(layer.id, geoLayer);
    }
  }, [layers]);

  // Zoom to a specific layer when requested from sidebar
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !zoomTargetLayer) return;
    const gl = leafletLayersByIdRef.current.get(zoomTargetLayer.id);
    if (gl) {
      const b = gl.getBounds();
      if (b.isValid()) {
        map.fitBounds(b, { padding: [44, 44], maxZoom: 15, animate: true });
      }
    }
  }, [zoomTargetLayer]);

  // Smooth pan/fit when user picks a zone from the priority list
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusZoneRequest) return;
    const poly = zonePolysByIdRef.current.get(focusZoneRequest.zoneId);
    if (poly) {
      const b = poly.getBounds();
      if (b.isValid()) {
        map.fitBounds(b, { padding: [56, 56], maxZoom: 12, animate: true });
      }
    }
  }, [focusZoneRequest]);

  // Smooth zoom to a locally inspected 30 m point
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusLocalRequest) return;
    map.setView([focusLocalRequest.lat, focusLocalRequest.lng], Math.max(map.getZoom(), 14), {
      animate: true,
    });
  }, [focusLocalRequest]);

  // Smoothly return map to initial municipal overview when Restablecer is pressed
  useEffect(() => {
    if (resetViewTrigger === 0) return;
    const map = mapRef.current;
    if (!map) return;
    setBoxZoomMode(false);
    map.setView(MUNICIPAL_CENTER, MUNICIPAL_DEFAULT_ZOOM, { animate: true });
  }, [resetViewTrigger]);

  // Render local 30 m Horn 3x3 sampling grid, nearest waterway connector, and draggable pin
  useEffect(() => {
    const group = localOverlayGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (pendingLocalPoint && !localInspection) {
      L.circleMarker([pendingLocalPoint.lat, pendingLocalPoint.lng], {
        pane: 'labelsPane',
        radius: 6,
        color: '#0369a1',
        fillColor: '#ffffff',
        fillOpacity: 1,
        weight: 2,
        interactive: false,
      }).addTo(group);
      return;
    }

    if (!localInspection) return;

    const meta = REGIONAL_RISK_META[localInspection.level];
    const { grid, center } = localInspection.terrain;

    L.polygon(
      [
        [grid.nw.lat, grid.nw.lng],
        [grid.ne.lat, grid.ne.lng],
        [grid.se.lat, grid.se.lng],
        [grid.sw.lat, grid.sw.lng],
      ],
      {
        pane: 'vectorsPane',
        color: localInspection.terrain.isConcaveDepression ? '#0284c7' : '#0f172a',
        weight: 1.5,
        dashArray: '3 3',
        fillColor: localInspection.terrain.isConcaveDepression ? '#38bdf8' : '#ffffff',
        fillOpacity: localInspection.terrain.isConcaveDepression ? 0.16 : 0.08,
        interactive: false,
      }
    ).addTo(group);

    [grid.nw, grid.n, grid.ne, grid.w, grid.e, grid.sw, grid.s, grid.se].forEach((p) => {
      L.circleMarker([p.lat, p.lng], {
        pane: 'vectorsPane',
        radius: 3,
        color: '#0f172a',
        fillColor: '#ffffff',
        fillOpacity: 1,
        weight: 1.5,
        interactive: false,
      }).addTo(group);
    });

    if (
      localInspection.waterway &&
      !localInspection.waterway.insideChannel &&
      localInspection.waterway.distanceM <= MAX_LOCAL_BASIN_DISTANCE_M
    ) {
      const np = localInspection.waterway.nearestPoint;
      const distText =
        localInspection.waterway.distanceM >= 1000
          ? `${(localInspection.waterway.distanceM / 1000).toFixed(2)} km`
          : `${Math.round(localInspection.waterway.distanceM)} m`;
      L.polyline(
        [
          [center.lat, center.lng],
          [np.lat, np.lng],
        ],
        {
          pane: 'vectorsPane',
          color: '#0369a1',
          weight: 2,
          dashArray: '6 5',
          interactive: false,
        }
      )
        .bindTooltip(distText, {
          permanent: true,
          direction: 'center',
          className: 'distance-badge-tooltip',
        })
        .addTo(group);
    }

    const pin = L.marker([center.lat, center.lng], {
      icon: createLocalPinIcon(meta.strokeHex),
      draggable: true,
      autoPan: true,
      zIndexOffset: 600,
    }).bindTooltip('Punto local 30 m · Arrastra para mover', {
      direction: 'bottom',
      offset: [0, 14],
    });

    pin.on('dragstart', () => pin.closeTooltip());
    pin.on('dragend', () => {
      const next = pin.getLatLng();
      if (Number.isFinite(next.lat) && Number.isFinite(next.lng)) {
        onInspectLocalPointRef.current({ lat: next.lat, lng: next.lng });
      }
    });
    pin.addTo(group);
  }, [localInspection, pendingLocalPoint]);

  const handleRecenterMunicipio = () => {
    setBoxZoomMode(false);
    mapRef.current?.setView(MUNICIPAL_CENTER, MUNICIPAL_DEFAULT_ZOOM, { animate: true });
  };

  const handleFocusUrban = () => {
    setBoxZoomMode(false);
    mapRef.current?.setView(URBAN_FOCUS_CENTER, URBAN_FOCUS_ZOOM, { animate: true });
  };

  return (
    <div
      className={`gis-map-container isolate relative flex-1 min-h-[380px] h-full w-full bg-slate-200 ${
        boxZoomMode ? 'select-none' : ''
      }`}
    >
      <div ref={containerRef} className="absolute inset-0 z-0" />

      {/* Non-blocking hover card for regional zones */}
      {hoveredZone && !boxZoomMode && (
        <div
          ref={hoverTooltipRef}
          aria-hidden="true"
          className="absolute top-0 left-0 z-[1050] pointer-events-none w-[244px] rounded-md bg-white/95 backdrop-blur-xs border border-slate-300 shadow-md px-2.5 py-2 text-left will-change-transform"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-bold text-xs text-slate-900 leading-snug truncate">
                {hoveredZone.zone.name}
              </div>
              <div className="text-[10px] text-slate-500 truncate">
                {hoveredZone.zone.delegation}
              </div>
            </div>
            <span
              className="shrink-0 font-mono tabular-nums text-[11px] font-bold px-1.5 py-0.5 rounded border"
              style={{
                backgroundColor: `${REGIONAL_RISK_META[hoveredZone.level].fillHex}22`,
                borderColor: REGIONAL_RISK_META[hoveredZone.level].strokeHex,
                color: REGIONAL_RISK_META[hoveredZone.level].strokeHex,
              }}
            >
              {hoveredZone.activeScore}
            </span>
          </div>
          <div className="mt-1.5 pt-1.5 border-t border-slate-100 grid grid-cols-2 gap-x-2 gap-y-1 text-[10.5px] font-mono tabular-nums text-slate-700">
            <div>
              <span className="font-sans text-slate-400">Lluvia +{horizonHours}h: </span>
              <strong>{hoveredZone.horizon ? hoveredZone.horizon.rainMm.toFixed(1) : '—'} mm</strong>
            </div>
            <div>
              <span className="font-sans text-slate-400">Pend.: </span>
              <strong>
                {hoveredZone.terrain ? `${hoveredZone.terrain.slopeDeg.toFixed(1)}°` : '—'}
              </strong>
            </div>
            <div className="col-span-2 truncate">
              <span className="font-sans text-slate-400">Pico: </span>
              <span className="font-sans font-medium text-slate-800">
                {hoveredZone.horizon?.peakWindowLabel ?? '—'}
              </span>
            </div>
            <div className="col-span-2 text-[10px] font-sans text-sky-800 font-medium truncate">
              {clickMode === 'local'
                ? 'Clic aquí para inspección física 30 m →'
                : 'Clic para abrir ficha regional →'}
            </div>
          </div>
        </div>
      )}

      {/* Box-zoom overlay */}
      {boxZoomMode && (
        <div
          ref={boxOverlayRef}
          role="application"
          aria-label="Arrastra un recuadro para acercar una zona del mapa"
          className="absolute inset-0 z-[1100] cursor-crosshair touch-none select-none bg-sky-950/10"
        >
          <div
            ref={boxPreviewRef}
            style={{ display: 'none' }}
            className="absolute border-2 border-dashed border-sky-700 bg-sky-400/25 pointer-events-none"
          >
            <div
              ref={boxSizeBadgeRef}
              style={{ display: 'none' }}
              className="absolute -top-6 left-0 px-1.5 py-0.5 rounded bg-slate-900 text-white text-[10px] font-medium whitespace-nowrap shadow-xs pointer-events-none"
            />
          </div>
        </div>
      )}

      {/* Zoom control stack (top-left) */}
      <div className="absolute top-3 left-3 z-[1200] flex flex-col items-start gap-2">
        <div className="flex flex-col bg-white/95 backdrop-blur-xs border border-slate-300 rounded-md shadow-xs overflow-hidden divide-y divide-slate-200">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn(1)}
            disabled={zoomLevel >= MAX_ZOOM}
            title="Acercar mapa (+)"
            aria-label="Acercar mapa"
            className="w-8 h-8 flex items-center justify-center text-slate-800 hover:bg-slate-100 disabled:text-slate-300 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
          </button>
          <div className="w-8 py-1 text-center font-mono tabular-nums text-[10px] font-semibold text-slate-600 bg-slate-50 select-none">
            Z{Number.isInteger(zoomLevel) ? zoomLevel : zoomLevel.toFixed(1)}
          </div>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut(1)}
            disabled={zoomLevel <= MIN_ZOOM}
            title="Alejar mapa (−)"
            aria-label="Alejar mapa"
            className="w-8 h-8 flex items-center justify-center text-slate-800 hover:bg-slate-100 disabled:text-slate-300 transition-colors cursor-pointer"
          >
            <Minus className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setBoxZoomMode((v) => !v)}
          aria-pressed={boxZoomMode}
          title="Dibujar recuadro para acercar una zona"
          aria-label={boxZoomMode ? 'Cancelar zoom por recuadro' : 'Activar zoom por recuadro'}
          className={`h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md border shadow-xs text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
            boxZoomMode
              ? 'bg-sky-700 border-sky-800 text-white hover:bg-sky-800'
              : 'bg-white/95 backdrop-blur-xs border-slate-300 text-slate-800 hover:bg-slate-100'
          }`}
        >
          <ScanSearch className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">{boxZoomMode ? 'Cancelar' : 'Recuadro'}</span>
        </button>
      </div>

      {/* Compact Floating Horizon & Hazard Bar (top-center) */}
      {!boxZoomMode && (
        <div className="hidden md:flex absolute top-3 left-1/2 -translate-x-1/2 z-[1200] items-center gap-2 p-1 bg-white/95 backdrop-blur-xs border border-slate-300 rounded-md shadow-xs">
          <div className="flex items-center gap-0.5 pr-2 border-r border-slate-200">
            {HORIZON_OPTIONS.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => onHorizonChange(h)}
                className={`px-2 py-1 text-[11px] font-mono font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  horizonHours === h
                    ? 'bg-sky-700 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {h}h
              </button>
            ))}
          </div>
          <div className="flex items-center gap-0.5">
            {HAZARD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onHazardModeChange(opt.id)}
                className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  hazardMode === opt.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Box-zoom instruction bar */}
      {boxZoomMode && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[1200] flex items-center gap-2 px-3 py-1.5 bg-slate-900 text-white text-xs rounded-md shadow-md whitespace-nowrap">
          <ScanSearch className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
          <span>Haz clic y arrastra para acercar el área</span>
          <button
            type="button"
            onClick={() => setBoxZoomMode(false)}
            aria-label="Cancelar"
            className="ml-1 p-0.5 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Basemap segmented control (top-right) */}
      <div className="absolute top-3 right-3 z-[1200] flex items-center gap-1 p-1 bg-white/95 backdrop-blur-xs border border-slate-300 rounded-md shadow-xs">
        <button
          type="button"
          onClick={() => setBasemap('osm')}
          className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
            basemap === 'osm'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          OSM
        </button>
        <button
          type="button"
          onClick={() => setBasemap('topo')}
          className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
            basemap === 'topo'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          Topográfico
        </button>
      </div>

      {/* Bottom HUD: Regional / Urban view shortcuts + Overpass + live coordinates */}
      <div className="absolute bottom-3 left-3 z-[1200] flex items-center gap-2">
        <button
          type="button"
          onClick={handleRecenterMunicipio}
          title="Vista completa del municipio de Ensenada"
          className="h-8 px-2.5 bg-white/95 backdrop-blur-xs border border-slate-300 rounded-md shadow-xs text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap"
        >
          <MapIcon className="w-3.5 h-3.5 text-sky-700" aria-hidden="true" />
          <span className="hidden sm:inline">Municipio</span>
        </button>

        <button
          type="button"
          onClick={handleFocusUrban}
          title="Acercar a zona urbana de Ensenada (75 elementos base)"
          className="h-8 px-2.5 bg-white/95 backdrop-blur-xs border border-slate-300 rounded-md shadow-xs text-slate-800 hover:bg-sky-50 hover:text-sky-900 inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap"
        >
          <Building2 className="w-3.5 h-3.5 text-sky-700" aria-hidden="true" />
          <span className="hidden sm:inline">Zona urbana</span>
        </button>

        <button
          type="button"
          onClick={() => onClickModeChange(clickMode === 'local' ? 'region' : 'local')}
          aria-pressed={clickMode === 'local'}
          title={
            clickMode === 'local'
              ? 'Modo activo: clic en el mapa evalúa relieve 30 m y cauces cercanos (lluvia heredada de la región)'
              : 'Activar inspección local 30 m en cualquier punto'
          }
          className={`h-8 px-2.5 rounded-md border shadow-xs inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
            clickMode === 'local'
              ? 'bg-sky-700 border-sky-800 text-white hover:bg-sky-800'
              : 'bg-white/95 backdrop-blur-xs border-slate-300 text-slate-800 hover:bg-sky-50 hover:text-sky-900'
          }`}
        >
          <Crosshair className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">
            {clickMode === 'local' ? 'Punto 30 m' : 'Región'}
          </span>
        </button>

        <button
          type="button"
          onClick={onFetchOverpass}
          disabled={overpassLoading}
          title="Sumar cauces reales de OpenStreetMap (Overpass) dentro de esta vista"
          className="h-8 px-2.5 bg-white/95 backdrop-blur-xs border border-slate-300 rounded-md shadow-xs text-sky-800 hover:bg-sky-50 inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-wait whitespace-nowrap"
        >
          {overpassLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <Waves className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">
            {overpassLoading ? 'Cargando…' : 'Cauces OSM'}
          </span>
        </button>

        {cursorCoord && (
          <div className="hidden xl:flex items-center h-8 px-2.5 bg-white/95 backdrop-blur-xs border border-slate-300 rounded-md shadow-xs font-mono tabular-nums text-[11px] text-slate-700">
            {cursorCoord.lat.toFixed(4)}° N, {Math.abs(cursorCoord.lng).toFixed(4)}° O
          </div>
        )}
      </div>
    </div>
  );
}
