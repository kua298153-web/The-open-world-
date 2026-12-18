import { DEFAULT_SIMULATION_CONFIG, EXPERIMENT_CATALOG } from './experiments';
import { SimulationClock } from './SimulationClock';
import type {
  ExperimentId,
  ParticleRenderBuffers,
  RigidBodySnapshot,
  RigidShapeKind,
  SimulationConfig,
  TelemetrySample,
} from './types';
import { createSeededRng, type MaterialId } from './units';
import { RapierRigidAdapter } from '../engines/RapierRigidAdapter';
import { ThermalFluidField } from '../engines/ThermalFluidField';
import { VerletParticleSolver } from '../engines/VerletParticleSolver';

/**
 * Single authoritative simulation coordinator.
 * Guarantees one shared clock, consistent SI units, and strict state ownership:
 * Rapier owns rigid bodies; VerletParticleSolver owns particles; ThermalFluidField owns fluid grid.
 */
export class SimulationCoordinator {
  public readonly clock: SimulationClock;
  public readonly rapier = new RapierRigidAdapter();
  public readonly particles = new VerletParticleSolver();
  public readonly fluid = new ThermalFluidField(64, 20);

  private config: SimulationConfig = { ...DEFAULT_SIMULATION_CONFIG };
  private initialized = false;
  private isPaused = false;
  private baselineEnergyJ: number | null = null;
  private history: TelemetrySample[] = [];
  private maxHistory = 240;
  private lastSampleTime = -1;
  private lastStepMs = 0;

  constructor() {
    this.clock = new SimulationClock(this.config.fixedDt, this.config.timeScale, 8);
  }

  public getConfig(): SimulationConfig {
    return { ...this.config };
  }

  public getPaused(): boolean {
    return this.isPaused;
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
  }

  public getHistory(): TelemetrySample[] {
    return this.history;
  }

  public async loadExperiment(
    experimentId: ExperimentId,
    overrides?: Partial<SimulationConfig>,
  ): Promise<void> {
    const desc = EXPERIMENT_CATALOG[experimentId];
    this.config = {
      ...this.config,
      ...desc.defaults,
      ...overrides,
      experimentId,
    };

    // Scale particle counts down slightly on low quality tier for Android responsiveness
    if (this.config.quality === 'low' && this.config.particleCount > 160) {
      this.config.particleCount = 160;
    }

    this.clock.fixedDt = this.config.fixedDt;
    this.clock.timeScale = this.config.timeScale;
    this.clock.reset();
    this.history = [];
    this.baselineEnergyJ = null;
    this.lastSampleTime = -1;

    await this.rapier.init(this.config.gravityY);
    this.fluid.reset(this.config.targetTemperatureK);

    const rng = createSeededRng(this.config.seed);

    if (experimentId === 'rigid-mechanics') {
      this.rapier.buildLabArena({ halfExtent: 10, withWalls: true, withRamp: true });
      this.particles.configure({
        model: 'nbody-orbital',
        count: 0,
        seed: this.config.seed,
        integrator: this.config.integrator,
        targetTemperatureK: this.config.targetTemperatureK,
        magneticFieldT: this.config.magneticFieldT,
        softeningM: this.config.softeningM,
        gravityMultiplier: this.config.gravityMultiplier,
        gravityY: this.config.gravityY,
      });

      // Spawn calibrated multi-material spheres on the inclined chute + target stack
      this.rapier.spawnBody({
        label: 'Steel Calibration Sphere',
        shape: 'sphere',
        material: 'steel',
        dimensions: [0.42, 0.42, 0.42],
        position: [-5.6, 3.85, 0],
        linearVelocity: [1.8, 0, 0],
        enableCcd: this.config.enableCcd,
      });
      this.rapier.spawnBody({
        label: 'Gold Reference Sphere',
        shape: 'sphere',
        material: 'gold',
        dimensions: [0.34, 0.34, 0.34],
        position: [-4.1, 3.25, 0.45],
        linearVelocity: [0.6, 0, 0],
        enableCcd: this.config.enableCcd,
      });

      const stackMaterials: MaterialId[] = ['aluminum', 'oak', 'titanium', 'ice'];
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 2; col++) {
          const mat = stackMaterials[(row * 2 + col) % stackMaterials.length];
          this.rapier.spawnBody({
            label: `${mat.toUpperCase()} Test Block ${row}-${col}`,
            shape: 'box',
            material: mat,
            dimensions: [0.42, 0.42, 0.42],
            position: [1.8 + col * 1.15, 0.44 + row * 0.92, (rng() - 0.5) * 0.4],
            enableCcd: this.config.enableCcd,
          });
        }
      }
      this.rapier.spawnBody({
        label: 'Titanium Cylinder Rotor',
        shape: 'cylinder',
        material: 'titanium',
        dimensions: [0.44, 0.55, 0.44],
        position: [0.2, 3.2, -1.6],
        angularVelocity: [0, 8.0, 1.5],
        enableCcd: this.config.enableCcd,
      });
    } else if (experimentId === 'nbody-orbital') {
      this.particles.configure({
        model: 'nbody-orbital',
        count: this.config.particleCount,
        seed: this.config.seed,
        integrator: this.config.integrator,
        targetTemperatureK: this.config.targetTemperatureK,
        magneticFieldT: this.config.magneticFieldT,
        softeningM: this.config.softeningM,
        gravityMultiplier: this.config.gravityMultiplier,
        gravityY: 0,
      });
    } else if (experimentId === 'molecular-gas') {
      this.particles.configure({
        model: 'molecular-gas',
        count: this.config.particleCount,
        seed: this.config.seed,
        integrator: this.config.integrator,
        targetTemperatureK: this.config.targetTemperatureK,
        magneticFieldT: this.config.magneticFieldT,
        softeningM: this.config.softeningM,
        gravityMultiplier: this.config.gravityMultiplier,
        gravityY: this.config.gravityY,
      });
    } else if (experimentId === 'lorentz-plasma') {
      this.particles.configure({
        model: 'lorentz-plasma',
        count: this.config.particleCount,
        seed: this.config.seed,
        integrator: this.config.integrator,
        targetTemperatureK: this.config.targetTemperatureK,
        magneticFieldT: this.config.magneticFieldT,
        softeningM: this.config.softeningM,
        gravityMultiplier: this.config.gravityMultiplier,
        gravityY: 0,
      });
    } else if (experimentId === 'coupled-thermofluid') {
      this.rapier.buildLabArena({ halfExtent: 9.5, withWalls: true, withRamp: false });
      this.particles.configure({
        model: 'nbody-orbital',
        count: 0,
        seed: this.config.seed,
        integrator: this.config.integrator,
        targetTemperatureK: this.config.targetTemperatureK,
        magneticFieldT: this.config.magneticFieldT,
        softeningM: this.config.softeningM,
        gravityMultiplier: this.config.gravityMultiplier,
        gravityY: this.config.gravityY,
      });

      const mats: MaterialId[] = ['aluminum', 'oak', 'ice', 'titanium'];
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2;
        const r = 2.6;
        this.rapier.spawnBody({
          label: `Hydro-Probe ${i + 1}`,
          shape: i % 2 === 0 ? 'sphere' : 'cylinder',
          material: mats[i % mats.length],
          dimensions: [0.42, 0.35, 0.42],
          position: [r * Math.cos(angle), 0.75 + (i % 2) * 0.4, r * Math.sin(angle)],
          linearVelocity: [-Math.sin(angle) * 3.2, 0, Math.cos(angle) * 3.2],
          temperatureK: 290 + i * 28,
          enableCcd: true,
        });
      }
    }

    this.initialized = true;
    const initialSample = this.measureTelemetry();
    this.baselineEnergyJ = initialSample.totalEnergyJ;
    initialSample.baselineEnergyJ = initialSample.totalEnergyJ;
    initialSample.energyDriftPct = 0;
    this.history.push(initialSample);
    this.lastSampleTime = 0;
  }

  public updateConfig(patch: Partial<SimulationConfig>): void {
    const prev = this.config;
    this.config = { ...this.config, ...patch };
    this.clock.fixedDt = this.config.fixedDt;
    this.clock.timeScale = this.config.timeScale;

    if (patch.gravityY !== undefined && patch.gravityY !== prev.gravityY) {
      this.rapier.setGravity(this.config.gravityY);
      this.particles.gravityY = this.config.gravityY;
    }
    if (patch.integrator !== undefined) {
      this.particles.setIntegrator(this.config.integrator);
    }
    if (patch.targetTemperatureK !== undefined) {
      this.particles.targetTemperatureK = this.config.targetTemperatureK;
      this.fluid.ambientTempK = this.config.targetTemperatureK;
    }
    if (patch.magneticFieldT !== undefined) {
      this.particles.magneticFieldT = this.config.magneticFieldT;
    }
    if (patch.softeningM !== undefined) {
      this.particles.softeningM = this.config.softeningM;
    }
    if (patch.gravityMultiplier !== undefined) {
      this.particles.gravityMultiplier = this.config.gravityMultiplier;
    }
  }

  public spawnRigidObject(params: {
    shape: RigidShapeKind;
    material: MaterialId;
    radiusOrHalf: number;
    position: [number, number, number];
    velocity?: [number, number, number];
  }): string | null {
    if (!this.initialized) return null;
    const r = params.radiusOrHalf;
    return this.rapier.spawnBody({
      shape: params.shape,
      material: params.material,
      dimensions: [r, r, r],
      position: params.position,
      linearVelocity: params.velocity ?? [0, 0, 0],
      enableCcd: this.config.enableCcd,
    });
  }

  public applyRigidImpulse(id: string, impulse: [number, number, number]): void {
    this.rapier.applyImpulse(id, impulse);
  }

  public tick(wallDeltaSec: number): void {
    if (!this.initialized || this.isPaused) return;
    const t0 = performance.now();
    this.clock.advance(wallDeltaSec, (dt) => {
      this.executePhysicsStep(dt);
    });
    this.lastStepMs = performance.now() - t0;
    this.recordTelemetryIfDue();
  }

  public stepSingle(): void {
    if (!this.initialized) return;
    const t0 = performance.now();
    this.clock.stepOnce((dt) => {
      this.executePhysicsStep(dt);
    });
    this.lastStepMs = performance.now() - t0;
    this.recordTelemetryIfDue(true);
  }

  private executePhysicsStep(dt: number): void {
    const exp = this.config.experimentId;

    if (exp === 'rigid-mechanics') {
      this.rapier.step(dt);
    } else if (
      exp === 'nbody-orbital' ||
      exp === 'molecular-gas' ||
      exp === 'lorentz-plasma'
    ) {
      this.particles.step(dt);
    } else if (exp === 'coupled-thermofluid') {
      // Strict ownership adapter:
      // 1. Read Rapier body positions/velocities -> inject wake momentum & heat into fluid field
      const snapshots = this.rapier.getSnapshots();
      for (const body of snapshots) {
        if (body.position[1] < 1.35) {
          this.fluid.injectWake(
            body.position[0],
            body.position[2],
            body.linearVelocity[0],
            body.linearVelocity[2],
            body.temperatureK,
          );
        }
      }

      // 2. Advance fluid field independently
      this.fluid.step(dt);

      // 3. Apply hydrodynamic drag impulse + conductive thermal exchange back to Rapier bodies
      for (const body of snapshots) {
        if (body.position[1] < 1.35) {
          const sample = this.fluid.sampleAtWorld(body.position[0], body.position[2]);
          const relVx = sample.vx - body.linearVelocity[0];
          const relVz = sample.vz - body.linearVelocity[2];
          const dragCoeff = 2.4;
          const jx = relVx * dragCoeff * dt * Math.min(body.mass, 400);
          const jz = relVz * dragCoeff * dt * Math.min(body.mass, 400);
          this.rapier.applyImpulse(body.id, [jx, 0, jz]);

          // Simple Newtonian cooling/heating toward local fluid temperature
          const dT = (sample.tempK - body.temperatureK) * 0.8 * dt;
          this.rapier.setBodyTemperature(body.id, body.temperatureK + dT);
        }
      }

      // 4. Advance Rapier rigid-body solver
      this.rapier.step(dt);
    }
  }

  private recordTelemetryIfDue(force = false): void {
    const t = this.clock.simTime;
    if (!force && t - this.lastSampleTime < 0.08) return;
    this.lastSampleTime = t;
    const sample = this.measureTelemetry();
    this.history.push(sample);
    if (this.history.length > this.maxHistory) {
      this.history.shift();
    }
  }

  public measureTelemetry(): TelemetrySample {
    const rigid = this.rapier.getSnapshots();
    const pMetrics = this.particles.getMetrics();

    let ke = pMetrics.kineticEnergyJ;
    let pe = pMetrics.potentialEnergyJ;
    let totalM = pMetrics.totalMassKg;
    let px = 0;
    let py = 0;
    let pz = 0;

    for (const b of rigid) {
      ke += b.kineticEnergy;
      pe += b.potentialEnergy;
      totalM += b.mass;
      px += b.mass * b.linearVelocity[0];
      py += b.mass * b.linearVelocity[1];
      pz += b.mass * b.linearVelocity[2];
    }

    const totalEnergyJ = ke + pe;
    if (this.baselineEnergyJ === null) {
      this.baselineEnergyJ = totalEnergyJ;
    }

    const denom = Math.max(Math.abs(this.baselineEnergyJ), 1e-6);
    const energyDriftPct = ((totalEnergyJ - this.baselineEnergyJ) / denom) * 100;

    const absDrift = Math.abs(energyDriftPct);
    const isConservativeSystem = this.config.experimentId === 'nbody-orbital';
    let stabilityStatus: TelemetrySample['stabilityStatus'] = 'nominal';
    if (!Number.isFinite(totalEnergyJ) || !Number.isFinite(ke) || !Number.isFinite(pe)) {
      stabilityStatus = 'diverged';
    } else if (isConservativeSystem) {
      stabilityStatus = absDrift > 35 ? 'diverged' : absDrift > 5 ? 'drifting' : 'nominal';
    } else if (energyDriftPct > 250) {
      // Dissipative / thermostatted systems may lose mechanical energy via friction/drag,
      // but unbounded positive energy explosion indicates numerical instability.
      stabilityStatus = 'diverged';
    }

    const momentumMag = pMetrics.count > 0 ? pMetrics.momentumMag : Math.hypot(px, py, pz);

    const temperatureK =
      this.config.experimentId === 'molecular-gas'
        ? pMetrics.temperatureK
        : this.config.experimentId === 'coupled-thermofluid'
          ? this.fluid.getAverageTempK()
          : 293.15;

    return {
      simTimeS: this.clock.simTime,
      kineticEnergyJ: ke,
      potentialEnergyJ: pe,
      totalEnergyJ,
      baselineEnergyJ: this.baselineEnergyJ,
      energyDriftPct,
      momentumMag,
      totalMassKg: totalM,
      temperatureK,
      pressurePa: pMetrics.pressurePa,
      rigidBodyCount: rigid.length,
      particleCount: pMetrics.count,
      stepComputeMs: this.lastStepMs,
      stabilityStatus,
    };
  }

  public getRigidSnapshots(): RigidBodySnapshot[] {
    return this.rapier.getSnapshots();
  }

  public getParticleBuffers(): ParticleRenderBuffers {
    return this.particles.getRenderBuffers();
  }

  public exportJson(): string {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        coordinateSystem: 'Right-handed Cartesian (+X right, +Y up, +Z toward viewer)',
        units: 'SI (m, kg, s, K, Pa, N, J, T)',
        config: this.config,
        latestTelemetry: this.measureTelemetry(),
        rigidBodies: this.getRigidSnapshots(),
        telemetryHistory: this.history,
      },
      null,
      2,
    );
  }

  public exportCsv(): string {
    const header = [
      'simTimeS',
      'kineticEnergyJ',
      'potentialEnergyJ',
      'totalEnergyJ',
      'energyDriftPct',
      'momentumMag',
      'temperatureK',
      'pressurePa',
      'stepComputeMs',
    ].join(',');
    const rows = this.history.map((s) =>
      [
        s.simTimeS.toFixed(4),
        s.kineticEnergyJ.toFixed(6),
        s.potentialEnergyJ.toFixed(6),
        s.totalEnergyJ.toFixed(6),
        s.energyDriftPct.toFixed(4),
        s.momentumMag.toFixed(6),
        s.temperatureK.toFixed(3),
        s.pressurePa.toFixed(4),
        s.stepComputeMs.toFixed(3),
      ].join(','),
    );
    return [header, ...rows].join('\n');
  }

  public dispose(): void {
    this.rapier.dispose();
  }
}
