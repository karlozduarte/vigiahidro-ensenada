import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Clock,
  Crosshair,
  Droplets,
  Info,
  Loader2,
  Mountain,
  Radar,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  X,
  ZoomIn,
} from 'lucide-react';
import { MAX_LOCAL_BASIN_DISTANCE_M } from '../data/ensenadaLayers';
import { REGIONAL_RISK_META } from '../utils/regionalRisk';
import type {
  ForecastHorizonHours,
  HazardMode,
  HourlyForecastPoint,
  LocalPointRiskResult,
  RegionalRiskLevel,
  RegionalZoneRiskResult,
} from '../types/gis';

interface ExecutivePanelProps {
  zoneResults: RegionalZoneRiskResult[];
  selectedZoneId: string | null;
  localInspection: LocalPointRiskResult | null;
  localLoading: boolean;
  localError: string | null;
  horizonHours: ForecastHorizonHours;
  hazardMode: HazardMode;
  forecastLoading: boolean;
  terrainLoading: boolean;
  error: string | null;
  canResetPanel: boolean;
  onSelectZone: (zoneId: string) => void;
  onClearSelection: () => void;
  onClearLocalInspection: () => void;
  onResetPanel: () => void;
  onStartLocalInspectInZone: (zoneId: string) => void;
  onFocusZone: (zoneId: string) => void;
  onFocusLocalPoint: (lat: number, lng: number) => void;
}

const HAZARD_LABELS: Record<HazardMode, string> = {
  COMPUESTO: 'Riesgo compuesto',
  INUNDACION: 'Inundación',
  DESLIZAMIENTO: 'Deslizamiento',
};

function RiskIcon({ level, className }: { level: RegionalRiskLevel; className?: string }) {
  if (level === 'CRITICO' || level === 'ALTO') {
    return <ShieldAlert className={className} aria-hidden="true" />;
  }
  if (level === 'MEDIO') {
    return <AlertTriangle className={className} aria-hidden="true" />;
  }
  return <ShieldCheck className={className} aria-hidden="true" />;
}

/**
 * Compact inline SVG bar chart rendering real Open-Meteo hourly precipitation
 * across the forecast window, highlighting the active horizon and peak hour.
 */
function ForecastTimelineChart({
  series,
  horizonHours,
  levelColor,
}: {
  series: HourlyForecastPoint[];
  horizonHours: ForecastHorizonHours;
  levelColor: string;
}) {
  if (series.length === 0) return null;
  const maxBars = series.length;
  const maxRain = Math.max(2, ...series.map((p) => p.precipMm));
  const width = 280;
  const height = 88;
  const left = 26;
  const right = width - 6;
  const top = 10;
  const bottom = height - 20;
  const chartW = right - left;
  const chartH = bottom - top;
  const barW = Math.max(1.8, chartW / maxBars - 0.6);

  let peakIdxInWindow = -1;
  let peakVal = 0;
  const activeCount = Math.min(horizonHours, series.length);
  for (let i = 0; i < activeCount; i++) {
    if (series[i].precipMm > peakVal) {
      peakVal = series[i].precipMm;
      peakIdxInWindow = i;
    }
  }

  const horizonX = left + (activeCount / maxBars) * chartW;
  const midLabel = series[Math.floor(activeCount / 2)]?.shortLabel ?? '';
  const endLabel = series[series.length - 1]?.shortLabel ?? '';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px] text-slate-500">
        <span className="font-medium text-slate-700">Lluvia horaria prevista (mm/h)</span>
        <span className="font-mono tabular-nums text-[10px]">
          Máx. {maxRain.toFixed(1)} mm/h
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-22 bg-slate-50 border border-slate-200 rounded-md"
        role="img"
        aria-label="Serie horaria de precipitación pronosticada"
      >
        {/* Shaded active horizon region */}
        <rect
          x={left}
          y={top}
          width={Math.max(0, horizonX - left)}
          height={chartH}
          fill="#0284c7"
          fillOpacity="0.06"
        />
        <line x1={left} y1={top} x2={right} y2={top} stroke="#e2e8f0" strokeWidth="1" />
        <line
          x1={left}
          y1={top + chartH / 2}
          x2={right}
          y2={top + chartH / 2}
          stroke="#e2e8f0"
          strokeWidth="1"
        />
        <line x1={left} y1={bottom} x2={right} y2={bottom} stroke="#cbd5e1" strokeWidth="1" />

        {/* Horizon divider */}
        {activeCount < maxBars && (
          <line
            x1={horizonX}
            y1={top}
            x2={horizonX}
            y2={bottom}
            stroke="#0369a1"
            strokeWidth="1"
            strokeDasharray="2 2"
          />
        )}

        {/* Precipitation bars */}
        {series.map((pt, idx) => {
          const x = left + (idx / maxBars) * chartW;
          const h = pt.precipMm > 0 ? Math.max(2, (pt.precipMm / maxRain) * chartH) : 0;
          const inWindow = idx < activeCount;
          const isPeak = idx === peakIdxInWindow && pt.precipMm > 0;
          const fill = isPeak ? levelColor : inWindow ? '#0284c7' : '#cbd5e1';
          return (
            <rect
              key={pt.isoTime || idx}
              x={x}
              y={bottom - h}
              width={barW}
              height={h}
              fill={fill}
              rx="0.5"
            />
          );
        })}

        {/* Y labels */}
        <text
          x={left - 4}
          y={top + 4}
          textAnchor="end"
          fontSize="8.5"
          fill="#64748b"
          fontFamily="IBM Plex Mono, monospace"
        >
          {maxRain.toFixed(0)}
        </text>
        <text
          x={left - 4}
          y={bottom + 2}
          textAnchor="end"
          fontSize="8.5"
          fill="#64748b"
          fontFamily="IBM Plex Mono, monospace"
        >
          0
        </text>

        {/* X labels */}
        <text
          x={left}
          y={height - 5}
          textAnchor="start"
          fontSize="8.5"
          fill="#475569"
          fontFamily="IBM Plex Mono, monospace"
        >
          {series[0]?.shortLabel ?? '+1h'}
        </text>
        <text
          x={(left + horizonX) / 2}
          y={height - 5}
          textAnchor="middle"
          fontSize="8.5"
          fill="#0369a1"
          fontWeight="600"
          fontFamily="IBM Plex Mono, monospace"
        >
          {midLabel}
        </text>
        <text
          x={right}
          y={height - 5}
          textAnchor="end"
          fontSize="8.5"
          fill="#64748b"
          fontFamily="IBM Plex Mono, monospace"
        >
          {endLabel}
        </text>
      </svg>
    </div>
  );
}

function RegionalInfoModal({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<'guia' | 'modelo' | 'uso'>('guia');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[2000] bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="regional-info-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[85vh] bg-white border border-slate-200 rounded-lg shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Info className="w-4 h-4 text-sky-700 shrink-0" aria-hidden="true" />
            <h3 id="regional-info-title" className="text-sm font-bold text-slate-900 truncate">
              VigíaHidro Ensenada — Guía y metodología
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar información"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50 shrink-0">
          <button
            type="button"
            onClick={() => setTab('guia')}
            className={`py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              tab === 'guia'
                ? 'border-sky-700 text-sky-800 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Guía rápida
          </button>
          <button
            type="button"
            onClick={() => setTab('modelo')}
            className={`py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              tab === 'modelo'
                ? 'border-sky-700 text-sky-800 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Metodología
          </button>
          <button
            type="button"
            onClick={() => setTab('uso')}
            className={`py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              tab === 'uso'
                ? 'border-sky-700 text-sky-800 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Caché y escala
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 text-xs text-slate-700 leading-relaxed">
          {tab === 'guia' ? (
            <>
              <div className="rounded-md border border-sky-200 bg-sky-50/60 p-3 space-y-1">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-sky-900">
                  Para qué sirve
                </h4>
                <p className="text-[11.5px] text-slate-700 leading-relaxed">
                  <strong>VigíaHidro Ensenada</strong> muestra de un vistazo qué regiones y
                  delegaciones del municipio tienen mayor riesgo de <strong>inundación</strong> y{' '}
                  <strong>deslizamiento</strong> en las próximas <strong>12 a 72 horas</strong>, y
                  permite inspeccionar cualquier punto específico usando su relieve y cauces reales.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-900">
                  Qué datos usa (y su resolución real)
                </h4>
                <div className="grid sm:grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">Open-Meteo Forecast</span>
                      <span className="font-mono text-[10px] text-slate-500">~9–11 km</span>
                    </div>
                    <p className="text-slate-600 leading-snug">
                      Lluvia pronosticada (12–72 h), lluvia previa (5 d) y humedad del suelo real
                      (0–27 cm).
                    </p>
                  </div>
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">Open-Meteo Elevation</span>
                      <span className="font-mono text-[10px] text-sky-800">30 m / 120 m</span>
                    </div>
                    <p className="text-slate-600 leading-snug">
                      Matriz real 3×3 (Copernicus DEM) para altitud, pendiente, aspecto y
                      depresiones cóncavas.
                    </p>
                  </div>
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">OSM / arroyosEnsenada</span>
                      <span className="font-mono text-[10px] text-slate-500">metros</span>
                    </div>
                    <p className="text-slate-600 leading-snug">
                      75 arroyos, presas, lagunas y acantilados reales (más descarga opcional de
                      Overpass).
                    </p>
                  </div>
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">RainViewer (opcional)</span>
                      <span className="font-mono text-[10px] text-slate-500">~1.2 km</span>
                    </div>
                    <p className="text-slate-600 leading-snug">
                      Eco de radar observado/reciente. No sustituye ni modifica el pronóstico
                      futuro.
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-900">
                  Cómo se usa (micro-manual)
                </h4>
                <ol className="space-y-1.5 text-[11px] text-slate-700">
                  <li className="flex gap-2">
                    <span className="font-mono font-bold text-sky-700 shrink-0">01.</span>
                    <span>
                      Elige el horizonte (<strong>12 / 24 / 48 / 72 h</strong>) y el tipo de peligro
                      (<strong>Compuesto</strong>, <strong>Inundación</strong> o{' '}
                      <strong>Deslizamiento</strong>) en la barra superior del mapa o panel
                      izquierdo.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-mono font-bold text-sky-700 shrink-0">02.</span>
                    <span>
                      Haz clic en una <strong>región del mapa</strong> o en la lista derecha de{' '}
                      <strong>Zonas Prioritarias</strong> para ver su lluvia horaria, ventana pico
                      (3 h), humedad y desglose.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-mono font-bold text-sky-700 shrink-0">03.</span>
                    <span>
                      Para evaluar un sitio exacto, acerca el mapa (<span className="font-mono">Z ≥ 11</span>)
                      o pulsa <strong>Punto 30 m</strong>, haz clic y arrastra el marcador para
                      compararlo contra su zona (la lluvia sigue siendo la de la celda regional).
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-mono font-bold text-sky-700 shrink-0">04.</span>
                    <span>
                      En el panel izquierdo puedes activar el radar <strong>RainViewer</strong> o
                      pulsar <strong>Sumar Cauces OSM</strong> cuando explores zonas rurales.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-mono font-bold text-sky-700 shrink-0">05.</span>
                    <span>
                      Usa <strong>Restablecer</strong> (panel derecho) para volver al inicio y{' '}
                      <strong>Exportar HTML</strong> para descargar un reporte independiente.
                    </span>
                  </li>
                </ol>
              </div>
              <div className="text-[10.5px] text-amber-950 bg-amber-50 border border-amber-200 rounded-md p-2.5 space-y-1 leading-snug">
                <p className="font-bold uppercase tracking-wider text-[10px] text-amber-900">
                  Aviso y descargo de responsabilidad
                </p>
                <p>
                  Este programa es una <strong>demostración para fines educativos</strong> y su
                  índice (0–100) es <strong>heurístico y comparativo</strong>. No constituye una
                  herramienta para emitir dictámenes técnicos ni legales, ni sustituye de ningún
                  modo las indicaciones de <strong>Protección Civil</strong>,{' '}
                  <strong>CONAGUA</strong> u otras autoridades competentes en la materia.{' '}
                  <strong>Su uso es responsabilidad exclusiva de quien lo aplique.</strong>
                </p>
              </div>
            </>
          ) : tab === 'modelo' ? (
            <>
              <div className="space-y-1.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-900">
                  1. Cobertura regional (18 zonas · teselación Voronoi)
                </h4>
                <p>
                  El municipio de Ensenada se divide en una malla contigua sin traslapes ni huecos
                  recortada a la línea costera (desde La Misión hasta Punta Colonet y Sierra de
                  Juárez), cubriendo El Sauzal, Ensenada Centro, Chapultepec, Maneadero, Valle de
                  Guadalupe / Francisco Zarco, San Antonio de las Minas, Ojos Negros, Santo Tomás,
                  San Vicente, Eréndira, Punta Colonet, La Bufadora / Punta Banda y Sierra de
                  Juárez.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-900">
                  2. Índice de Riesgo Compuesto (0–100)
                </h4>
                <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold text-slate-900">Lluvia pronosticada (12/24/48/72 h)</span>
                    <span className="font-mono font-semibold text-sky-800">35%</span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Combina acumulado en la ventana activa (72%) e intensidad horaria pico en{' '}
                    <span className="font-mono">mm/h</span> (28%), normalizado frente al umbral
                    efectivo ajustado por saturación del suelo.
                  </p>
                  <div className="flex justify-between gap-2 pt-1 border-t border-slate-200/80">
                    <span className="font-semibold text-slate-900">Hidrografía / susceptibilidad hídrica</span>
                    <span className="font-mono font-semibold text-sky-800">25%</span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Distancia y densidad de los 75 elementos reales de{' '}
                    <span className="font-mono">arroyosEnsenada.json</span> (arroyos, drenes, presas
                    y lagunas), cauces adicionales de Overpass OSM, cota baja y concavidad TPI.
                  </p>
                  <div className="flex justify-between gap-2 pt-1 border-t border-slate-200/80">
                    <span className="font-semibold text-slate-900">Saturación y humedad del suelo</span>
                    <span className="font-mono font-semibold text-sky-800">20%</span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Lluvia previa real de 5 días (<span className="font-mono">past_days=5</span>) más
                    humedad volumétrica real en <span className="font-mono">m³/m³</span> usando{' '}
                    <span className="font-mono">0_to_1cm</span>,{' '}
                    <span className="font-mono">1_to_3cm</span>,{' '}
                    <span className="font-mono">3_to_9cm</span> y{' '}
                    <span className="font-mono">9_to_27cm</span> (no se usan{' '}
                    <span className="font-mono">0_to_7cm</span> ni{' '}
                    <span className="font-mono">7_to_28cm</span> porque devuelven valores nulos en
                    Ensenada).
                  </p>
                  <div className="flex justify-between gap-2 pt-1 border-t border-slate-200/80">
                    <span className="font-semibold text-slate-900">Topografía / laderas (Horn 3×3)</span>
                    <span className="font-mono font-semibold text-sky-800">20%</span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Elevación y pendiente real calculada sobre una malla 3×3 (paso 120 m) en
                    Open-Meteo Elevation, acantilados (<span className="font-mono">natural=cliff</span>)
                    y zonas de ladera vulnerable.
                  </p>
                </div>
                <p className="text-[11px] text-slate-500">
                  Los modos <strong>Inundación</strong> y <strong>Deslizamiento</strong> recalculan
                  el puntaje con pesos dedicados para destacar qué delegaciones dominan por crecida
                  pluvial/fluvial frente a inestabilidad de ladera.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-900">
                  3. Umbrales de riesgo (4 niveles)
                </h4>
                <div className="grid grid-cols-4 gap-1.5 text-center text-[11px]">
                  {(['BAJO', 'MEDIO', 'ALTO', 'CRITICO'] as RegionalRiskLevel[]).map((lvl) => {
                    const meta = REGIONAL_RISK_META[lvl];
                    return (
                      <div
                        key={lvl}
                        className={`rounded-md border p-2 ${meta.badgeBg} ${meta.badgeBorder}`}
                      >
                        <p className={`font-bold ${meta.badgeText}`}>{meta.label}</p>
                        <p className={`font-mono text-[10px] ${meta.badgeText}`}>
                          {meta.rangeLabel}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 space-y-1.5 text-[11px] text-amber-950">
                <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-[10.5px] text-amber-900">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>4. Naturaleza heurística y descargo de responsabilidad</span>
                </div>
                <p className="leading-relaxed">
                  Este programa es una <strong>demostración para fines educativos</strong>. No
                  constituye una herramienta para realizar dictámenes técnicos, peritajes ni
                  evaluaciones oficiales, ni sustituye de ningún modo los avisos, recomendaciones o
                  protocolos de <strong>Protección Civil</strong>, <strong>CONAGUA</strong> u otras
                  autoridades competentes en la materia.{' '}
                  <strong>Su uso es responsabilidad exclusiva de quien lo aplique.</strong>
                </p>
                <p className="leading-relaxed">
                  El índice de 0 a 100 <strong>no corresponde a una norma oficial</strong> (no aplica
                  la metodología certificada de <strong>CENAPRED</strong>, una{' '}
                  <strong>NOM</strong>, curvas <strong>IDF</strong> ni modelación hidráulica{' '}
                  <strong>HEC-RAS</strong> / <strong>SCS-CN</strong>). Aunque los insumos físicos
                  sí emplean métodos estándar (gradiente <strong>Horn 3×3</strong>,{' '}
                  <strong>TPI</strong> y relación <strong>Marshall–Palmer</strong> para el radar),
                  los pesos (<span className="font-mono">35/25/20/20</span>), las escalas de lluvia
                  (<span className="font-mono">38 / 58 / 82 / 105 mm</span>;{' '}
                  <span className="font-mono">11 mm/h</span>) y los cortes de suelo (
                  <span className="font-mono">0.40 m³/m³</span>, reducción del 35% si{' '}
                  <span className="font-mono">&gt;30 mm/5d</span>) son{' '}
                  <strong>criterios heurísticos iniciales</strong> para clima semiárido costero, no
                  calibrados con inventarios históricos de daños en Ensenada.
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-900">
                  Estrategia de caché en localStorage
                </h4>
                <ul className="space-y-1.5 list-disc pl-4 text-[11px] text-slate-600">
                  <li>
                    <strong className="text-slate-800">Terreno DEM (persistente):</strong> las 162
                    elevaciones (18 zonas × matriz 3×3) se consultan en 2 llamadas batch a Open-Meteo
                    Elevation y se guardan de forma permanente en el navegador.
                  </li>
                  <li>
                    <strong className="text-slate-800">Pronóstico regional (30 min):</strong> las
                    18 zonas se consultan en una sola petición batch a Open-Meteo Forecast y se
                    almacenan con expiración de 30 minutos para no saturar la API. Pulsa{' '}
                    <strong>Actualizar pronóstico</strong> para forzar una lectura en vivo.
                  </li>
                </ul>
              </div>
              <div className="space-y-1.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-900">
                  Navegación y superposiciones
                </h4>
                <ul className="space-y-1.5 list-disc pl-4 text-[11px] text-slate-600">
                  <li>
                    <strong className="text-slate-800">Clics sin bloqueos:</strong> los cauces,
                    polígonos de inundación, etiquetas y radar RainViewer son no interactivos para
                    que cualquier clic sobre el mapa seleccione inmediatamente su región.
                  </li>
                  <li>
                    <strong className="text-slate-800">Cauces OSM (opcional):</strong> en zonas
                    rurales (ej. Santo Tomás, San Vicente o Eréndira), acerca el mapa y pulsa{' '}
                    <strong>Sumar Cauces de Esta Vista (OSM)</strong> para integrar la hidrografía
                    de OpenStreetMap al cálculo.
                  </li>
                  <li>
                    <strong className="text-slate-800">Ventana pico prevista:</strong> identifica el
                    bloque continuo de 3 horas con mayor precipitación acumulada dentro del horizonte
                    seleccionado (12 / 24 / 48 / 72 h, hora local Tijuana/Ensenada).
                  </li>
                </ul>
              </div>
              <div className="space-y-1.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-900">
                  Inspección local (30 m): resolución real sin ficción
                </h4>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Al ampliar el mapa (<span className="font-mono">Z ≥ 11</span>) o activar{' '}
                  <strong>Punto 30 m</strong>, el clic consulta una matriz real Horn 3×3 cada 30 m
                  (Copernicus DEM) y mide la distancia exacta a cauces, presas y acantilados. La
                  lluvia pronosticada y la humedad base siguen heredándose de la celda meteorológica
                  regional (<span className="font-mono">~9–11 km</span>), porque Open-Meteo no
                  emite pronósticos meteorológicos sub-kilométricos para todo el municipio.
                </p>
              </div>
            </>
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[10px] text-slate-500">
            Demostración educativa · Open-Meteo · OpenStreetMap · RainViewer
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-white bg-sky-700 hover:bg-sky-800 rounded-md transition-colors cursor-pointer"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}

export function ExecutivePanel({
  zoneResults,
  selectedZoneId,
  localInspection,
  localLoading,
  localError,
  horizonHours,
  hazardMode,
  forecastLoading,
  terrainLoading,
  error,
  canResetPanel,
  onSelectZone,
  onClearSelection,
  onClearLocalInspection,
  onResetPanel,
  onStartLocalInspectInZone,
  onFocusZone,
  onFocusLocalPoint,
}: ExecutivePanelProps) {
  const [infoOpen, setInfoOpen] = useState(false);
  const asideRef = useRef<HTMLElement>(null);

  const handleResetClick = () => {
    onResetPanel();
    asideRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const sorted = [...zoneResults].sort((a, b) => b.activeScore - a.activeScore);
  const selected = selectedZoneId
    ? zoneResults.find((r) => r.zone.id === selectedZoneId) ?? null
    : null;

  const counts: Record<RegionalRiskLevel, number> = {
    CRITICO: 0,
    ALTO: 0,
    MEDIO: 0,
    BAJO: 0,
  };
  for (const r of zoneResults) counts[r.level]++;

  return (
    <aside ref={asideRef} className="bg-white border-l border-slate-200 flex flex-col h-full overflow-y-auto">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-white px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h2 className="text-xs font-semibold tracking-wider text-slate-700 uppercase truncate">
            {localInspection
              ? 'Inspección Local · 30 m'
              : selected
                ? 'Ficha de Región'
                : 'Zonas Prioritarias'}
          </h2>
          <p className="text-[10px] text-slate-500 truncate">
            {HAZARD_LABELS[hazardMode]} · Próx. {horizonHours} h
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {canResetPanel && (
            <button
              type="button"
              onClick={handleResetClick}
              title="Restablecer panel derecho, limpiar selección/punto y volver a la vista municipal"
              aria-label="Restablecer panel y vista inicial"
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 hover:text-slate-950 border border-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Restablecer</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setInfoOpen(true)}
            aria-label="Metodología e información"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Info</span>
          </button>
        </div>
      </div>

      {infoOpen && <RegionalInfoModal onClose={() => setInfoOpen(false)} />}

      {/* Summary KPI strip */}
      <div className="grid grid-cols-4 border-b border-slate-200 divide-x divide-slate-200 bg-slate-50/70 shrink-0 text-center">
        {(['CRITICO', 'ALTO', 'MEDIO', 'BAJO'] as RegionalRiskLevel[]).map((lvl) => {
          const meta = REGIONAL_RISK_META[lvl];
          return (
            <div key={lvl} className="py-2 px-1">
              <p
                className="font-mono tabular-nums text-base font-bold leading-none"
                style={{ color: meta.strokeHex }}
              >
                {counts[lvl]}
              </p>
              <p className="text-[9.5px] font-medium text-slate-500 mt-1">{meta.label}</p>
            </div>
          );
        })}
      </div>

      <div className="p-4 flex-1 space-y-3.5">
        {error && (
          <div className="flex items-start gap-2 p-2.5 rounded-md border bg-rose-50 border-rose-200 text-xs text-rose-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {localError && (
          <div className="flex items-start gap-2 p-2.5 rounded-md border bg-amber-50 border-amber-200 text-xs text-amber-900">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
            <span>{localError}</span>
          </div>
        )}

        {localLoading && (
          <div className="py-6 px-4 border border-sky-200 rounded-md bg-sky-50/50 flex flex-col items-center text-center gap-2">
            <Loader2 className="w-5 h-5 text-sky-700 animate-spin" aria-hidden="true" />
            <p className="text-xs font-semibold text-slate-800">
              Evaluando relieve real 3×3 (paso 30 m)…
            </p>
            <p className="text-[11px] text-slate-500">
              Usando el pronóstico regional heredado (~9–11 km)
            </p>
          </div>
        )}

        {(forecastLoading || terrainLoading) && zoneResults.every((r) => !r.forecast) && (
          <div className="py-8 px-4 border border-slate-200 rounded-md bg-slate-50 flex flex-col items-center text-center gap-2">
            <Loader2 className="w-5 h-5 text-sky-700 animate-spin" aria-hidden="true" />
            <p className="text-xs font-semibold text-slate-800">
              Cargando datos reales de Open-Meteo…
            </p>
            <p className="text-[11px] text-slate-500">
              Pronóstico batch (5 d previos + 3 d) y relieve Horn 3×3
            </p>
          </div>
        )}

        {/* LOCAL 30 m HONEST POINT INSPECTION VIEW */}
        {!localLoading && localInspection ? (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onClearLocalInspection}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer truncate"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Volver a {localInspection.zone.shortName}</span>
              </button>
              <button
                type="button"
                onClick={() => onFocusLocalPoint(localInspection.lat, localInspection.lng)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-800 hover:text-sky-950 cursor-pointer shrink-0"
              >
                <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Acercar</span>
              </button>
            </div>

            {/* Honest resolution provenance strip */}
            <div className="rounded-md border border-slate-200 bg-slate-50 p-2 grid grid-cols-3 gap-1.5 text-center text-[9.5px]">
              <div className="bg-white border border-slate-200/80 rounded py-1 px-1">
                <span className="block text-slate-400">Pronóstico</span>
                <span className="font-mono font-semibold text-slate-700">~9–11 km</span>
              </div>
              <div className="bg-white border border-sky-200 rounded py-1 px-1">
                <span className="block text-sky-700">Relieve DEM</span>
                <span className="font-mono font-semibold text-sky-900">30 m real</span>
              </div>
              <div className="bg-white border border-slate-200/80 rounded py-1 px-1">
                <span className="block text-slate-400">
                  {localInspection.liveRadarSample ? 'Radar vivo' : 'Cauces OSM'}
                </span>
                <span className="font-mono font-semibold text-slate-700">
                  {localInspection.liveRadarSample ? '~1.2 km' : 'metros'}
                </span>
              </div>
            </div>

            {/* Score Banner + Delta vs Regional Zone */}
            {(() => {
              const meta = REGIONAL_RISK_META[localInspection.level];
              return (
                <div className={`rounded-md border p-3.5 space-y-2 ${meta.badgeBg} ${meta.badgeBorder}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <RiskIcon level={localInspection.level} className={`w-5 h-5 shrink-0 mt-0.5 ${meta.badgeText}`} />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 leading-snug">
                          {localInspection.levelLabel}
                        </p>
                        <p className="text-[11px] text-slate-700 truncate">
                          {localInspection.primaryCause}
                        </p>
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <span className={`text-xl font-bold leading-none ${meta.badgeText}`}>
                        {localInspection.activeScore}
                      </span>
                      <span className="text-[10px] text-slate-500">/100</span>
                      <span className="block text-[9.5px] font-sans font-semibold text-slate-600 mt-0.5">
                        {localInspection.deltaVsZone >= 0 ? `+${localInspection.deltaVsZone}` : localInspection.deltaVsZone} vs zona
                      </span>
                    </div>
                  </div>
                  <p className="text-[10.5px] font-mono tabular-nums text-slate-600 pt-1.5 border-t border-black/5">
                    {localInspection.lat.toFixed(5)}° N, {Math.abs(localInspection.lng).toFixed(5)}° O ·{' '}
                    {localInspection.zone.shortName} ({localInspection.zoneScoreAtHorizon})
                  </p>
                </div>
              );
            })()}

            {/* Local 30 m Physical Metrics */}
            <div className="grid grid-cols-3 border border-slate-200 rounded-md divide-x divide-slate-200 bg-white">
              <div className="p-2">
                <p className="text-[9.5px] uppercase tracking-wide text-slate-500">Altitud</p>
                <p className="font-mono tabular-nums text-sm font-semibold text-slate-900 mt-0.5">
                  {localInspection.terrain.center.elev.toFixed(1)}
                </p>
                <p className="text-[9.5px] font-mono text-slate-400">msnm</p>
              </div>
              <div className="p-2">
                <p className="text-[9.5px] uppercase tracking-wide text-slate-500">Pendiente</p>
                <p className="font-mono tabular-nums text-sm font-semibold text-slate-900 mt-0.5">
                  {localInspection.terrain.slopeDeg.toFixed(1)}°
                </p>
                <p className="text-[9.5px] font-mono text-slate-400 truncate">
                  {localInspection.terrain.slopePct.toFixed(1)}% · {localInspection.terrain.aspectLabel}
                </p>
              </div>
              <div className="p-2">
                <p className="text-[9.5px] uppercase tracking-wide text-slate-500">Dist. cauce</p>
                <p className="font-mono tabular-nums text-sm font-semibold text-slate-900 mt-0.5">
                  {localInspection.waterway
                    ? localInspection.waterway.insideChannel
                      ? '0 m'
                      : localInspection.waterway.distanceM > MAX_LOCAL_BASIN_DISTANCE_M
                        ? '>2.5k'
                        : localInspection.waterway.distanceM >= 1000
                          ? `${(localInspection.waterway.distanceM / 1000).toFixed(2)}k`
                          : `${Math.round(localInspection.waterway.distanceM)} m`
                    : '—'}
                </p>
                <p className="text-[9.5px] text-slate-400 truncate">
                  {localInspection.waterway &&
                  (localInspection.waterway.insideChannel ||
                    localInspection.waterway.distanceM <= MAX_LOCAL_BASIN_DISTANCE_M)
                    ? localInspection.waterway.nearestName
                    : 'Sin cauce'}
                </p>
              </div>
            </div>

            {/* Morphology + Downstream Exposure */}
            <div className={`rounded-md border p-2.5 space-y-1 text-[11px] ${localInspection.terrain.isConcaveDepression ? 'bg-sky-50 border-sky-200' : 'bg-slate-50 border-slate-200'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800">
                  {localInspection.terrain.morphologyLabel}
                </span>
                <span className="font-mono tabular-nums text-[10px] text-slate-600">
                  TPI {localInspection.terrain.tpiM > 0 ? '+' : ''}
                  {localInspection.terrain.tpiM.toFixed(1)} m
                </span>
              </div>
              {localInspection.terrain.isConcaveDepression && (
                <p className="text-sky-900 leading-snug">
                  Depresión cóncava detectada (3×3): favorable a encharcamiento urbano.
                </p>
              )}
              {localInspection.downstreamExposure?.isDownstream && (
                <p className="text-sky-900 font-medium leading-snug pt-0.5 border-t border-sky-200/70">
                  Aguas abajo de {localInspection.downstreamExposure.referenceName} (−
                  {localInspection.downstreamExposure.dropM.toFixed(1)} m a{' '}
                  {Math.round(localInspection.downstreamExposure.referenceDistanceM)} m).
                </p>
              )}
            </div>

            {/* Modulated Soil Moisture */}
            <div className="rounded-md border border-slate-200 bg-white p-2.5 text-[11px] space-y-1">
              <div className="flex items-center justify-between text-slate-700 font-medium">
                <span className="inline-flex items-center gap-1">
                  <Droplets className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
                  Humedad suelo modulada
                </span>
                <span className="font-mono font-bold text-slate-900">
                  {localInspection.adjustedSoilMoistureM3 !== null
                    ? `${localInspection.adjustedSoilMoistureM3.toFixed(3)} m³/m³`
                    : '—'}
                </span>
              </div>
              <p className="text-[10px] text-slate-500 font-mono">
                Base regional: {localInspection.baseSoilMoistureM3?.toFixed(3) ?? '—'} · Ajuste
                relieve: {localInspection.topoMoistureDeltaM3 >= 0 ? '+' : ''}
                {localInspection.topoMoistureDeltaM3.toFixed(3)} m³/m³
                {localInspection.topoMoistureReasons.length > 0
                  ? ` (${localInspection.topoMoistureReasons.join(', ')})`
                  : ''}
              </p>
            </div>

            {/* Observed RainViewer Radar Reading (clearly NOT forecast) */}
            {localInspection.liveRadarSample && (
              <div className="rounded-md border border-sky-200 bg-sky-50/50 p-2.5 text-[11px] space-y-0.5">
                <div className="flex items-center justify-between text-sky-900 font-semibold">
                  <span className="inline-flex items-center gap-1">
                    <Radar className="w-3.5 h-3.5" aria-hidden="true" />
                    Eco radar actual (RainViewer)
                  </span>
                  <span className="font-mono text-[10px]">
                    {localInspection.liveRadarSample.timestampLabel || ''}
                  </span>
                </div>
                <p className="font-mono text-slate-800">
                  {localInspection.liveRadarSample.valueText}
                </p>
                <p className="text-[10px] text-slate-500">
                  Observación reciente (~1.2 km/píxel), independiente del pronóstico {horizonHours} h.
                </p>
              </div>
            )}

            {/* 3x3 Real DEM Matrix */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] text-slate-500">
                <span>Matriz DEM 3×3 (paso 30 m)</span>
                <span className="font-mono">
                  Prom. 8 vec.: {localInspection.terrain.neighborsMeanElev.toFixed(1)} m
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1 font-mono tabular-nums text-[10px] text-center">
                {[
                  { lbl: 'NO', z: localInspection.terrain.grid.nw.elev },
                  { lbl: 'N', z: localInspection.terrain.grid.n.elev },
                  { lbl: 'NE', z: localInspection.terrain.grid.ne.elev },
                  { lbl: 'O', z: localInspection.terrain.grid.w.elev },
                  { lbl: 'C', z: localInspection.terrain.grid.c.elev, center: true },
                  { lbl: 'E', z: localInspection.terrain.grid.e.elev },
                  { lbl: 'SO', z: localInspection.terrain.grid.sw.elev },
                  { lbl: 'S', z: localInspection.terrain.grid.s.elev },
                  { lbl: 'SE', z: localInspection.terrain.grid.se.elev },
                ].map(({ lbl, z, center }) => (
                  <div
                    key={lbl}
                    className={`rounded border py-1 ${
                      center
                        ? 'bg-slate-900 border-slate-900 text-white font-semibold'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <span className={`block text-[8.5px] ${center ? 'text-slate-300' : 'text-slate-400'}`}>
                      {lbl}
                    </span>
                    {z.toFixed(1)}
                  </div>
                ))}
              </div>
            </div>

            {/* Auditable Sub-factors */}
            <div className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-600">
                Desglose híbrido (100%)
              </p>
              <div className="space-y-2">
                {localInspection.subFactors.map((sf) => (
                  <div key={sf.id} className="space-y-0.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-slate-800 truncate">
                        {sf.label} <span className="font-mono text-[10px] text-slate-400">({sf.weightPct}%)</span>
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">{sf.score}</span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(2, sf.score)}%`,
                          backgroundColor:
                            sf.score >= 75
                              ? '#ef4444'
                              : sf.score >= 55
                                ? '#f97316'
                                : sf.score >= 30
                                  ? '#eab308'
                                  : '#22c55e',
                        }}
                      />
                    </div>
                    <p className="text-[10px] text-slate-500 truncate">{sf.detail}</p>
                  </div>
                ))}
              </div>
            </div>

            <p className="text-[11px] text-slate-700 leading-relaxed bg-slate-50 border border-slate-200 rounded-md p-2.5">
              {localInspection.diagnosis}
            </p>

            <div className="space-y-1.5">
              {localInspection.actions.map((act, idx) => (
                <div
                  key={idx}
                  className="text-[11px] leading-snug bg-white border border-slate-200 rounded-md p-2.5 flex gap-2"
                >
                  <span className="font-mono font-bold text-sky-700 shrink-0">0{idx + 1}.</span>
                  <span className="text-slate-700">{act}</span>
                </div>
              ))}
            </div>
          </div>
        ) : /* SELECTED REGION DETAIL VIEW */ selected ? (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onClearSelection}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Ver todas las zonas</span>
              </button>
              <button
                type="button"
                onClick={() => onFocusZone(selected.zone.id)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-800 hover:text-sky-950 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Centrar</span>
              </button>
            </div>

            {/* Alert Header Banner */}
            {(() => {
              const meta = REGIONAL_RISK_META[selected.level];
              return (
                <div className={`rounded-md border p-3.5 space-y-2 ${meta.badgeBg} ${meta.badgeBorder}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <RiskIcon level={selected.level} className={`w-5 h-5 shrink-0 mt-0.5 ${meta.badgeText}`} />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 leading-snug">
                          {selected.zone.name}
                        </p>
                        <p className="text-[11px] text-slate-600 truncate">
                          {selected.zone.delegation}
                        </p>
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <span className={`text-[9px] font-sans font-semibold uppercase block ${meta.badgeText}`}>
                        {meta.label}
                      </span>
                      <span className={`text-xl font-bold leading-none ${meta.badgeText}`}>
                        {selected.activeScore}
                      </span>
                      <span className="text-[10px] text-slate-500">/100</span>
                    </div>
                  </div>

                  {/* Secondary hazard badges */}
                  <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-black/5 text-center text-[10.5px]">
                    <div className="bg-white/75 rounded px-1.5 py-1 border border-black/5">
                      <span className="text-slate-500 block text-[9.5px]">Compuesto</span>
                      <span className="font-mono font-bold text-slate-900">
                        {selected.compositeScore}
                      </span>
                    </div>
                    <div className="bg-white/75 rounded px-1.5 py-1 border border-black/5">
                      <span className="text-slate-500 block text-[9.5px]">Inundación</span>
                      <span className="font-mono font-bold text-sky-900">
                        {selected.floodScore}
                      </span>
                    </div>
                    <div className="bg-white/75 rounded px-1.5 py-1 border border-black/5">
                      <span className="text-slate-500 block text-[9.5px]">Deslizam.</span>
                      <span className="font-mono font-bold text-orange-900">
                        {selected.landslideScore}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Shortcut button to enter honest 30 m point inspection */}
            <button
              type="button"
              onClick={() => onStartLocalInspectInZone(selected.zone.id)}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-md transition-colors cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Inspeccionar punto en esta región (30 m)</span>
            </button>

            {/* Peak Hour Window Card */}
            <div className="rounded-md border border-sky-200 bg-sky-50/60 p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-sky-900">
                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Ventana de hora pico prevista ({horizonHours} h)</span>
              </div>
              <p className="text-sm font-bold text-slate-900 font-mono tabular-nums">
                {selected.horizon?.peakWindowLabel ?? 'Calculando…'}
              </p>
              {selected.horizon && selected.horizon.rainMm >= 0.2 ? (
                <p className="text-[11px] text-slate-700 font-mono tabular-nums">
                  {selected.horizon.peakWindowRainMm.toFixed(1)} mm en 3 h · pico horario{' '}
                  <strong>{selected.horizon.peakHourlyMm.toFixed(1)} mm/h</strong> (
                  {selected.horizon.peakHourLabel})
                </p>
              ) : (
                <p className="text-[11px] text-slate-600">
                  Sin acumulados significativos previstos dentro del horizonte seleccionado.
                </p>
              )}
              {selected.horizon && selected.horizon.availableHours < horizonHours && (
                <p className="text-[10px] text-slate-500">
                  Cobertura disponible de <span className="font-mono">forecast_days=3</span>:{' '}
                  {selected.horizon.availableHours} h hacia adelante.
                </p>
              )}
            </div>

            {/* Hourly Precipitation Bar Chart */}
            {selected.forecast && selected.forecast.hourlySeries.length > 0 && (
              <ForecastTimelineChart
                series={selected.forecast.hourlySeries}
                horizonHours={horizonHours}
                levelColor={REGIONAL_RISK_META[selected.level].strokeHex}
              />
            )}

            {/* Key Technical Metrics */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-md border border-slate-200 bg-white">
                <p className="text-[10px] uppercase tracking-wide text-slate-500">
                  Lluvia +{horizonHours} h
                </p>
                <p className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-0.5">
                  {selected.horizon ? selected.horizon.rainMm.toFixed(1) : '—'}{' '}
                  <span className="text-[11px] font-normal text-slate-500">mm</span>
                </p>
              </div>
              <div className="p-2.5 rounded-md border border-slate-200 bg-white">
                <p className="text-[10px] uppercase tracking-wide text-slate-500">Lluvia previa 5 d</p>
                <p className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-0.5">
                  {selected.forecast ? selected.forecast.past5dMm.toFixed(1) : '—'}{' '}
                  <span className="text-[11px] font-normal text-slate-500">mm</span>
                </p>
              </div>
              <div className="p-2.5 rounded-md border border-slate-200 bg-white">
                <p className="text-[10px] uppercase tracking-wide text-slate-500 flex items-center gap-1">
                  <Droplets className="w-3 h-3 text-sky-600" aria-hidden="true" />
                  Humedad suelo
                </p>
                <p className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-0.5">
                  {selected.effectiveSoilMoistureM3 !== null
                    ? selected.effectiveSoilMoistureM3.toFixed(3)
                    : '—'}{' '}
                  <span className="text-[10px] font-normal text-slate-500">m³/m³</span>
                </p>
              </div>
              <div className="p-2.5 rounded-md border border-slate-200 bg-white">
                <p className="text-[10px] uppercase tracking-wide text-slate-500 flex items-center gap-1">
                  <Mountain className="w-3 h-3 text-slate-500" aria-hidden="true" />
                  Pendiente / Cota
                </p>
                <p className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-0.5">
                  {selected.terrain ? `${selected.terrain.slopeDeg.toFixed(1)}°` : '—'}{' '}
                  <span className="text-[10px] font-normal text-slate-500">
                    {selected.terrain ? `· ${selected.terrain.center.elev.toFixed(0)} m` : ''}
                  </span>
                </p>
              </div>
            </div>

            {/* Real 4-layer Soil Moisture Breakdown */}
            {selected.forecast && (
              <div className="rounded-md border border-slate-200 bg-slate-50/80 p-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] uppercase tracking-wide font-semibold text-slate-600">
                  <span>Humedad por capa (Open-Meteo)</span>
                  <span className="font-mono text-slate-700">
                    Sat. {selected.soilSaturationLabel}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1 text-center font-mono tabular-nums text-[10px]">
                  {[
                    { lbl: '0–1 cm', val: selected.forecast.currentSoil.sm0to1cm },
                    { lbl: '1–3 cm', val: selected.forecast.currentSoil.sm1to3cm },
                    { lbl: '3–9 cm', val: selected.forecast.currentSoil.sm3to9cm },
                    { lbl: '9–27 cm', val: selected.forecast.currentSoil.sm9to27cm },
                  ].map((layer) => (
                    <div key={layer.lbl} className="bg-white border border-slate-200 rounded py-1 px-0.5">
                      <span className="block text-[9px] text-slate-400 font-sans">{layer.lbl}</span>
                      <span className="font-semibold text-slate-800">
                        {layer.val !== null ? layer.val.toFixed(3) : '—'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Hydrographic Coverage Note */}
            <div className="rounded-md border border-slate-200 bg-white p-2.5 text-[11px] space-y-1">
              <div className="flex items-center justify-between gap-2 font-medium text-slate-700">
                <span>Hidrografía mapeada</span>
                <span className="font-mono text-[10px] text-slate-500">
                  {selected.hydro.waterwayCountInside} cauces · {selected.hydro.waterbodyCountInside} cuerpos
                </span>
              </div>
              {selected.hydro.waterway &&
              (selected.hydro.waterway.insideChannel ||
                selected.hydro.waterway.distanceM <= MAX_LOCAL_BASIN_DISTANCE_M) ? (
                <p className="text-slate-600 leading-snug">
                  Más cercano al centroide:{' '}
                  <strong className="text-slate-900">{selected.hydro.waterway.nearestName}</strong> (
                  {selected.hydro.waterway.insideChannel
                    ? 'en cauce'
                    : `${Math.round(selected.hydro.waterway.distanceM)} m`}
                  ).
                </p>
              ) : (
                <p className="text-slate-500 leading-snug">
                  Sin cauces OSM cargados en el centro de esta zona rural. Acerca el mapa y usa{' '}
                  <strong>Sumar Cauces de Esta Vista (OSM)</strong> para refinar el detalle hídrico.
                </p>
              )}
            </div>

            {/* Sub-factor Breakdown */}
            <div className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-600">
                Desglose del índice compuesto
              </p>
              <div className="space-y-2">
                {selected.subFactors.map((sf) => (
                  <div key={sf.id} className="space-y-0.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-slate-800 truncate">
                        {sf.label}{' '}
                        <span className="font-mono text-[10px] text-slate-400">
                          ({sf.weightPct}%)
                        </span>
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                        {sf.score}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(2, sf.score)}%`,
                          backgroundColor:
                            sf.score >= 75
                              ? '#ef4444'
                              : sf.score >= 55
                                ? '#f97316'
                                : sf.score >= 30
                                  ? '#eab308'
                                  : '#22c55e',
                        }}
                      />
                    </div>
                    <p className="text-[10px] text-slate-500 truncate">{sf.detail}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Diagnosis & Actions */}
            <div className="space-y-2">
              <p className="text-[11px] text-slate-700 leading-relaxed bg-slate-50 border border-slate-200 rounded-md p-2.5">
                {selected.diagnosis}
              </p>
              <div className="space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Acciones sugeridas (Protección Civil)
                </p>
                {selected.actions.map((act, idx) => (
                  <div
                    key={idx}
                    className="text-[11px] leading-snug bg-white border border-slate-200 rounded-md p-2.5 flex gap-2"
                  >
                    <span className="font-mono font-bold text-sky-700 shrink-0">0{idx + 1}.</span>
                    <span className="text-slate-700">{act}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* PRIORITY ZONES RANKED LIST */
          <div className="space-y-2">
            <p className="text-[11px] text-slate-500 leading-snug">
              Regiones ordenadas de mayor a menor riesgo. Haz clic en cualquiera para ver su
              evolución horaria y ventana pico.
            </p>
            <div className="space-y-1.5">
              {sorted.map((item, idx) => {
                const meta = REGIONAL_RISK_META[item.level];
                return (
                  <button
                    key={item.zone.id}
                    type="button"
                    onClick={() => onSelectZone(item.zone.id)}
                    className="w-full text-left rounded-md border border-slate-200 hover:border-slate-300 hover:bg-slate-50/90 transition-colors p-2.5 space-y-1.5 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <span className="font-mono tabular-nums text-[10px] font-semibold text-slate-400 mt-0.5 w-4 shrink-0">
                          {idx + 1}.
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 leading-tight truncate">
                            {item.zone.name}
                          </p>
                          <p className="text-[10px] text-slate-500 truncate mt-0.5">
                            {item.primaryCause}
                          </p>
                        </div>
                      </div>
                      <span
                        className="shrink-0 font-mono tabular-nums text-[11px] font-bold px-1.5 py-0.5 rounded border"
                        style={{
                          backgroundColor: `${meta.fillHex}22`,
                          borderColor: meta.strokeHex,
                          color: meta.strokeHex,
                        }}
                      >
                        {item.forecast ? item.activeScore : '—'}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-1 pl-6 font-mono tabular-nums text-[10px] text-slate-700">
                      <div>
                        <span className="block font-sans text-[9px] text-slate-400">
                          +{horizonHours}h
                        </span>
                        <span>{item.horizon ? `${item.horizon.rainMm.toFixed(1)}` : '—'} mm</span>
                      </div>
                      <div>
                        <span className="block font-sans text-[9px] text-slate-400">Prev. 5d</span>
                        <span>{item.forecast ? `${item.forecast.past5dMm.toFixed(1)}` : '—'} mm</span>
                      </div>
                      <div>
                        <span className="block font-sans text-[9px] text-slate-400">Suelo</span>
                        <span>
                          {item.effectiveSoilMoistureM3 !== null
                            ? item.effectiveSoilMoistureM3.toFixed(2)
                            : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="block font-sans text-[9px] text-slate-400">Pend.</span>
                        <span>{item.terrain ? `${item.terrain.slopeDeg.toFixed(1)}°` : '—'}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
