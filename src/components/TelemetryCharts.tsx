import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { EXPERIMENT_CATALOG } from '../core/experiments';
import type { ExperimentId, TelemetrySample } from '../core/types';

interface TelemetryChartsProps {
  experimentId: ExperimentId;
  latest: TelemetrySample;
  history: TelemetrySample[];
}

function formatSci(val: number): string {
  if (!Number.isFinite(val)) return 'NaN';
  const abs = Math.abs(val);
  if (abs === 0) return '0.00';
  if (abs >= 10000 || abs < 0.01) return val.toExponential(2);
  return val.toFixed(2);
}

export function TelemetryCharts({ experimentId, latest, history }: TelemetryChartsProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const desc = EXPERIMENT_CATALOG[experimentId];

  // Build SVG energy curve paths
  const svgWidth = 640;
  const svgHeight = 110;
  const padX = 8;
  const padY = 10;

  let minE = Infinity;
  let maxE = -Infinity;
  for (const s of history) {
    for (const v of [s.kineticEnergyJ, s.potentialEnergyJ, s.totalEnergyJ]) {
      if (Number.isFinite(v)) {
        if (v < minE) minE = v;
        if (v > maxE) maxE = v;
      }
    }
  }
  if (!Number.isFinite(minE) || !Number.isFinite(maxE) || minE === maxE) {
    minE = 0;
    maxE = 100;
  }
  const spanE = Math.max(1e-6, maxE - minE);

  const buildPath = (getter: (s: TelemetrySample) => number): string => {
    if (history.length < 2) return '';
    return history
      .map((s, idx) => {
        const x = padX + (idx / (history.length - 1)) * (svgWidth - padX * 2);
        const raw = getter(s);
        const norm = Number.isFinite(raw) ? (raw - minE) / spanE : 0;
        const y = svgHeight - padY - norm * (svgHeight - padY * 2);
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const kePath = buildPath((s) => s.kineticEnergyJ);
  const pePath = buildPath((s) => s.potentialEnergyJ);
  const totPath = buildPath((s) => s.totalEnergyJ);

  const inspected =
    hoverIdx !== null && history[hoverIdx] ? history[hoverIdx] : latest;

  return (
    <section className="shrink-0 bg-[#0B0E17] border-t border-slate-800">
      <div className="flex items-center justify-between px-4 py-1.5 border-b border-slate-800/80">
        <div className="flex items-center gap-4 text-xs">
          <span className="font-medium uppercase tracking-wider text-slate-400">
            SI Telemetry & Conservation
          </span>
          <span className="hidden sm:inline font-mono text-slate-500">
            {desc.energyUnitLabel}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200"
        >
          {collapsed ? (
            <>
              Expand Tray <ChevronUp className="w-3.5 h-3.5" />
            </>
          ) : (
            <>
              Collapse <ChevronDown className="w-3.5 h-3.5" />
            </>
          )}
        </button>
      </div>

      {!collapsed && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 px-4 py-2.5">
          {/* Tabular SI Metrics */}
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="bg-slate-950/70 border border-slate-800 rounded px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Kinetic Energy K
              </div>
              <div className="text-sm font-mono tabular-nums font-semibold text-cyan-400 mt-0.5">
                {formatSci(inspected.kineticEnergyJ)} <span className="text-[10px] text-slate-500">J</span>
              </div>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Potential Energy U
              </div>
              <div className="text-sm font-mono tabular-nums font-semibold text-amber-400 mt-0.5">
                {formatSci(inspected.potentialEnergyJ)} <span className="text-[10px] text-slate-500">J</span>
              </div>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Total Energy E
              </div>
              <div className="text-sm font-mono tabular-nums font-semibold text-slate-100 mt-0.5">
                {formatSci(inspected.totalEnergyJ)} <span className="text-[10px] text-slate-500">J</span>
              </div>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Drift ΔE / E₀
              </div>
              <div
                className={`text-sm font-mono tabular-nums font-semibold mt-0.5 ${
                  Math.abs(inspected.energyDriftPct) > 5
                    ? 'text-amber-400'
                    : 'text-emerald-400'
                }`}
              >
                {inspected.energyDriftPct >= 0 ? '+' : ''}
                {inspected.energyDriftPct.toFixed(2)}%
              </div>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Momentum |P|
              </div>
              <div className="text-sm font-mono tabular-nums font-semibold text-slate-200 mt-0.5">
                {formatSci(inspected.momentumMag)}{' '}
                <span className="text-[10px] text-slate-500">kg·m/s</span>
              </div>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Temperature T
              </div>
              <div className="text-sm font-mono tabular-nums font-semibold text-slate-200 mt-0.5">
                {inspected.temperatureK.toFixed(1)}{' '}
                <span className="text-[10px] text-slate-500">K</span>
              </div>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Wall Pressure P
              </div>
              <div className="text-sm font-mono tabular-nums font-semibold text-slate-200 mt-0.5">
                {formatSci(inspected.pressurePa)}{' '}
                <span className="text-[10px] text-slate-500">Pa</span>
              </div>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Entities · Step
              </div>
              <div className="text-sm font-mono tabular-nums font-semibold text-slate-200 mt-0.5">
                {inspected.rigidBodyCount + inspected.particleCount}{' '}
                <span className="text-[10px] text-slate-500">
                  ({inspected.stepComputeMs.toFixed(1)} ms)
                </span>
              </div>
            </div>
          </div>

          {/* Real-time SVG Energy Time-Series */}
          <div className="lg:col-span-5 bg-slate-950/70 border border-slate-800 rounded px-3 py-2 flex flex-col justify-between">
            <div className="flex items-center justify-between text-[11px] mb-1">
              <div className="flex items-center gap-3 font-mono">
                <span className="text-cyan-400">— KE</span>
                <span className="text-amber-400">— PE</span>
                <span className="text-slate-200">— E_total</span>
              </div>
              <span className="font-mono tabular-nums text-slate-400">
                t = {inspected.simTimeS.toFixed(2)} s
              </span>
            </div>
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full h-24 overflow-visible"
              onMouseLeave={() => setHoverIdx(null)}
              onMouseMove={(e) => {
                if (history.length < 2) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const rel = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                setHoverIdx(Math.round(rel * (history.length - 1)));
              }}
            >
              <line
                x1={padX}
                y1={svgHeight / 2}
                x2={svgWidth - padX}
                y2={svgHeight / 2}
                stroke="#1e293b"
                strokeDasharray="3 3"
              />
              {pePath && <path d={pePath} fill="none" stroke="#f59e0b" strokeWidth={1.6} />}
              {kePath && <path d={kePath} fill="none" stroke="#06b6d4" strokeWidth={1.6} />}
              {totPath && (
                <path
                  d={totPath}
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth={1.5}
                  strokeDasharray="4 2"
                />
              )}
              {hoverIdx !== null && history.length > 1 && (
                <line
                  x1={padX + (hoverIdx / (history.length - 1)) * (svgWidth - padX * 2)}
                  y1={0}
                  x2={padX + (hoverIdx / (history.length - 1)) * (svgWidth - padX * 2)}
                  y2={svgHeight}
                  stroke="#94a3b8"
                  strokeWidth={1}
                />
              )}
            </svg>
          </div>
        </div>
      )}
    </section>
  );
}
