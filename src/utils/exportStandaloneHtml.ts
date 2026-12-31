import type {
  ForecastHorizonHours,
  HazardMode,
  RegionalZoneRiskResult,
} from '../types/gis';
import { REGIONAL_RISK_META } from './regionalRisk';

const HAZARD_LABELS: Record<HazardMode, string> = {
  COMPUESTO: 'Riesgo Compuesto',
  INUNDACION: 'Inundación',
  DESLIZAMIENTO: 'Deslizamiento',
};

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Exports a clean, self-contained HTML executive summary report with the current
 * regional risk ranking, forecast metrics, soil moisture, slope, and peak windows.
 */
export function downloadStandaloneRegionalReport(params: {
  results: RegionalZoneRiskResult[];
  horizonHours: ForecastHorizonHours;
  hazardMode: HazardMode;
  fetchedAtLabel: string | null;
}): void {
  const { results, horizonHours, hazardMode, fetchedAtLabel } = params;
  const sorted = [...results].sort((a, b) => b.activeScore - a.activeScore);
  const serializedZones = JSON.stringify(
    sorted.map((r) => ({
      name: r.zone.name,
      delegation: r.zone.delegation,
      polygon: r.zone.polygon,
      score: r.activeScore,
      level: r.level,
      rain: r.horizon?.rainMm ?? 0,
      peak: r.horizon?.peakWindowLabel ?? '—',
      fill: REGIONAL_RISK_META[r.level].fillHex,
      stroke: REGIONAL_RISK_META[r.level].strokeHex,
    }))
  ).replace(/<\/script/gi, '<\\/script');

  const rowsHtml = sorted
    .map((r, idx) => {
      const meta = REGIONAL_RISK_META[r.level];
      const rain = r.horizon ? r.horizon.rainMm.toFixed(1) : '—';
      const past5d = r.forecast ? r.forecast.past5dMm.toFixed(1) : '—';
      const soil =
        r.effectiveSoilMoistureM3 !== null ? r.effectiveSoilMoistureM3.toFixed(3) : '—';
      const slope = r.terrain
        ? `${r.terrain.slopeDeg.toFixed(1)}° (${r.terrain.slopePct.toFixed(1)}%)`
        : '—';
      return `<tr>
        <td class="mono">${idx + 1}</td>
        <td><strong>${esc(r.zone.name)}</strong><div class="sub">${esc(r.zone.delegation)}</div></td>
        <td><span class="badge" style="background:${meta.fillHex}22;color:${meta.strokeHex};border-color:${meta.strokeHex}66;">${esc(meta.label)} · ${r.activeScore}</span></td>
        <td class="mono">${esc(rain)} mm</td>
        <td class="mono">${esc(past5d)} mm</td>
        <td class="mono">${esc(soil)} m³/m³</td>
        <td class="mono">${esc(slope)}</td>
        <td>${esc(r.primaryCause)}</td>
        <td class="sub">${esc(r.horizon?.peakWindowLabel ?? '—')}</td>
      </tr>`;
    })
    .join('');

  const dateStr = new Date().toLocaleString('es-MX', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>VigíaHidro Ensenada — Mapa Regional de Riesgo Hidrometeorológico</title>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Public+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Public Sans', system-ui, sans-serif; background: #f8fafc; color: #0f172a; line-height: 1.45; }
    .mono { font-family: 'IBM Plex Mono', monospace; font-variant-numeric: tabular-nums; }
    header { background: #fff; border-bottom: 1px solid #e2e8f0; padding: 14px 20px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 10px; align-items: center; }
    header h1 { font-size: 16px; font-weight: 700; }
    .meta { font-size: 12px; color: #64748b; }
    .container { max-width: 1200px; margin: 0 auto; padding: 18px 20px; display: flex; flex-direction: column; gap: 18px; }
    #map { height: 420px; border-radius: 8px; border: 1px solid #cbd5e1; background: #e2e8f0; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { padding: 10px 12px; border-bottom: 1px solid #e2e8f0; text-align: left; vertical-align: top; }
    th { background: #f8fafc; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #475569; white-space: nowrap; }
    .sub { font-size: 11px; color: #64748b; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 4px; border: 1px solid; font-weight: 600; font-size: 11px; white-space: nowrap; }
    footer { font-size: 11px; color: #64748b; padding-bottom: 24px; }
  </style>
</head>
<body>
  <header>
    <h1>VigíaHidro Ensenada — Mapa Regional de Riesgo Hidrometeorológico</h1>
    <div class="meta">${esc(HAZARD_LABELS[hazardMode])} · Ventana +${horizonHours} h · Exportado ${esc(dateStr)}${fetchedAtLabel ? ` · Pronóstico ${esc(fetchedAtLabel)}` : ''}</div>
  </header>
  <div class="container">
    <div id="map"></div>
    <div class="card">
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Región / Delegación</th>
            <th>Riesgo</th>
            <th>Lluvia +${horizonHours} h</th>
            <th>Lluvia 5 d</th>
            <th>Humedad suelo</th>
            <th>Pendiente</th>
            <th>Causa principal</th>
            <th>Ventana pico</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
    <footer>
      Fuentes: Open-Meteo Forecast (batch past_days=5, forecast_days=3, soil_moisture 0–27 cm), Open-Meteo Elevation (Horn 3×3) y OpenStreetMap / arroyosEnsenada.json (75 elementos reales).<br/>
      <strong>Aviso:</strong> Este programa es una demostración para fines educativos con índice heurístico (no normativo). No constituye una herramienta para emitir dictámenes ni sustituye de ningún modo las indicaciones de Protección Civil, CONAGUA u otras autoridades competentes. Su uso es responsabilidad exclusiva de quien lo aplique.
    </footer>
  </div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    const ZONES = ${serializedZones};
    const map = L.map('map').setView([31.63, -116.38], 8.5);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap contributors', maxZoom: 18 }).addTo(map);
    const group = L.featureGroup();
    ZONES.forEach(z => {
      L.polygon(z.polygon, { color: z.stroke, weight: 2, fillColor: z.fill, fillOpacity: 0.44 })
        .bindPopup('<strong>' + z.name + '</strong><br/>' + z.delegation + '<br/>Riesgo: ' + z.level + ' (' + z.score + '/100)<br/>Lluvia: ' + z.rain + ' mm · Pico: ' + z.peak)
        .addTo(group);
    });
    group.addTo(map);
    if (group.getBounds().isValid()) map.fitBounds(group.getBounds(), { padding: [20, 20] });
  </script>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vigiahidro-ensenada-${horizonHours}h.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
