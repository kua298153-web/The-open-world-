/**
 * 2D Eulerian Semi-Lagrangian Fluid + Heat Advection-Diffusion Field.
 * Runs cleanly on CPU TypedArrays across all desktop & Android devices without
 * requiring WebGL float-texture or WebGPU compute extensions.
 */
export class ThermalFluidField {
  public readonly size: number;
  public readonly worldSizeM: number;

  private u: Float32Array;
  private v: Float32Array;
  private uPrev: Float32Array;
  private vPrev: Float32Array;
  private temp: Float32Array;
  private tempPrev: Float32Array;
  private p: Float32Array;
  private div: Float32Array;
  public readonly rgbaBuffer: Uint8Array;

  public viscosity = 0.0004;
  public thermalDiffusivity = 0.0012;
  public ambientTempK = 293.15;

  constructor(size = 64, worldSizeM = 20) {
    this.size = size;
    this.worldSizeM = worldSizeM;
    const len = size * size;
    this.u = new Float32Array(len);
    this.v = new Float32Array(len);
    this.uPrev = new Float32Array(len);
    this.vPrev = new Float32Array(len);
    this.temp = new Float32Array(len);
    this.tempPrev = new Float32Array(len);
    this.p = new Float32Array(len);
    this.div = new Float32Array(len);
    this.rgbaBuffer = new Uint8Array(len * 4);
    this.reset(293.15);
  }

  public reset(ambientTempK = 293.15): void {
    this.ambientTempK = ambientTempK;
    this.u.fill(0);
    this.v.fill(0);
    this.p.fill(0);
    this.div.fill(0);
    this.temp.fill(ambientTempK);

    // Seed an initial thermal plume & vortex shear in the center
    const N = this.size;
    const c = Math.floor(N / 2);
    for (let j = 1; j < N - 1; j++) {
      for (let i = 1; i < N - 1; i++) {
        const dx = i - c;
        const dz = j - c;
        const r2 = dx * dx + dz * dz;
        if (r2 < 120) {
          const idx = j * N + i;
          this.temp[idx] = ambientTempK + 95 * Math.exp(-r2 / 36);
          this.u[idx] = -dz * 0.14 * Math.exp(-r2 / 64);
          this.v[idx] = dx * 0.14 * Math.exp(-r2 / 64);
        }
      }
    }
    this.updateRgbaTexture();
  }

  /** Injects velocity & heat from world-space coordinates (e.g. moving rigid body wake). */
  public injectWake(worldX: number, worldZ: number, vx: number, vz: number, tempK: number): void {
    const N = this.size;
    const half = this.worldSizeM * 0.5;
    const gx = Math.floor(((worldX + half) / this.worldSizeM) * (N - 1));
    const gz = Math.floor(((worldZ + half) / this.worldSizeM) * (N - 1));
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const i = gx + di;
        const j = gz + dj;
        if (i > 1 && i < N - 2 && j > 1 && j < N - 2) {
          const idx = j * N + i;
          const w = di === 0 && dj === 0 ? 0.5 : 0.15;
          this.u[idx] += vx * w * 0.4;
          this.v[idx] += vz * w * 0.4;
          this.temp[idx] = this.temp[idx] * (1 - w * 0.2) + tempK * (w * 0.2);
        }
      }
    }
  }

  /** Samples fluid velocity (vx, vz) and temperature at world (x, z). */
  public sampleAtWorld(worldX: number, worldZ: number): { vx: number; vz: number; tempK: number } {
    const N = this.size;
    const half = this.worldSizeM * 0.5;
    const fx = Math.max(1, Math.min(N - 2.001, ((worldX + half) / this.worldSizeM) * (N - 1)));
    const fz = Math.max(1, Math.min(N - 2.001, ((worldZ + half) / this.worldSizeM) * (N - 1)));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const idx = j * N + i;
    return {
      vx: this.u[idx],
      vz: this.v[idx],
      tempK: this.temp[idx],
    };
  }

  public step(dt: number): void {
    const N = this.size;
    // Slight damping to keep field bounded
    for (let k = 0; k < N * N; k++) {
      this.u[k] *= 0.996;
      this.v[k] *= 0.996;
      this.temp[k] = this.ambientTempK + (this.temp[k] - this.ambientTempK) * 0.9985;
    }

    this.uPrev.set(this.u);
    this.vPrev.set(this.v);
    this.advect(this.u, this.uPrev, this.uPrev, this.vPrev, dt);
    this.advect(this.v, this.vPrev, this.uPrev, this.vPrev, dt);
    this.project();

    this.tempPrev.set(this.temp);
    this.advect(this.temp, this.tempPrev, this.u, this.v, dt);
    this.diffuseScalar(this.temp, this.tempPrev, this.thermalDiffusivity, dt);

    this.updateRgbaTexture();
  }

  private diffuseScalar(field: Float32Array, prev: Float32Array, diff: number, dt: number): void {
    const N = this.size;
    const a = dt * diff * N * N;
    const inv = 1 / (1 + 4 * a);
    prev.set(field);
    for (let iter = 0; iter < 4; iter++) {
      for (let j = 1; j < N - 1; j++) {
        const row = j * N;
        for (let i = 1; i < N - 1; i++) {
          const idx = row + i;
          field[idx] =
            (prev[idx] +
              a * (field[idx - 1] + field[idx + 1] + field[idx - N] + field[idx + N])) *
            inv;
        }
      }
    }
  }

  private advect(
    dst: Float32Array,
    src: Float32Array,
    velU: Float32Array,
    velV: Float32Array,
    dt: number,
  ): void {
    const N = this.size;
    const dt0 = dt * (N / this.worldSizeM) * 4.0;
    for (let j = 1; j < N - 1; j++) {
      for (let i = 1; i < N - 1; i++) {
        const idx = j * N + i;
        let x = i - dt0 * velU[idx];
        let y = j - dt0 * velV[idx];
        if (x < 0.5) x = 0.5;
        if (x > N - 1.5) x = N - 1.5;
        if (y < 0.5) y = 0.5;
        if (y > N - 1.5) y = N - 1.5;

        const i0 = Math.floor(x);
        const i1 = i0 + 1;
        const j0 = Math.floor(y);
        const j1 = j0 + 1;
        const s1 = x - i0;
        const s0 = 1 - s1;
        const t1 = y - j0;
        const t0 = 1 - t1;

        dst[idx] =
          s0 * (t0 * src[j0 * N + i0] + t1 * src[j1 * N + i0]) +
          s1 * (t0 * src[j0 * N + i1] + t1 * src[j1 * N + i1]);
      }
    }
  }

  private project(): void {
    const N = this.size;
    const h = 1 / N;
    for (let j = 1; j < N - 1; j++) {
      for (let i = 1; i < N - 1; i++) {
        const idx = j * N + i;
        this.div[idx] =
          -0.5 * h * (this.u[idx + 1] - this.u[idx - 1] + this.v[idx + N] - this.v[idx - N]);
        this.p[idx] = 0;
      }
    }
    for (let iter = 0; iter < 8; iter++) {
      for (let j = 1; j < N - 1; j++) {
        for (let i = 1; i < N - 1; i++) {
          const idx = j * N + i;
          this.p[idx] =
            (this.div[idx] + this.p[idx - 1] + this.p[idx + 1] + this.p[idx - N] + this.p[idx + N]) *
            0.25;
        }
      }
    }
    for (let j = 1; j < N - 1; j++) {
      for (let i = 1; i < N - 1; i++) {
        const idx = j * N + i;
        this.u[idx] -= 0.5 * N * (this.p[idx + 1] - this.p[idx - 1]);
        this.v[idx] -= 0.5 * N * (this.p[idx + N] - this.p[idx - N]);
      }
    }
  }

  public getAverageTempK(): number {
    let sum = 0;
    for (let i = 0; i < this.temp.length; i++) sum += this.temp[i];
    return sum / this.temp.length;
  }

  private updateRgbaTexture(): void {
    const len = this.size * this.size;
    for (let i = 0; i < len; i++) {
      const dT = Math.max(0, Math.min(1, (this.temp[i] - this.ambientTempK) / 110));
      const speed = Math.min(1, Math.hypot(this.u[i], this.v[i]) * 0.45);
      const heat = Math.min(1, dT * 0.8 + speed * 0.35);

      const o = i * 4;
      // Calibrated Slate -> Cyan -> Amber thermal ramp
      this.rgbaBuffer[o] = Math.round(12 + heat * 235);
      this.rgbaBuffer[o + 1] = Math.round(24 + speed * 170 + dT * 110);
      this.rgbaBuffer[o + 2] = Math.round(45 + speed * 190 * (1 - dT * 0.6));
      this.rgbaBuffer[o + 3] = Math.round(35 + heat * 175);
    }
  }
}
