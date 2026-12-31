import { Download, Compass } from 'lucide-react';

interface TopBarProps {
  onExportHtml: () => void;
}

export function TopBar({ onExportHtml }: TopBarProps) {
  return (
    <header className="h-13 shrink-0 bg-white border-b border-slate-200 px-4 lg:px-5 flex items-center justify-between gap-4 z-30">
      <div className="flex items-center gap-2.5 min-w-0">
        <Compass className="w-4 h-4 text-sky-700 shrink-0" aria-hidden="true" />
        <div className="flex items-baseline gap-2 min-w-0">
          <h1 className="text-sm sm:text-[15px] font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            VigíaHidro Ensenada
          </h1>
          <span className="hidden sm:inline text-xs font-medium text-slate-500 truncate whitespace-nowrap">
            · Mapa Regional de Riesgo Hidrometeorológico
          </span>
        </div>
      </div>

      <div className="hidden lg:flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap shrink-0">
        <span>30.98°–32.20° N · 115.86°–116.90° O</span>
        <span aria-hidden="true">·</span>
        <span className="font-sans">OpenStreetMap / Open-Meteo</span>
      </div>

      <button
        type="button"
        onClick={onExportHtml}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Exportar HTML</span>
      </button>
    </header>
  );
}
