import { Activity, Download, FileCode2, Menu, Sparkles } from 'lucide-react';
import type { RuntimeCapabilities, TelemetrySample } from '../core/types';

interface TelemetryRibbonProps {
  telemetry: TelemetrySample;
  capabilities: RuntimeCapabilities | null;
  onToggleSidebar: () => void;
  onExportJson: () => void;
  onExportCsv: () => void;
  onOpenAnalysis: () => void;
}

export function TelemetryRibbon({
  telemetry,
  capabilities,
  onToggleSidebar,
  onExportJson,
  onExportCsv,
  onOpenAnalysis,
}: TelemetryRibbonProps) {
  const statusDisplay =
    telemetry.stabilityStatus === 'nominal'
      ? { label: '● Nominal', cls: 'text-emerald-400' }
      : telemetry.stabilityStatus === 'drifting'
        ? { label: '▲ Drifting', cls: 'text-amber-400' }
        : { label: '✖ Diverged', cls: 'text-rose-400' };

  const backendSummary = capabilities
    ? capabilities.webgpuAvailable
      ? 'WebGPU Ready · WebGL2 PBR'
      : capabilities.isSoftwareGl
        ? 'Software WebGL2'
        : 'WebGL2 PBR'
    : 'Probing GPU';

  return (
    <header className="h-11 shrink-0 flex items-center justify-between gap-4 px-3 md:px-4 bg-[#0B0E17] border-b border-slate-800">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle experiment controls"
          className="md:hidden p-1.5 rounded border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500"
        >
          <Menu className="w-4 h-4" />
        </button>
        <span className="text-sm font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
          Reality Engine
        </span>
        <span className="hidden sm:inline text-slate-700" aria-hidden="true">
          /
        </span>
        <span className="hidden sm:inline text-xs font-mono tabular-nums text-slate-300 whitespace-nowrap shrink-0">
          T+{telemetry.simTimeS.toFixed(2)} s
        </span>
        <span className="hidden lg:inline text-slate-700" aria-hidden="true">
          ·
        </span>
        <span
          className={`hidden lg:inline text-xs font-mono whitespace-nowrap shrink-0 ${statusDisplay.cls}`}
        >
          {statusDisplay.label}
        </span>
        <span className="hidden xl:inline text-slate-700" aria-hidden="true">
          ·
        </span>
        <span className="hidden xl:inline text-xs font-mono text-slate-400 whitespace-nowrap shrink-0">
          {backendSummary}
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onExportCsv}
          className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-700 rounded hover:border-slate-500 hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 text-slate-400" />
          Export CSV
        </button>
        <button
          type="button"
          onClick={onExportJson}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-700 rounded hover:border-slate-500 hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          <FileCode2 className="w-3.5 h-3.5 text-slate-400" />
          Export JSON
        </button>
        <button
          type="button"
          onClick={onOpenAnalysis}
          className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-slate-950 bg-cyan-400 rounded hover:bg-cyan-300 transition-colors whitespace-nowrap shrink-0"
        >
          <Sparkles className="w-3.5 h-3.5" />
          Analyze Run
        </button>
        <span className="sr-only">
          <Activity className="w-3.5 h-3.5" />
        </span>
      </div>
    </header>
  );
}
