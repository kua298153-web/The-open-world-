import { useEffect, useRef, useState } from 'react';
import { AnalysisModal } from './components/AnalysisModal';
import { ParameterSidebar } from './components/ParameterSidebar';
import { SelectedBodyInspector } from './components/SelectedBodyInspector';
import { TelemetryCharts } from './components/TelemetryCharts';
import { TelemetryRibbon } from './components/TelemetryRibbon';
import { DEFAULT_SIMULATION_CONFIG, EXPERIMENT_CATALOG } from './core/experiments';
import { SimulationCoordinator } from './core/SimulationCoordinator';
import type {
  ExperimentId,
  RigidBodySnapshot,
  RigidShapeKind,
  RuntimeCapabilities,
  SimulationConfig,
  TelemetrySample,
} from './core/types';
import type { MaterialId } from './core/units';
import { probeRuntimeCapabilities } from './engines/CapabilitiesProbe';
import { type CameraPreset, RealityViewport } from './rendering/RealityViewport';

const EMPTY_TELEMETRY: TelemetrySample = {
  simTimeS: 0,
  kineticEnergyJ: 0,
  potentialEnergyJ: 0,
  totalEnergyJ: 0,
  baselineEnergyJ: 0,
  energyDriftPct: 0,
  momentumMag: 0,
  totalMassKg: 0,
  temperatureK: 293.15,
  pressurePa: 0,
  rigidBodyCount: 0,
  particleCount: 0,
  stepComputeMs: 0,
  stabilityStatus: 'nominal',
};

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function App() {
  const coordinatorRef = useRef<SimulationCoordinator | null>(null);
  if (!coordinatorRef.current) {
    coordinatorRef.current = new SimulationCoordinator();
  }
  const coordinator = coordinatorRef.current;

  const [capabilities, setCapabilities] = useState<RuntimeCapabilities | null>(null);
  const [config, setConfig] = useState<SimulationConfig>(DEFAULT_SIMULATION_CONFIG);
  const [isPaused, setIsPaused] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [selectedBodyId, setSelectedBodyId] = useState<string | null>(null);
  const [selectedBody, setSelectedBody] = useState<RigidBodySnapshot | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetrySample>(EMPTY_TELEMETRY);
  const [history, setHistory] = useState<TelemetrySample[]>([]);
  const [ready, setReady] = useState(false);
  const [cameraPresetReq, setCameraPresetReq] = useState<{
    preset: CameraPreset;
    seq: number;
  } | null>(null);

  // Initialize hardware probe + initial Rapier3D physics world
  useEffect(() => {
    let active = true;
    (async () => {
      const caps = await probeRuntimeCapabilities();
      if (!active) return;
      setCapabilities(caps);

      const initialQuality = caps.isAndroid ? 'medium' : 'high';
      await coordinator.loadExperiment('rigid-mechanics', { quality: initialQuality });
      if (!active) return;
      setConfig(coordinator.getConfig());
      setTelemetry(coordinator.measureTelemetry());
      setHistory([...coordinator.getHistory()]);
      setReady(true);
    })();

    return () => {
      active = false;
      coordinator.dispose();
    };
  }, [coordinator]);

  // Poll SI telemetry & selected rigid body snapshot at ~12 Hz for crisp DOM readouts
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!ready) return;
      setTelemetry(coordinator.measureTelemetry());
      setHistory([...coordinator.getHistory()]);

      if (selectedBodyId) {
        const snap =
          coordinator.getRigidSnapshots().find((b) => b.id === selectedBodyId) ?? null;
        setSelectedBody(snap);
      } else {
        setSelectedBody(null);
      }
    }, 85);
    return () => window.clearInterval(id);
  }, [coordinator, ready, selectedBodyId]);

  const handleSelectExperiment = async (expId: ExperimentId) => {
    setSelectedBodyId(null);
    setSelectedBody(null);
    setSidebarOpen(false);
    await coordinator.loadExperiment(expId, {
      seed: config.seed,
      quality: config.quality,
    });
    setConfig(coordinator.getConfig());
    setTelemetry(coordinator.measureTelemetry());
    setHistory([...coordinator.getHistory()]);
  };

  const handleTogglePause = () => {
    const next = !isPaused;
    coordinator.setPaused(next);
    setIsPaused(next);
  };

  const handleStepOnce = () => {
    coordinator.stepSingle();
    setTelemetry(coordinator.measureTelemetry());
    setHistory([...coordinator.getHistory()]);
  };

  const handleReset = async () => {
    setSelectedBodyId(null);
    setSelectedBody(null);
    await coordinator.loadExperiment(config.experimentId, {
      seed: config.seed,
      quality: config.quality,
    });
    setConfig(coordinator.getConfig());
    setTelemetry(coordinator.measureTelemetry());
    setHistory([...coordinator.getHistory()]);
  };

  const handleUpdateConfig = (patch: Partial<SimulationConfig>) => {
    coordinator.updateConfig(patch);
    setConfig(coordinator.getConfig());
  };

  const handleSpawnRigid = (params: {
    shape: RigidShapeKind;
    material: MaterialId;
    radiusOrHalf: number;
  }) => {
    const jitterX = (Math.random() - 0.5) * 1.4;
    const jitterZ = (Math.random() - 0.5) * 1.4;
    const id = coordinator.spawnRigidObject({
      ...params,
      position: [jitterX, 5.2, jitterZ],
      velocity: [(Math.random() - 0.5) * 0.8, 0, (Math.random() - 0.5) * 0.8],
    });
    if (id) setSelectedBodyId(id);
  };

  const activeDesc = EXPERIMENT_CATALOG[config.experimentId];

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#07090E] text-slate-100">
      <TelemetryRibbon
        telemetry={telemetry}
        capabilities={capabilities}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        onExportJson={() =>
          triggerDownload(
            `reality-engine-${config.experimentId}.json`,
            coordinator.exportJson(),
            'application/json',
          )
        }
        onExportCsv={() =>
          triggerDownload(
            `reality-engine-${config.experimentId}.csv`,
            coordinator.exportCsv(),
            'text/csv',
          )
        }
        onOpenAnalysis={() => setAnalysisOpen(true)}
      />

      <div className="flex-1 min-h-0 flex relative">
        <ParameterSidebar
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          config={config}
          isPaused={isPaused}
          capabilities={capabilities}
          onSelectExperiment={handleSelectExperiment}
          onTogglePause={handleTogglePause}
          onStepOnce={handleStepOnce}
          onReset={handleReset}
          onUpdateConfig={handleUpdateConfig}
          onSpawnRigid={handleSpawnRigid}
        />

        <main className="flex-1 min-w-0 flex flex-col">
          {/* 3D Viewport Stage */}
          <div className="relative flex-1 min-h-0">
            <RealityViewport
              coordinator={coordinator}
              experimentId={config.experimentId}
              quality={config.quality}
              showFieldOverlay={config.showFieldOverlay}
              capabilities={capabilities}
              selectedBodyId={selectedBodyId}
              cameraPresetRequest={cameraPresetReq}
              onSelectBody={setSelectedBodyId}
            />

            {/* Top-left coordinate & scenario indicator (solid surface, zero backdrop-blur) */}
            <div className="pointer-events-none absolute top-3 left-3 z-10 bg-[#0B0E17]/95 border border-slate-800 rounded px-3 py-1.5">
              <div className="text-xs font-medium text-slate-100">{activeDesc.name}</div>
              <div className="text-[11px] font-mono text-slate-400">
                SI Right-Handed (+Y Up) · Δt = {(config.fixedDt * 1000).toFixed(2)} ms
              </div>
            </div>

            {/* Top-right Camera Presets */}
            <div className="absolute top-3 right-3 z-10 flex items-center gap-1 p-1 bg-[#0B0E17] border border-slate-800 rounded">
              {(['perspective', 'top', 'front'] as CameraPreset[]).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() =>
                    setCameraPresetReq((prev) => ({ preset, seq: (prev?.seq ?? 0) + 1 }))
                  }
                  className="px-2.5 py-1 text-[11px] font-medium capitalize text-slate-300 hover:text-white hover:bg-slate-800 rounded transition-colors whitespace-nowrap"
                >
                  {preset}
                </button>
              ))}
            </div>

            {!ready && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#07090E]/90 text-xs font-mono text-cyan-300">
                Initializing Rapier3D WASM & SI Simulation Kernel...
              </div>
            )}

            {selectedBody && (
              <SelectedBodyInspector
                body={selectedBody}
                onApplyImpulse={(id, imp) => coordinator.applyRigidImpulse(id, imp)}
                onHeatBody={(id, dK) => coordinator.rapier.adjustTemperature(id, dK)}
                onClose={() => setSelectedBodyId(null)}
              />
            )}
          </div>

          {/* Bottom Time-Series & SI Telemetry Tray */}
          <TelemetryCharts
            experimentId={config.experimentId}
            latest={telemetry}
            history={history}
          />
        </main>
      </div>

      <AnalysisModal
        open={analysisOpen}
        onClose={() => setAnalysisOpen(false)}
        config={config}
        latest={telemetry}
        history={history}
      />
    </div>
  );
}
