import type { MaterialId } from './units';

export type OwnerEngine = 'rapier' | 'particle-verlet' | 'fluid-grid';

export type ExperimentId =
  | 'rigid-mechanics'
  | 'nbody-orbital'
  | 'molecular-gas'
  | 'lorentz-plasma'
  | 'coupled-thermofluid';

export type IntegratorKind = 'velocity-verlet' | 'semi-implicit-euler' | 'explicit-euler';

export type QualityTier = 'low' | 'medium' | 'high';

export type RigidShapeKind = 'sphere' | 'box' | 'cylinder';

export interface RigidBodySnapshot {
  id: string;
  label: string;
  ownerEngine: 'rapier';
  shape: RigidShapeKind;
  material: MaterialId;
  dimensions: [number, number, number]; // sphere: [r,r,r], box: [hx,hy,hz], cyl: [r, halfH, r]
  mass: number; // kg
  volume: number; // m^3
  density: number; // kg/m^3
  temperatureK: number; // K
  position: [number, number, number]; // m
  quaternion: [number, number, number, number]; // x,y,z,w
  linearVelocity: [number, number, number]; // m/s
  angularVelocity: [number, number, number]; // rad/s
  kineticEnergy: number; // J
  potentialEnergy: number; // J
  momentumMag: number; // kg*m/s
}

export interface ParticleRenderBuffers {
  count: number;
  positions: Float32Array; // length = count * 3
  speeds: Float32Array; // length = count
  radii: Float32Array; // length = count
  charges: Float32Array; // length = count
  masses: Float32Array; // length = count
}

export interface TelemetrySample {
  /** Simulation time in seconds */
  simTimeS: number;
  /** Total kinetic energy in Joules (or scaled lab units noted per model) */
  kineticEnergyJ: number;
  /** Total potential energy in Joules */
  potentialEnergyJ: number;
  /** Total mechanical energy E = K + U */
  totalEnergyJ: number;
  /** Baseline initial total energy E0 */
  baselineEnergyJ: number;
  /** Relative energy conservation error |E - E0| / max(|E0|, eps) in % */
  energyDriftPct: number;
  /** Magnitude of total linear momentum vector |sum(m_i v_i)| */
  momentumMag: number;
  /** Total active mass in kg */
  totalMassKg: number;
  /** Mean kinetic temperature in Kelvin */
  temperatureK: number;
  /** Instantaneous pressure estimate in Pa */
  pressurePa: number;
  /** Active rigid body count */
  rigidBodyCount: number;
  /** Active particle / N-body count */
  particleCount: number;
  /** Last physics step execution wall time in ms */
  stepComputeMs: number;
  /** Effective solver status */
  stabilityStatus: 'nominal' | 'drifting' | 'diverged';
}

export interface SimulationConfig {
  experimentId: ExperimentId;
  seed: number;
  /** Fixed simulation timestep in seconds (e.g. 1/120) */
  fixedDt: number;
  /** Time multiplier [0.1, 4.0] */
  timeScale: number;
  /** Uniform Earth-axis gravity magnitude in m/s^2 (used in rigid & thermofluid labs) */
  gravityY: number;
  /** Pairwise particle integrator */
  integrator: IntegratorKind;
  /** Chamber target wall temperature in Kelvin */
  targetTemperatureK: number;
  /** Uniform Z-axis magnetic flux density in Tesla (for Lorentz plasma) */
  magneticFieldT: number;
  /** Softening length epsilon in meters for 1/r^2 N-body gravity */
  softeningM: number;
  /** Pairwise interaction scale / G multiplier */
  gravityMultiplier: number;
  /** Particle count for particle/gas/plasma presets */
  particleCount: number;
  /** Graphics & solver fidelity tier */
  quality: QualityTier;
  /** Toggle velocity vectors / field visualization */
  showFieldOverlay: boolean;
  /** Enable Rapier CCD */
  enableCcd: boolean;
}

export interface ExperimentDescriptor {
  id: ExperimentId;
  name: string;
  subtitle: string;
  primaryEngine: OwnerEngine;
  secondaryEngine?: OwnerEngine;
  validatedModel: string;
  approximationsAndLimits: string[];
  energyUnitLabel: string;
  defaults: Partial<SimulationConfig>;
}

export interface RuntimeCapabilities {
  webgpuAvailable: boolean;
  webgpuAdapterName: string | null;
  webgl2Available: boolean;
  gpuRenderer: string;
  isSoftwareGl: boolean;
  workerSupported: boolean;
  isTouchDevice: boolean;
  isAndroid: boolean;
  hardwareConcurrency: number;
}
