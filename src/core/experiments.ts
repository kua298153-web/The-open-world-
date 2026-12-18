import type { ExperimentDescriptor, ExperimentId, SimulationConfig } from './types';

export const EXPERIMENT_CATALOG: Record<ExperimentId, ExperimentDescriptor> = {
  'rigid-mechanics': {
    id: 'rigid-mechanics',
    name: 'Rigid-Body Mechanics & Impact Lab',
    subtitle: 'Rapier3D WASM PGS Impulse Solver · Inclined Chute & Multi-Material Collisions',
    primaryEngine: 'rapier',
    validatedModel:
      '3D Newton-Euler rigid-body dynamics solved via Rapier3D sequential impulse PGS with Coulomb friction, restitution, and optional Continuous Collision Detection (CCD). Masses computed from exact SI volume × material density.',
    approximationsAndLimits: [
      'Rigid-body contact uses discrete penalty/Baumgarte stabilization; slight restitution energy gain or loss (~0.5–3%) occurs at grazing impacts.',
      'Objects are perfectly rigid (zero elastic strain deformation or acoustic energy radiation).',
    ],
    energyUnitLabel: 'J (SI)',
    defaults: {
      fixedDt: 1 / 120,
      gravityY: 9.80665,
      integrator: 'velocity-verlet',
      particleCount: 0,
      enableCcd: true,
    },
  },
  'nbody-orbital': {
    id: 'nbody-orbital',
    name: 'Keplerian N-Body Orbital System',
    subtitle: 'Symplectic Velocity-Verlet · Pairwise Newtonian Gravity & Conservation Tracking',
    primaryEngine: 'particle-verlet',
    validatedModel:
      'Pairwise Newtonian gravitation F = -G m₁ m₂ r / (r² + ε²)^(3/2) integrated with a 2nd-order symplectic Velocity-Verlet scheme (time-reversible, phase-space area preserving).',
    approximationsAndLimits: [
      'Uses Plummer softening ε to prevent 1/r² force singularities at close encounters; modifies short-range Keplerian periapsis.',
      'Non-relativistic (no post-Newtonian corrections or radiative losses). Switch to Explicit Euler to inspect secular energy drift.',
    ],
    energyUnitLabel: 'J (Lab Astro)',
    defaults: {
      fixedDt: 1 / 120,
      gravityY: 0,
      integrator: 'velocity-verlet',
      particleCount: 160,
      softeningM: 0.35,
      gravityMultiplier: 1.0,
    },
  },
  'molecular-gas': {
    id: 'molecular-gas',
    name: 'Lennard-Jones Molecular Gas Chamber',
    subtitle: '3D Maxwell-Boltzmann Thermal Kinetics · Real-Time Temperature & Wall Pressure',
    primaryEngine: 'particle-verlet',
    validatedModel:
      'Truncated-and-shifted Lennard-Jones 12-6 intermolecular potential V(r) = 4ε[(σ/r)¹² - (σ/r)⁶] inside a cubic thermalizing enclosure. Temperature T = 2⟨Eₖ⟩/(3k_sim) and wall-impulse pressure P.',
    approximationsAndLimits: [
      'Mesoscopic coarse-grained packet scale (k_sim = 0.015 J/K) with O(N²) neighbor checks capped at 1,800 particles for mobile compatibility.',
      'Chamber walls blend reflected normal velocity toward target T_wall (Berendsen-style boundary thermostat), breaking strict microcanonical energy isolation when heating/cooling.',
    ],
    energyUnitLabel: 'J (Meso)',
    defaults: {
      fixedDt: 1 / 120,
      gravityY: 1.2,
      integrator: 'velocity-verlet',
      particleCount: 280,
      targetTemperatureK: 320,
    },
  },
  'lorentz-plasma': {
    id: 'lorentz-plasma',
    name: 'Lorentz Cyclotron & Coulomb Plasma',
    subtitle: 'Charged Particle Gyration in Uniform B_y Field · Pairwise Electrostatic Repulsion',
    primaryEngine: 'particle-verlet',
    validatedModel:
      'Softened pairwise Coulomb interaction combined with magnetic Lorentz force F = q(v × B) and harmonic confinement trap, producing Larmor cyclotron orbits.',
    approximationsAndLimits: [
      'Electrostatic approximation (no self-consistent Maxwell curl E/B radiation or relativistic γ correction).',
      'Standard Velocity-Verlet approximates velocity-dependent Lorentz acceleration using half-step velocity; valid when ω_c·Δt ≪ 1.',
    ],
    energyUnitLabel: 'J (Trap)',
    defaults: {
      fixedDt: 1 / 120,
      gravityY: 0,
      integrator: 'velocity-verlet',
      particleCount: 220,
      magneticFieldT: 1.4,
    },
  },
  'coupled-thermofluid': {
    id: 'coupled-thermofluid',
    name: 'Coupled Thermo-Fluid & Rigid Wake',
    subtitle: 'Rapier3D Bodies + 2D Eulerian Navier-Stokes Heat Grid (Adapter-Coupled)',
    primaryEngine: 'rapier',
    secondaryEngine: 'fluid-grid',
    validatedModel:
      'Strict ownership adapter: Rapier3D owns rigid bodies while a 64×64 semi-Lagrangian Navier-Stokes + heat advection-diffusion grid owns fluid velocity and temperature. Coupling occurs strictly via drag impulses F_d = -k(v_body - v_fluid) and wake momentum injection.',
    approximationsAndLimits: [
      '2D floor-slab fluid approximation coupled to 3D bodies within y < 1.2 m (does not resolve full 3D volumetric free-surface splashes).',
      'Low-Reynolds Jacobi pressure projection (8 iterations) prioritizes real-time stability on Android over sharp high-Re turbulence.',
    ],
    energyUnitLabel: 'J (SI Rigid)',
    defaults: {
      fixedDt: 1 / 120,
      gravityY: 9.80665,
      integrator: 'velocity-verlet',
      particleCount: 0,
      targetTemperatureK: 340,
      showFieldOverlay: true,
    },
  },
};

export const DEFAULT_SIMULATION_CONFIG: SimulationConfig = {
  experimentId: 'rigid-mechanics',
  seed: 1337,
  fixedDt: 1 / 120,
  timeScale: 1.0,
  gravityY: 9.80665,
  integrator: 'velocity-verlet',
  targetTemperatureK: 320,
  magneticFieldT: 1.4,
  softeningM: 0.35,
  gravityMultiplier: 1.0,
  particleCount: 180,
  quality: 'high',
  showFieldOverlay: true,
  enableCcd: true,
};
