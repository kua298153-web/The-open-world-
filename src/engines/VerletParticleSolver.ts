import type { IntegratorKind, ParticleRenderBuffers } from '../core/types';
import { createSeededRng, sampleGaussian, SI_CONSTANTS } from '../core/units';

export type ParticleModelKind = 'nbody-orbital' | 'molecular-gas' | 'lorentz-plasma';

export interface ParticleSolverMetrics {
  kineticEnergyJ: number;
  potentialEnergyJ: number;
  momentumMag: number;
  totalMassKg: number;
  temperatureK: number;
  pressurePa: number;
  count: number;
}

/**
 * Symplectic Velocity-Verlet (and comparison Euler) particle dynamics engine.
 * Uses Float64Array state vectors internally for double-precision conservation.
 */
export class VerletParticleSolver {
  private count = 0;
  private model: ParticleModelKind = 'nbody-orbital';
  private integrator: IntegratorKind = 'velocity-verlet';

  // Double-precision state arrays (N * 3)
  private pos = new Float64Array(0);
  private vel = new Float64Array(0);
  private acc = new Float64Array(0);
  private nextAcc = new Float64Array(0);
  private mass = new Float64Array(0);
  private radius = new Float64Array(0);
  private charge = new Float64Array(0);

  // Reusable Float32 buffers for Three.js InstancedMesh rendering
  private renderPos = new Float32Array(0);
  private renderSpeeds = new Float32Array(0);
  private renderRadii = new Float32Array(0);
  private renderCharges = new Float32Array(0);
  private renderMasses = new Float32Array(0);

  // Physical parameters
  public gravityY = 0;
  public softeningM = 0.35;
  public gravityMultiplier = 1.0;
  public targetTemperatureK = 300;
  public magneticFieldT = 1.2;
  public boxHalfExtent = 4.5;

  // Smoothed wall impulse pressure estimator (Pa)
  private wallImpulseAccum = 0;
  private wallTimeAccum = 0;
  private smoothedPressurePa = 0;

  private lastPE = 0;

  public configure(params: {
    model: ParticleModelKind;
    count: number;
    seed: number;
    integrator: IntegratorKind;
    targetTemperatureK: number;
    magneticFieldT: number;
    softeningM: number;
    gravityMultiplier: number;
    gravityY: number;
  }): void {
    this.model = params.model;
    this.count = Math.max(0, Math.min(1800, params.count));
    this.integrator = params.integrator;
    this.targetTemperatureK = params.targetTemperatureK;
    this.magneticFieldT = params.magneticFieldT;
    this.softeningM = params.softeningM;
    this.gravityMultiplier = params.gravityMultiplier;
    this.gravityY = params.gravityY;
    this.wallImpulseAccum = 0;
    this.wallTimeAccum = 0;
    this.smoothedPressurePa = 0;

    this.allocate(this.count);
    this.initializePreset(params.seed);
    this.lastPE = this.computeForces(this.acc);
  }

  private allocate(n: number): void {
    this.pos = new Float64Array(n * 3);
    this.vel = new Float64Array(n * 3);
    this.acc = new Float64Array(n * 3);
    this.nextAcc = new Float64Array(n * 3);
    this.mass = new Float64Array(n);
    this.radius = new Float64Array(n);
    this.charge = new Float64Array(n);

    this.renderPos = new Float32Array(n * 3);
    this.renderSpeeds = new Float32Array(n);
    this.renderRadii = new Float32Array(n);
    this.renderCharges = new Float32Array(n);
    this.renderMasses = new Float32Array(n);
  }

  private initializePreset(seed: number): void {
    const n = this.count;
    if (n === 0) return;
    const rng = createSeededRng(seed);

    if (this.model === 'nbody-orbital') {
      // Index 0: Massive central star at origin
      const centralMass = 260;
      const G = SI_CONSTANTS.G_LAB_ASTRO * this.gravityMultiplier;
      this.pos[0] = 0;
      this.pos[1] = 2.6;
      this.pos[2] = 0;
      this.vel[0] = 0;
      this.vel[1] = 0;
      this.vel[2] = 0;
      this.mass[0] = centralMass;
      this.radius[0] = 0.55;
      this.charge[0] = 0;

      // Major planets + Keplerian disk bodies
      for (let i = 1; i < n; i++) {
        const i3 = i * 3;
        const isPlanet = i <= 5;
        const r = isPlanet
          ? 2.2 + i * 1.45
          : 2.0 + Math.pow(rng(), 0.75) * 9.5;
        const theta = rng() * Math.PI * 2;
        const inclination = isPlanet ? (rng() - 0.5) * 0.08 : (rng() - 0.5) * 0.25;

        const x = r * Math.cos(theta);
        const z = r * Math.sin(theta);
        const y = 2.6 + r * Math.sin(inclination);

        // Circular Keplerian speed v = sqrt(G * M / sqrt(r^2 + eps^2))
        const vCirc = Math.sqrt(
          (G * centralMass) / Math.sqrt(r * r + this.softeningM * this.softeningM),
        );
        const eccentricityPerturb = isPlanet ? 0.98 + rng() * 0.04 : 0.88 + rng() * 0.22;
        const v = vCirc * eccentricityPerturb;

        this.pos[i3] = x;
        this.pos[i3 + 1] = y;
        this.pos[i3 + 2] = z;

        // Tangent velocity in XZ plane
        this.vel[i3] = -Math.sin(theta) * v;
        this.vel[i3 + 1] = (rng() - 0.5) * 0.12 * v;
        this.vel[i3 + 2] = Math.cos(theta) * v;

        this.mass[i] = isPlanet ? 1.8 + rng() * 4.2 : 0.04 + rng() * 0.15;
        this.radius[i] = isPlanet ? 0.18 + this.mass[i] * 0.025 : 0.065 + rng() * 0.035;
        this.charge[i] = 0;
      }

      // Zero center-of-mass momentum so system doesn't drift off stage
      let px = 0;
      let py = 0;
      let pz = 0;
      let totalM = 0;
      for (let i = 0; i < n; i++) {
        const i3 = i * 3;
        px += this.mass[i] * this.vel[i3];
        py += this.mass[i] * this.vel[i3 + 1];
        pz += this.mass[i] * this.vel[i3 + 2];
        totalM += this.mass[i];
      }
      const vxCm = px / totalM;
      const vyCm = py / totalM;
      const vzCm = pz / totalM;
      for (let i = 0; i < n; i++) {
        const i3 = i * 3;
        this.vel[i3] -= vxCm;
        this.vel[i3 + 1] -= vyCm;
        this.vel[i3 + 2] -= vzCm;
      }
    } else if (this.model === 'molecular-gas') {
      // Cubic gas chamber centered at (0, 3.0, 0) with halfExtent = 2.8m
      this.boxHalfExtent = 2.8;
      const sigmaV = Math.sqrt(
        (SI_CONSTANTS.K_MESO_GAS * this.targetTemperatureK) / 1.0,
      );
      const gridSide = Math.ceil(Math.cbrt(n));
      const spacing = (this.boxHalfExtent * 1.75) / Math.max(1, gridSide);
      const start = -this.boxHalfExtent * 0.875;

      for (let i = 0; i < n; i++) {
        const i3 = i * 3;
        const ix = i % gridSide;
        const iy = Math.floor(i / gridSide) % gridSide;
        const iz = Math.floor(i / (gridSide * gridSide));

        this.pos[i3] = start + (ix + 0.5) * spacing + (rng() - 0.5) * spacing * 0.2;
        this.pos[i3 + 1] = 3.0 + start + (iy + 0.5) * spacing + (rng() - 0.5) * spacing * 0.2;
        this.pos[i3 + 2] = start + (iz + 0.5) * spacing + (rng() - 0.5) * spacing * 0.2;

        // Maxwell-Boltzmann velocity distribution
        this.vel[i3] = sampleGaussian(rng) * sigmaV;
        this.vel[i3 + 1] = sampleGaussian(rng) * sigmaV;
        this.vel[i3 + 2] = sampleGaussian(rng) * sigmaV;

        this.mass[i] = 1.0;
        this.radius[i] = 0.085;
        this.charge[i] = 0;
      }
    } else {
      // lorentz-plasma: Penning / magnetic bottle trap centered at (0, 3.0, 0)
      this.boxHalfExtent = 4.2;
      for (let i = 0; i < n; i++) {
        const i3 = i * 3;
        const r = 0.4 + rng() * 2.6;
        const theta = rng() * Math.PI * 2;
        const y = 3.0 + (rng() - 0.5) * 2.4;

        this.pos[i3] = r * Math.cos(theta);
        this.pos[i3 + 1] = y;
        this.pos[i3 + 2] = r * Math.sin(theta);

        const speed = 1.8 + rng() * 2.8;
        this.vel[i3] = -Math.sin(theta) * speed + (rng() - 0.5) * 0.6;
        this.vel[i3 + 1] = (rng() - 0.5) * 1.4;
        this.vel[i3 + 2] = Math.cos(theta) * speed + (rng() - 0.5) * 0.6;

        this.mass[i] = 0.6;
        this.radius[i] = 0.075;
        // Alternate positive ions (+1) and electrons (-1)
        this.charge[i] = i % 2 === 0 ? 1.0 : -1.0;
      }
    }
  }

  public setIntegrator(integrator: IntegratorKind): void {
    this.integrator = integrator;
  }

  /**
   * Computes pairwise & field forces into `outAcc` and returns total potential energy U.
   */
  private computeForces(outAcc: Float64Array): number {
    const n = this.count;
    outAcc.fill(0);
    if (n === 0) return 0;

    let potentialEnergy = 0;

    if (this.model === 'nbody-orbital') {
      const G = SI_CONSTANTS.G_LAB_ASTRO * this.gravityMultiplier;
      const epsSq = this.softeningM * this.softeningM;

      for (let i = 0; i < n; i++) {
        const i3 = i * 3;
        const xi = this.pos[i3];
        const yi = this.pos[i3 + 1];
        const zi = this.pos[i3 + 2];
        const mi = this.mass[i];

        for (let j = i + 1; j < n; j++) {
          const j3 = j * 3;
          const dx = this.pos[j3] - xi;
          const dy = this.pos[j3 + 1] - yi;
          const dz = this.pos[j3 + 2] - zi;
          const rSq = dx * dx + dy * dy + dz * dz + epsSq;
          const invR = 1 / Math.sqrt(rSq);
          const invR3 = invR * invR * invR;
          const gFactor = G * invR3;

          const mj = this.mass[j];
          const fi = gFactor * mj;
          const fj = gFactor * mi;

          outAcc[i3] += dx * fi;
          outAcc[i3 + 1] += dy * fi;
          outAcc[i3 + 2] += dz * fi;

          outAcc[j3] -= dx * fj;
          outAcc[j3 + 1] -= dy * fj;
          outAcc[j3 + 2] -= dz * fj;

          potentialEnergy -= G * mi * mj * invR;
        }
      }
    } else if (this.model === 'molecular-gas') {
      // Truncated & shifted Lennard-Jones 12-6 potential + downward gravity
      const sigma = 0.20;
      const epsilon = 0.035;
      const rCut = 2.5 * sigma;
      const rCutSq = rCut * rCut;
      const minRSq = (0.85 * sigma) * (0.85 * sigma);
      const sigma6 = Math.pow(sigma, 6);
      const sigma12 = sigma6 * sigma6;

      // Shift value at rCut
      const invRc2 = 1 / rCutSq;
      const invRc6 = invRc2 * invRc2 * invRc2;
      const vShift = 4 * epsilon * (sigma12 * invRc6 * invRc6 - sigma6 * invRc6);

      for (let i = 0; i < n; i++) {
        const i3 = i * 3;
        const xi = this.pos[i3];
        const yi = this.pos[i3 + 1];
        const zi = this.pos[i3 + 2];
        const mi = this.mass[i];

        // Optional uniform gravity in chamber
        outAcc[i3 + 1] -= this.gravityY * 0.15;
        potentialEnergy += mi * this.gravityY * 0.15 * Math.max(0, yi - (3.0 - this.boxHalfExtent));

        for (let j = i + 1; j < n; j++) {
          const j3 = j * 3;
          const dx = xi - this.pos[j3];
          const dy = yi - this.pos[j3 + 1];
          const dz = zi - this.pos[j3 + 2];
          let rSq = dx * dx + dy * dy + dz * dz;
          if (rSq >= rCutSq) continue;
          if (rSq < minRSq) rSq = minRSq;

          const invR2 = 1 / rSq;
          const invR6 = invR2 * invR2 * invR2;
          const fOverR = 24 * epsilon * invR2 * (2 * sigma12 * invR6 * invR6 - sigma6 * invR6);

          const fx = dx * fOverR;
          const fy = dy * fOverR;
          const fz = dz * fOverR;

          outAcc[i3] += fx / mi;
          outAcc[i3 + 1] += fy / mi;
          outAcc[i3 + 2] += fz / mi;

          const mj = this.mass[j];
          outAcc[j3] -= fx / mj;
          outAcc[j3 + 1] -= fy / mj;
          outAcc[j3 + 2] -= fz / mj;

          potentialEnergy += 4 * epsilon * (sigma12 * invR6 * invR6 - sigma6 * invR6) - vShift;
        }
      }
    } else {
      // lorentz-plasma: Coulomb repulsion + harmonic confinement trap + Lorentz q(v x B)
      const kC = SI_CONSTANTS.K_COULOMB_CHAMBER * 0.04;
      const epsSq = 0.06;
      const kTrap = 1.6;
      const B = this.magneticFieldT;

      for (let i = 0; i < n; i++) {
        const i3 = i * 3;
        const xi = this.pos[i3];
        const yi = this.pos[i3 + 1] - 3.0;
        const zi = this.pos[i3 + 2];
        const mi = this.mass[i];
        const qi = this.charge[i];

        // Magnetic bottle harmonic restoring force + Lorentz force B = (0, B, 0)
        outAcc[i3] += (-kTrap * xi + qi * (-this.vel[i3 + 2] * B)) / mi;
        outAcc[i3 + 1] += (-kTrap * 1.4 * yi) / mi;
        outAcc[i3 + 2] += (-kTrap * zi + qi * (this.vel[i3] * B)) / mi;
        potentialEnergy += 0.5 * kTrap * (xi * xi + 1.4 * yi * yi + zi * zi);

        for (let j = i + 1; j < n; j++) {
          const j3 = j * 3;
          const dx = xi - this.pos[j3];
          const dy = this.pos[i3 + 1] - this.pos[j3 + 1];
          const dz = zi - this.pos[j3 + 2];
          const rSq = dx * dx + dy * dy + dz * dz + epsSq;
          const invR = 1 / Math.sqrt(rSq);
          const invR3 = invR * invR * invR;
          const qProd = kC * qi * this.charge[j];
          const fScale = qProd * invR3;

          outAcc[i3] += (dx * fScale) / mi;
          outAcc[i3 + 1] += (dy * fScale) / mi;
          outAcc[i3 + 2] += (dz * fScale) / mi;

          const mj = this.mass[j];
          outAcc[j3] -= (dx * fScale) / mj;
          outAcc[j3 + 1] -= (dy * fScale) / mj;
          outAcc[j3 + 2] -= (dz * fScale) / mj;

          potentialEnergy += qProd * invR;
        }
      }
    }

    return potentialEnergy;
  }

  private applyChamberBoundary(dt: number): void {
    if (this.model !== 'molecular-gas') return;
    const n = this.count;
    const L = this.boxHalfExtent;
    const yMin = 3.0 - L;
    const yMax = 3.0 + L;
    // Thermalize wall restitution toward targetTemperatureK slowly
    const targetV = Math.sqrt((3 * SI_CONSTANTS.K_MESO_GAS * this.targetTemperatureK) / 1.0);

    let impulse = 0;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const m = this.mass[i];

      const bounce = (val: number, minB: number, maxB: number, velIdx: number): number => {
        if (val < minB) {
          const vn = Math.abs(this.vel[velIdx]);
          impulse += 2 * m * vn;
          const blended = 0.85 * vn + 0.15 * (targetV / 1.732);
          this.vel[velIdx] = blended;
          return minB + (minB - val);
        }
        if (val > maxB) {
          const vn = Math.abs(this.vel[velIdx]);
          impulse += 2 * m * vn;
          const blended = 0.85 * vn + 0.15 * (targetV / 1.732);
          this.vel[velIdx] = -blended;
          return maxB - (val - maxB);
        }
        return val;
      };

      this.pos[i3] = bounce(this.pos[i3], -L, L, i3);
      this.pos[i3 + 1] = bounce(this.pos[i3 + 1], yMin, yMax, i3 + 1);
      this.pos[i3 + 2] = bounce(this.pos[i3 + 2], -L, L, i3 + 2);
    }

    this.wallImpulseAccum += impulse;
    this.wallTimeAccum += dt;
    if (this.wallTimeAccum >= 0.25) {
      const area = 6 * Math.pow(2 * L, 2);
      const instantP = this.wallImpulseAccum / (area * this.wallTimeAccum);
      this.smoothedPressurePa =
        this.smoothedPressurePa === 0 ? instantP : this.smoothedPressurePa * 0.65 + instantP * 0.35;
      this.wallImpulseAccum = 0;
      this.wallTimeAccum = 0;
    }
  }

  public step(dt: number): void {
    const n = this.count;
    if (n === 0) return;
    const len = n * 3;

    if (this.integrator === 'velocity-verlet') {
      // x(t + dt) = x(t) + v(t)*dt + 0.5*a(t)*dt^2
      const halfDtSq = 0.5 * dt * dt;
      for (let k = 0; k < len; k++) {
        this.pos[k] += this.vel[k] * dt + this.acc[k] * halfDtSq;
      }
      this.applyChamberBoundary(dt);
      this.lastPE = this.computeForces(this.nextAcc);
      const halfDt = 0.5 * dt;
      for (let k = 0; k < len; k++) {
        this.vel[k] += (this.acc[k] + this.nextAcc[k]) * halfDt;
        this.acc[k] = this.nextAcc[k];
      }
    } else if (this.integrator === 'semi-implicit-euler') {
      this.lastPE = this.computeForces(this.acc);
      for (let k = 0; k < len; k++) {
        this.vel[k] += this.acc[k] * dt;
        this.pos[k] += this.vel[k] * dt;
      }
      this.applyChamberBoundary(dt);
    } else {
      // explicit-euler (deliberately non-symplectic for numerical drift demonstration)
      this.lastPE = this.computeForces(this.acc);
      for (let k = 0; k < len; k++) {
        this.pos[k] += this.vel[k] * dt;
        this.vel[k] += this.acc[k] * dt;
      }
      this.applyChamberBoundary(dt);
    }
  }

  public getMetrics(): ParticleSolverMetrics {
    const n = this.count;
    if (n === 0) {
      return {
        kineticEnergyJ: 0,
        potentialEnergyJ: 0,
        momentumMag: 0,
        totalMassKg: 0,
        temperatureK: 0,
        pressurePa: 0,
        count: 0,
      };
    }

    let ke = 0;
    let px = 0;
    let py = 0;
    let pz = 0;
    let totalM = 0;

    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const m = this.mass[i];
      const vx = this.vel[i3];
      const vy = this.vel[i3 + 1];
      const vz = this.vel[i3 + 2];
      ke += 0.5 * m * (vx * vx + vy * vy + vz * vz);
      px += m * vx;
      py += m * vy;
      pz += m * vz;
      totalM += m;
    }

    // Kinetic temperature T = 2 <KE> / (3 k_meso)
    const meanKE = ke / n;
    const temperatureK =
      this.model === 'molecular-gas'
        ? (2 * meanKE) / (3 * SI_CONSTANTS.K_MESO_GAS)
        : 0;

    return {
      kineticEnergyJ: ke,
      potentialEnergyJ: this.lastPE,
      momentumMag: Math.sqrt(px * px + py * py + pz * pz),
      totalMassKg: totalM,
      temperatureK,
      pressurePa: this.model === 'molecular-gas' ? this.smoothedPressurePa : 0,
      count: n,
    };
  }

  public getRenderBuffers(): ParticleRenderBuffers {
    const n = this.count;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      this.renderPos[i3] = this.pos[i3];
      this.renderPos[i3 + 1] = this.pos[i3 + 1];
      this.renderPos[i3 + 2] = this.pos[i3 + 2];
      const vx = this.vel[i3];
      const vy = this.vel[i3 + 1];
      const vz = this.vel[i3 + 2];
      this.renderSpeeds[i] = Math.sqrt(vx * vx + vy * vy + vz * vz);
      this.renderRadii[i] = this.radius[i];
      this.renderCharges[i] = this.charge[i];
      this.renderMasses[i] = this.mass[i];
    }

    return {
      count: n,
      positions: this.renderPos,
      speeds: this.renderSpeeds,
      radii: this.renderRadii,
      charges: this.renderCharges,
      masses: this.renderMasses,
    };
  }
}
