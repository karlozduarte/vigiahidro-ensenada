import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Radar,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Waves,
  ZoomIn,
} from 'lucide-react';
import { REGIONAL_RISK_META } from '../utils/regionalRisk';
import type {
  ForecastHorizonHours,
  GisLayerRecord,
  HazardMode,
  RainViewerMeta,
  RegionalRiskLevel,
} from '../types/gis';

interface ControlSidebarProps {
  layers: GisLayerRecord[];
  horizonHours: ForecastHorizonHours;
  hazardMode: HazardMode;
  forecastLoading: boolean;
  forecastError: string | null;
  forecastFetchedAt: string | null;
  forecastCacheAgeMin: number | null;
  forecastFromCache: boolean;
  terrainLoading: boolean;
  terrainSavedAt: string | null;
  terrainZoneCount: number;
  totalZones: number;
  layerMessage: { type: 'success' | 'error'; text: string } | null;
  overpassLoading: boolean;
  rainViewerEnabled: boolean;
  rainViewerLoading: boolean;
  rainViewerError: string | null;
  rainViewerMeta: RainViewerMeta | null;
  rainViewerOpacity: number;
  onHorizonChange: (hours: ForecastHorizonHours) => void;
  onHazardModeChange: (mode: HazardMode) => void;
  onRefreshForecast: () => void;
  onRefreshTerrain: () => void;
  onLoadBaseLayers: () => void;
  onFetchOverpass: () => void;
  onToggleLayer: (id: string) => void;
  onZoomToLayer: (id: string) => void;
  onRemoveLayer: (id: string) => void;
  onToggleRainViewer: () => void;
  onRefreshRainViewer: () => void;
  onRainViewerOpacityChange: (value: number) => void;
}

const HORIZON_OPTIONS: ForecastHorizonHours[] = [12, 24, 48, 72];
const HAZARD_OPTIONS: { id: HazardMode; label: string }[] = [
  { id: 'COMPUESTO', label: 'Compuesto' },
  { id: 'INUNDACION', label: 'Inundación' },
  { id: 'DESLIZAMIENTO', label: 'Deslizamiento' },
];

const LEGEND_LEVELS: { level: RegionalRiskLevel; desc: string }[] = [
  { level: 'BAJO', desc: 'Condiciones estables o lluvia prevista mínima.' },
  { level: 'MEDIO', desc: 'Precaución por lluvia moderada, pendiente o suelo húmedo.' },
  { level: 'ALTO', desc: 'Alta exposición a encharcamiento, crecida o deslave.' },
  { level: 'CRITICO', desc: 'Atención prioritaria antes de la hora pico prevista.' },
];

export function ControlSidebar({
  layers,
  horizonHours,
  hazardMode,
  forecastLoading,
  forecastError,
  forecastFetchedAt,
  forecastCacheAgeMin,
  forecastFromCache,
  terrainLoading,
  terrainSavedAt,
  terrainZoneCount,
  totalZones,
  layerMessage,
  overpassLoading,
  rainViewerEnabled,
  rainViewerLoading,
  rainViewerError,
  rainViewerMeta,
  rainViewerOpacity,
  onHorizonChange,
  onHazardModeChange,
  onRefreshForecast,
  onRefreshTerrain,
  onLoadBaseLayers,
  onFetchOverpass,
  onToggleLayer,
  onZoomToLayer,
  onRemoveLayer,
  onToggleRainViewer,
  onRefreshRainViewer,
  onRainViewerOpacityChange,
}: ControlSidebarProps) {
  const horizonIdx = HORIZON_OPTIONS.indexOf(horizonHours);

  return (
    <aside className="bg-white border-r border-slate-200 flex flex-col h-full overflow-y-auto">
      {/* Section 1: Regional Forecast & Window */}
      <section className="p-4 border-b border-slate-200 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold tracking-wider text-slate-700 uppercase">
            01. Pronóstico Regional
          </h2>
          <span className="text-[11px] font-mono tabular-nums text-slate-500">
            {totalZones} zonas
          </span>
        </div>

        {/* Time horizon slider + buttons */}
        <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor="horizon-slider" className="text-xs font-medium text-slate-600">
              Ventana temporal
            </label>
            <div className="flex items-baseline gap-1 font-mono tabular-nums">
              <span className="text-xl font-semibold text-slate-900">+{horizonHours}</span>
              <span className="text-xs text-slate-500">h</span>
            </div>
          </div>

          <input
            id="horizon-slider"
            type="range"
            min={0}
            max={3}
            step={1}
            value={horizonIdx >= 0 ? horizonIdx : 1}
            onChange={(e) => onHorizonChange(HORIZON_OPTIONS[Number(e.target.value)] ?? 24)}
            className="rain-slider"
            style={{
              background: `linear-gradient(to right, #0369a1 0%, #0369a1 ${
                ((horizonIdx >= 0 ? horizonIdx : 1) / 3) * 100
              }%, #cbd5e1 ${((horizonIdx >= 0 ? horizonIdx : 1) / 3) * 100}%, #cbd5e1 100%)`,
            }}
          />

          <div className="grid grid-cols-4 gap-1">
            {HORIZON_OPTIONS.map((h) => {
              const active = horizonHours === h;
              return (
                <button
                  key={h}
                  type="button"
                  onClick={() => onHorizonChange(h)}
                  className={`py-1.5 px-1 text-[11px] font-mono font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {h} h
                </button>
              );
            })}
          </div>
        </div>

        {/* Hazard toggle */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-medium text-slate-600">Tipo de peligro</p>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 border border-slate-200 rounded-md">
            {HAZARD_OPTIONS.map((opt) => {
              const active = hazardMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onHazardModeChange(opt.id)}
                  className={`py-1.5 px-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Refresh Forecast button */}
        <button
          type="button"
          onClick={onRefreshForecast}
          disabled={forecastLoading}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-sky-700 hover:bg-sky-800 rounded-md transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
        >
          {forecastLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{forecastLoading ? 'Actualizando pronóstico…' : 'Actualizar pronóstico'}</span>
        </button>

        {forecastError && (
          <div className="flex items-start gap-2 text-xs px-2.5 py-2 rounded-md border bg-rose-50 border-rose-200 text-rose-800">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="leading-snug">{forecastError}</span>
          </div>
        )}

        {/* Cache status summary */}
        <div className="border border-slate-200 rounded-md p-2.5 bg-white space-y-1.5 text-[11px] text-slate-600">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 font-medium text-slate-700">
              <Clock className="w-3 h-3 text-slate-400" aria-hidden="true" />
              Pronóstico (batch)
            </span>
            <span className="font-mono tabular-nums text-[10px] text-slate-700">
              {forecastFetchedAt
                ? `${forecastFetchedAt}${forecastFromCache && forecastCacheAgeMin !== null ? ` · hace ${forecastCacheAgeMin}m` : ''}`
                : 'Pendiente'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
            <span className="font-medium text-slate-700">Terreno DEM (caché)</span>
            <div className="flex items-center gap-1.5">
              <span className="font-mono tabular-nums text-[10px] text-slate-600">
                {terrainLoading
                  ? 'Calculando…'
                  : `${terrainZoneCount}/${totalZones}${terrainSavedAt ? ` · ${terrainSavedAt}` : ''}`}
              </span>
              <button
                type="button"
                onClick={onRefreshTerrain}
                disabled={terrainLoading}
                title="Recalcular elevación y pendiente real en Open-Meteo Elevation"
                aria-label="Recalcular terreno"
                className="p-0.5 text-slate-400 hover:text-sky-700 rounded transition-colors cursor-pointer disabled:opacity-40"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          </div>
          <p className="text-[10px] text-slate-400 pt-0.5 leading-snug">
            Open-Meteo batch: <span className="font-mono">past_days=5</span>,{' '}
            <span className="font-mono">forecast_days=3</span> y humedad real del suelo (0–1, 1–3,
            3–9, 9–27 cm). Caché local de pronóstico: 30 min.
          </p>
        </div>
      </section>

      {/* Section 2: Map Layers & Waterways */}
      <section className="p-4 border-b border-slate-200 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold tracking-wider text-slate-700 uppercase">
            02. Capas y Cauces
          </h2>
          <span className="text-[11px] font-mono tabular-nums text-slate-500">
            {layers.filter((l) => l.visible).length}/{layers.length} activas
          </span>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={onFetchOverpass}
            disabled={overpassLoading}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-md transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
          >
            {overpassLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <Waves className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">
              {overpassLoading
                ? 'Descargando cauces OSM…'
                : 'Sumar Cauces de Esta Vista (OSM)'}
            </span>
          </button>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onLoadBaseLayers}
              title="Restablecer visibilidad de las capas base de Ensenada"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 hover:text-sky-800 hover:bg-sky-50 rounded transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            >
              <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Restablecer capas base</span>
            </button>
          </div>
        </div>

        {layerMessage && (
          <div
            className={`flex items-start gap-2 text-xs px-2.5 py-2 rounded-md border ${
              layerMessage.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {layerMessage.type === 'success' ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <span className="leading-snug">{layerMessage.text}</span>
          </div>
        )}

        <div className="pt-1 space-y-1.5">
          {layers.map((layer) => (
            <div
              key={layer.id}
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border border-slate-200 bg-slate-50/70"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{
                    backgroundColor: layer.fillColor ?? layer.color,
                    border: `1.5px solid ${layer.color}`,
                  }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p
                    className={`text-xs font-medium truncate ${
                      layer.visible ? 'text-slate-900' : 'text-slate-400 line-through'
                    }`}
                    title={layer.name}
                  >
                    {layer.name}
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {layer.featureCount} elem. · {layer.source === 'base' ? 'Base' : 'OSM'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onZoomToLayer(layer.id)}
                  title={`Acercar a ${layer.name}`}
                  aria-label={`Acercar a ${layer.name}`}
                  className="p-1.5 text-slate-500 hover:text-sky-700 hover:bg-sky-50 rounded transition-colors cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleLayer(layer.id)}
                  aria-label={layer.visible ? `Ocultar ${layer.name}` : `Mostrar ${layer.name}`}
                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded transition-colors cursor-pointer"
                >
                  {layer.visible ? (
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
                {layer.source === 'geojson' && (
                  <button
                    type="button"
                    onClick={() => onRemoveLayer(layer.id)}
                    aria-label={`Eliminar ${layer.name}`}
                    className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 3: Live RainViewer Radar */}
      <section className="p-4 border-b border-slate-200 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold tracking-wider text-slate-700 uppercase">
            03. Radar en Vivo
          </h2>
          <span className="text-[11px] font-mono tabular-nums text-slate-500">
            {rainViewerEnabled ? 'Activo' : 'Inactivo'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleRainViewer}
            disabled={rainViewerLoading}
            aria-pressed={rainViewerEnabled}
            className={`flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-md border transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
              rainViewerEnabled
                ? 'bg-sky-700 border-sky-800 text-white hover:bg-sky-800'
                : 'bg-sky-50 border-sky-200 text-sky-900 hover:bg-sky-100'
            }`}
          >
            {rainViewerLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <Radar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">
              {rainViewerLoading
                ? 'Cargando radar…'
                : rainViewerEnabled
                  ? 'Ocultar Radar RainViewer'
                  : 'Activar Radar RainViewer'}
            </span>
          </button>

          {rainViewerEnabled && (
            <button
              type="button"
              onClick={onRefreshRainViewer}
              disabled={rainViewerLoading}
              title="Actualizar cuadro de radar RainViewer"
              aria-label="Actualizar cuadro de radar RainViewer"
              className="p-2 text-slate-600 hover:text-sky-800 hover:bg-sky-50 border border-slate-200 rounded-md transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${rainViewerLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
          )}
        </div>

        {rainViewerError && (
          <div className="flex items-start gap-2 text-xs px-2.5 py-2 rounded-md border bg-rose-50 border-rose-200 text-rose-800">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="leading-snug">{rainViewerError}</span>
          </div>
        )}

        {rainViewerEnabled && rainViewerMeta && !rainViewerError && (
          <div className="border border-sky-200 bg-sky-50/40 rounded-md p-2.5 space-y-2 text-[11px]">
            <div className="flex items-center justify-between gap-2 text-slate-700">
              <span className="font-medium truncate">RainViewer · Radar compuesto</span>
              <span className="font-mono tabular-nums text-[10px] text-sky-900 font-semibold shrink-0">
                {rainViewerMeta.frames[rainViewerMeta.selectedIndex]?.label || ''} hrs
              </span>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] text-slate-600">
                <label htmlFor="radar-opacity-slider">Opacidad de radar</label>
                <span className="font-mono tabular-nums">{Math.round(rainViewerOpacity * 100)}%</span>
              </div>
              <input
                id="radar-opacity-slider"
                type="range"
                min={0.2}
                max={0.95}
                step={0.05}
                value={rainViewerOpacity}
                onChange={(e) => onRainViewerOpacityChange(Number(e.target.value))}
                className="w-full accent-sky-700 cursor-pointer"
              />
            </div>

            <div className="space-y-1 pt-0.5">
              <div className="h-2 w-full rounded-xs overflow-hidden grid grid-cols-5">
                <div className="bg-[#00a3e0]" />
                <div className="bg-[#005588]" />
                <div className="bg-[#ffee00]" />
                <div className="bg-[#ff4400]" />
                <div className="bg-[#ff77ff]" />
              </div>
              <div className="flex justify-between font-mono tabular-nums text-[9px] text-slate-500">
                <span>15 dBZ</span>
                <span>30</span>
                <span>35</span>
                <span>45</span>
                <span>55+</span>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Section 4: 4-level Regional Legend */}
      <section className="p-4 space-y-2.5">
        <h2 className="text-xs font-semibold tracking-wider text-slate-700 uppercase">
          04. Criterios de Alerta (0–100)
        </h2>
        <div className="space-y-2 text-xs text-slate-600">
          {LEGEND_LEVELS.map(({ level, desc }) => {
            const meta = REGIONAL_RISK_META[level];
            return (
              <div key={level} className="flex items-start gap-2">
                {level === 'CRITICO' || level === 'ALTO' ? (
                  <ShieldAlert
                    className="w-4 h-4 shrink-0 mt-0.5"
                    style={{ color: meta.strokeHex }}
                    aria-hidden="true"
                  />
                ) : level === 'MEDIO' ? (
                  <AlertTriangle
                    className="w-4 h-4 shrink-0 mt-0.5"
                    style={{ color: meta.strokeHex }}
                    aria-hidden="true"
                  />
                ) : (
                  <ShieldCheck
                    className="w-4 h-4 shrink-0 mt-0.5"
                    style={{ color: meta.strokeHex }}
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="inline-block w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{
                        backgroundColor: meta.fillHex,
                        border: `1px solid ${meta.strokeHex}`,
                      }}
                      aria-hidden="true"
                    />
                    <span className="font-semibold text-slate-900">
                      {meta.label} ({meta.rangeLabel})
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug mt-0.5">{desc}</p>
                </div>
              </div>
            );
          })}
        </div>
        <p className="text-[11px] text-slate-400 pt-2 border-t border-slate-100 leading-relaxed">
          Haz clic en cualquier región del mapa o de la lista para ver su ficha detallada,
          humedad del suelo por capa y ventana de hora pico prevista.
        </p>
      </section>
    </aside>
  );
}
