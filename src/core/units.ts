/**
 * Canonical SI constants, material property tables, and deterministic PRNG.
 * Coordinate convention: Right-handed Cartesian, +X right, +Y up, +Z toward viewer.
 */

export const SI_CONSTANTS = {
  /** Standard Earth surface gravitational acceleration (m/s^2) */
  G0: 9.80665,
  /** Newtonian gravitational constant (m^3 kg^-1 s^-2) */
  G_NEWTON: 6.67430e-11,
  /** Scaled gravitational constant for compact laboratory N-body visualization (m^3 kg^-1 s^-2) */
  G_LAB_ASTRO: 0.45,
  /** Boltzmann constant (J/K) */
  K_BOLTZMANN: 1.380649e-23,
  /** Reduced simulation Boltzmann constant for mesoscopic gas packets (J/K) */
  K_MESO_GAS: 0.015,
  /** Coulomb constant scaled for plasma trap chamber */
  K_COULOMB_CHAMBER: 18.0,
} as const;

export type MaterialId = 'steel' | 'aluminum' | 'titanium' | 'oak' | 'ice' | 'gold';

export interface PhysicalMaterialSpec {
  id: MaterialId;
  label: string;
  /** Density in kg/m^3 */
  density: number;
  /** Coefficient of restitution [0, 1] */
  restitution: number;
  /** Kinetic/static friction coefficient */
  friction: number;
  /** Specific heat capacity J/(kg*K) */
  specificHeat: number;
  /** Thermal conductivity W/(m*K) */
  thermalConductivity: number;
  /** PBR rendering appearance */
  colorHex: number;
  metalness: number;
  roughness: number;
}

export const MATERIAL_CATALOG: Record<MaterialId, PhysicalMaterialSpec> = {
  steel: {
    id: 'steel',
    label: 'AISI 304 Steel',
    density: 7850,
    restitution: 0.85,
    friction: 0.42,
    specificHeat: 500,
    thermalConductivity: 16.2,
    colorHex: 0x94a3b8,
    metalness: 0.92,
    roughness: 0.24,
  },
  aluminum: {
    id: 'aluminum',
    label: '6061 Aluminum',
    density: 2700,
    restitution: 0.78,
    friction: 0.47,
    specificHeat: 896,
    thermalConductivity: 167,
    colorHex: 0xcbd5e1,
    metalness: 0.88,
    roughness: 0.28,
  },
  titanium: {
    id: 'titanium',
    label: 'Ti-6Al-4V Alloy',
    density: 4506,
    restitution: 0.82,
    friction: 0.36,
    specificHeat: 526,
    thermalConductivity: 6.7,
    colorHex: 0x64748b,
    metalness: 0.85,
    roughness: 0.34,
  },
  oak: {
    id: 'oak',
    label: 'Kiln-Dried Oak',
    density: 700,
    restitution: 0.45,
    friction: 0.55,
    specificHeat: 2380,
    thermalConductivity: 0.17,
    colorHex: 0xb45309,
    metalness: 0.04,
    roughness: 0.78,
  },
  ice: {
    id: 'ice',
    label: 'Polycrystalline Ice',
    density: 917,
    restitution: 0.35,
    friction: 0.05,
    specificHeat: 2090,
    thermalConductivity: 2.22,
    colorHex: 0x67e8f9,
    metalness: 0.08,
    roughness: 0.12,
  },
  gold: {
    id: 'gold',
    label: '24k Calibration Gold',
    density: 19320,
    restitution: 0.25,
    friction: 0.48,
    specificHeat: 129,
    thermalConductivity: 317,
    colorHex: 0xf59e0b,
    metalness: 0.96,
    roughness: 0.16,
  },
};

/**
 * Deterministic Mulberry32 PRNG for reproducible experiment initial states.
 */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Box-Muller normal deviate using a deterministic uniform PRNG.
 */
export function sampleGaussian(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}
