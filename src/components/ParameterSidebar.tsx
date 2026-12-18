import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Pause,
  Play,
  Plus,
  RotateCcw,
  StepForward,
  X,
} from 'lucide-react';
import { EXPERIMENT_CATALOG } from '../core/experiments';
import type {
  ExperimentId,
  IntegratorKind,
  QualityTier,
  RigidShapeKind,
  RuntimeCapabilities,
  SimulationConfig,
} from '../core/types';
import { MATERIAL_CATALOG, type MaterialId } from '../core/units';

interface ParameterSidebarProps {
  open: boolean;
  onClose: () => void;
  config: SimulationConfig;
  isPaused: boolean;
  capabilities: RuntimeCapabilities | null;
  onSelectExperiment: (id: ExperimentId) => void;
  onTogglePause: () => void;
  onStepOnce: () => void;
  onReset: () => void;
  onUpdateConfig: (patch: Partial<SimulationConfig>) => void;
  onSpawnRigid: (params: {
    shape: RigidShapeKind;
    material: MaterialId;
    radiusOrHalf: number;
  }) => void;
}

const EXPERIMENT_ORDER: ExperimentId[] = [
  'rigid-mechanics',
  'nbody-orbital',
  'molecular-gas',
  'lorentz-plasma',
  'coupled-thermofluid',
];

export function ParameterSidebar({
  open,
  onClose,
  config,
  isPaused,
  capabilities,
  onSelectExperiment,
  onTogglePause,
  onStepOnce,
  onReset,
  onUpdateConfig,
  onSpawnRigid,
}: ParameterSidebarProps) {
  const [spawnShape, setSpawnShape] = useState<RigidShapeKind>('sphere');
  const [spawnMaterial, setSpawnMaterial] = useState<MaterialId>('steel');
  const [spawnRadius, setSpawnRadius] = useState(0.4);
  const [showLimitations, setShowLimitations] = useState(true);

  const activeExperiment = EXPERIMENT_CATALOG[config.experimentId];
  const supportsRigidSpawn =
    config.experimentId === 'rigid-mechanics' || config.experimentId === 'coupled-thermofluid';
  const usesParticles =
    config.experimentId === 'nbody-orbital' ||
    config.experimentId === 'molecular-gas' ||
    config.experimentId === 'lorentz-plasma';

  return (
    <aside
      className={`${
        open ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
      } fixed md:static inset-y-11 left-0 z-30 w-80 lg:w-[340px] shrink-0 bg-[#0B0E17] border-r border-slate-800 flex flex-col transition-transform duration-200`}
    >
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800">
        <span className="text-xs font-medium tracking-wider uppercase text-slate-400">
          Experiment Console
        </span>
        <button
          type="button"
          onClick={onClose}
          className="md:hidden p-1 text-slate-400 hover:text-white"
          aria-label="Close sidebar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-5">
        {/* Transport & Determinism */}
        <section className="space-y-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onTogglePause}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-cyan-400 text-slate-950 rounded hover:bg-cyan-300 transition-colors whitespace-nowrap"
            >
              {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {isPaused ? 'Resume' : 'Pause'}
            </button>
            <button
              type="button"
              onClick={onStepOnce}
              disabled={!isPaused}
              title="Advance 1 fixed timestep (pause first)"
              className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium bg-slate-900 text-slate-200 border border-slate-700 rounded hover:border-slate-500 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <StepForward className="w-3.5 h-3.5" />
              Step
            </button>
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium bg-slate-900 text-slate-200 border border-slate-700 rounded hover:border-slate-500 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>

          <div className="flex items-center justify-between text-xs pt-1">
            <label htmlFor="seed-input" className="text-slate-400">
              Reproducible Seed
            </label>
            <input
              id="seed-input"
              type="number"
              value={config.seed}
              onChange={(e) => onUpdateConfig({ seed: Number(e.target.value) || 1 })}
              className="w-24 px-2 py-1 text-right font-mono tabular-nums text-xs bg-slate-950 border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-cyan-500"
            />
          </div>
        </section>

        <hr className="border-slate-800/80" />

        {/* Scenario Selector */}
        <section className="space-y-2">
          <h2 className="text-xs font-medium tracking-wider uppercase text-slate-400">
            Physical Worlds
          </h2>
          <div className="space-y-1.5">
            {EXPERIMENT_ORDER.map((id) => {
              const exp = EXPERIMENT_CATALOG[id];
              const active = config.experimentId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectExperiment(id)}
                  className={`w-full text-left px-3 py-2 rounded border transition-colors ${
                    active
                      ? 'bg-slate-900 border-cyan-500/70 text-slate-100'
                      : 'bg-transparent border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                  }`}
                >
                  <div className="text-xs font-medium leading-snug">{exp.name}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 truncate">{exp.subtitle}</div>
                </button>
              );
            })}
          </div>
        </section>

        <hr className="border-slate-800/80" />

        {/* Rigid-body spawner */}
        {supportsRigidSpawn && (
          <>
            <section className="space-y-3">
              <h2 className="text-xs font-medium tracking-wider uppercase text-slate-400">
                Spawn Calibrated Body
              </h2>

              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-950 border border-slate-800 rounded">
                {(['sphere', 'box', 'cylinder'] as RigidShapeKind[]).map((shape) => (
                  <button
                    key={shape}
                    type="button"
                    onClick={() => setSpawnShape(shape)}
                    className={`py-1 text-xs font-medium rounded capitalize transition-colors ${
                      spawnShape === shape
                        ? 'bg-slate-800 text-cyan-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {shape}
                  </button>
                ))}
              </div>

              <div className="space-y-1">
                <label htmlFor="material-select" className="text-xs text-slate-400">
                  Material (SI Density)
                </label>
                <select
                  id="material-select"
                  value={spawnMaterial}
                  onChange={(e) => setSpawnMaterial(e.target.value as MaterialId)}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-cyan-500"
                >
                  {(Object.keys(MATERIAL_CATALOG) as MaterialId[]).map((mId) => {
                    const m = MATERIAL_CATALOG[mId];
                    return (
                      <option key={mId} value={mId}>
                        {m.label} ({m.density} kg/m³ · e={m.restitution})
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Characteristic Radius</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {spawnRadius.toFixed(2)} m
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={0.75}
                  step={0.05}
                  value={spawnRadius}
                  onChange={(e) => setSpawnRadius(Number(e.target.value))}
                  className="w-full sci-slider"
                />
              </div>

              <button
                type="button"
                onClick={() =>
                  onSpawnRigid({
                    shape: spawnShape,
                    material: spawnMaterial,
                    radiusOrHalf: spawnRadius,
                  })
                }
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-900 text-cyan-300 border border-cyan-500/40 rounded hover:bg-slate-800 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Drop Body at Origin
              </button>
            </section>
            <hr className="border-slate-800/80" />
          </>
        )}

        {/* Numerical & Environment Parameters */}
        <section className="space-y-3.5">
          <h2 className="text-xs font-medium tracking-wider uppercase text-slate-400">
            Solver & Environment
          </h2>

          <div className="space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-slate-400">Time Scale</span>
              <span className="font-mono tabular-nums text-slate-200">
                {config.timeScale.toFixed(2)}×
              </span>
            </div>
            <input
              type="range"
              min={0.1}
              max={3.0}
              step={0.1}
              value={config.timeScale}
              onChange={(e) => onUpdateConfig({ timeScale: Number(e.target.value) })}
              className="w-full sci-slider"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="dt-select" className="text-xs text-slate-400">
              Fixed Timestep Δt
            </label>
            <select
              id="dt-select"
              value={String(config.fixedDt)}
              onChange={(e) => onUpdateConfig({ fixedDt: Number(e.target.value) })}
              className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-700 rounded text-slate-100"
            >
              <option value={String(1 / 60)}>1/60 s (16.67 ms)</option>
              <option value={String(1 / 120)}>1/120 s (8.33 ms)</option>
              <option value={String(1 / 240)}>1/240 s (4.17 ms)</option>
            </select>
          </div>

          {(supportsRigidSpawn || config.experimentId === 'molecular-gas') && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Surface Gravity g</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {config.gravityY.toFixed(2)} m/s²
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={25}
                step={0.2}
                value={config.gravityY}
                onChange={(e) => onUpdateConfig({ gravityY: Number(e.target.value) })}
                className="w-full sci-slider"
              />
            </div>
          )}

          {usesParticles && (
            <div className="space-y-1">
              <label htmlFor="integrator-select" className="text-xs text-slate-400">
                Numerical Integrator
              </label>
              <select
                id="integrator-select"
                value={config.integrator}
                onChange={(e) => onUpdateConfig({ integrator: e.target.value as IntegratorKind })}
                className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded text-slate-100"
              >
                <option value="velocity-verlet">Velocity-Verlet (2nd-order Symplectic)</option>
                <option value="semi-implicit-euler">Semi-Implicit Euler (1st-order Symplectic)</option>
                <option value="explicit-euler">Explicit Euler (Non-Symplectic Drift Demo)</option>
              </select>
            </div>
          )}

          {config.experimentId === 'nbody-orbital' && (
            <>
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Gravity Multiplier</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {config.gravityMultiplier.toFixed(2)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={3.0}
                  step={0.1}
                  value={config.gravityMultiplier}
                  onChange={(e) => onUpdateConfig({ gravityMultiplier: Number(e.target.value) })}
                  className="w-full sci-slider"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Plummer Softening ε</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {config.softeningM.toFixed(2)} m
                  </span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1.0}
                  step={0.05}
                  value={config.softeningM}
                  onChange={(e) => onUpdateConfig({ softeningM: Number(e.target.value) })}
                  className="w-full sci-slider"
                />
              </div>
            </>
          )}

          {(config.experimentId === 'molecular-gas' ||
            config.experimentId === 'coupled-thermofluid') && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Target Wall / Ambient Temp</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {config.targetTemperatureK.toFixed(0)} K
                </span>
              </div>
              <input
                type="range"
                min={80}
                max={900}
                step={10}
                value={config.targetTemperatureK}
                onChange={(e) => onUpdateConfig({ targetTemperatureK: Number(e.target.value) })}
                className="w-full sci-slider"
              />
            </div>
          )}

          {config.experimentId === 'lorentz-plasma' && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Magnetic Flux Density B_y</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {config.magneticFieldT.toFixed(2)} T
                </span>
              </div>
              <input
                type="range"
                min={-4.0}
                max={4.0}
                step={0.2}
                value={config.magneticFieldT}
                onChange={(e) => onUpdateConfig({ magneticFieldT: Number(e.target.value) })}
                className="w-full sci-slider"
              />
            </div>
          )}

          {config.experimentId === 'coupled-thermofluid' && (
            <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
              <span>Show Thermo-Fluid Velocity Field</span>
              <input
                type="checkbox"
                checked={config.showFieldOverlay}
                onChange={(e) => onUpdateConfig({ showFieldOverlay: e.target.checked })}
                className="accent-cyan-400"
              />
            </label>
          )}

          <div className="space-y-1">
            <label htmlFor="quality-select" className="text-xs text-slate-400">
              Platform Quality Tier {capabilities?.isAndroid ? '(Android Detected)' : ''}
            </label>
            <select
              id="quality-select"
              value={config.quality}
              onChange={(e) => onUpdateConfig({ quality: e.target.value as QualityTier })}
              className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded text-slate-100"
            >
              <option value="high">High (2× DPR · Soft Shadows)</option>
              <option value="medium">Medium (1.5× DPR)</option>
              <option value="low">Low (Mobile Battery Saver)</option>
            </select>
          </div>
        </section>

        <hr className="border-slate-800/80" />

        {/* Scientific Model Scope & Limitations */}
        <section className="space-y-2 pb-3">
          <button
            type="button"
            onClick={() => setShowLimitations((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-medium tracking-wider uppercase text-slate-400 hover:text-slate-200"
          >
            <span>Model & Limitations</span>
            {showLimitations ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
          </button>

          {showLimitations && (
            <div className="space-y-2 text-xs text-slate-400 leading-relaxed bg-slate-950/70 border border-slate-800 rounded p-3">
              <div>
                <div className="text-slate-200 font-medium mb-0.5">Validated Model</div>
                <p>{activeExperiment.validatedModel}</p>
              </div>
              <div>
                <div className="text-amber-400 font-medium mb-0.5">Approximations & Limits</div>
                <ul className="list-disc pl-4 space-y-1">
                  {activeExperiment.approximationsAndLimits.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
