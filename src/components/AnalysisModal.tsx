import { useState } from 'react';
import { Loader2, Sparkles, X } from 'lucide-react';
import { EXPERIMENT_CATALOG } from '../core/experiments';
import type { SimulationConfig, TelemetrySample } from '../core/types';

interface AnalysisModalProps {
  open: boolean;
  onClose: () => void;
  config: SimulationConfig;
  latest: TelemetrySample;
  history: TelemetrySample[];
}

export function AnalysisModal({
  open,
  onClose,
  config,
  latest,
  history,
}: AnalysisModalProps) {
  const [loading, setLoading] = useState(false);
  const [analysis, setAnalysis] = useState<string | null>(null);
  const [thoughts, setThoughts] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const experiment = EXPERIMENT_CATALOG[config.experimentId];

  const runAnalysis = async () => {
    setLoading(true);
    setError(null);
    try {
      const samplePoints = history.slice(-12).map((h) => ({
        t: Number(h.simTimeS.toFixed(2)),
        ke: Number(h.kineticEnergyJ.toFixed(2)),
        pe: Number(h.potentialEnergyJ.toFixed(2)),
        driftPct: Number(h.energyDriftPct.toFixed(3)),
      }));

      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          experimentName: experiment.name,
          config,
          latestTelemetry: latest,
          recentHistorySummary: samplePoints,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || `Server error ${res.status}`);
      } else {
        setAnalysis(data.analysis);
        setThoughts(data.thoughts || null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-2xl bg-[#0B0E17] border border-slate-700 rounded shadow-2xl flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Scientific Telemetry Analysis
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {experiment.name} · T+{latest.simTimeS.toFixed(2)} s · Drift {latest.energyDriftPct.toFixed(2)}%
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 text-xs text-slate-300 leading-relaxed">
          <div className="flex items-center justify-between gap-3 bg-slate-950 border border-slate-800 rounded p-3">
            <div>
              <div className="text-slate-200 font-medium">
                Evaluate Numerical Stability & Physical State
              </div>
              <div className="text-slate-400 mt-0.5">
                Sends current SI configuration and conservation time-series to Gemini 4 Hydrogen (high thinking).
              </div>
            </div>
            <button
              type="button"
              onClick={runAnalysis}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-cyan-400 text-slate-950 rounded hover:bg-cyan-300 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {loading ? 'Analyzing...' : 'Run Critique'}
            </button>
          </div>

          {error && (
            <div className="bg-rose-950/40 border border-rose-800 rounded p-3 text-rose-200">
              {error}
            </div>
          )}

          {thoughts && (
            <details className="bg-slate-950 border border-slate-800 rounded p-3">
              <summary className="cursor-pointer font-medium text-slate-400 hover:text-slate-200">
                Reasoning Trace
              </summary>
              <pre className="mt-2 whitespace-pre-wrap font-mono text-[11px] text-slate-400">
                {thoughts}
              </pre>
            </details>
          )}

          {analysis && (
            <div className="bg-slate-950 border border-slate-800 rounded p-4 whitespace-pre-wrap text-slate-200">
              {analysis}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
