/**
 * Fixed-timestep accumulator clock ensuring deterministic physics cadence
 * decoupled from variable browser requestAnimationFrame intervals.
 */
export class SimulationClock {
  private accumulator = 0;
  private _simTime = 0;
  private _stepCount = 0;

  public fixedDt: number;
  public timeScale: number;
  public maxSubstepsPerFrame: number;

  constructor(fixedDt = 1 / 120, timeScale = 1.0, maxSubstepsPerFrame = 8) {
    this.fixedDt = fixedDt;
    this.timeScale = timeScale;
    this.maxSubstepsPerFrame = maxSubstepsPerFrame;
  }

  public get simTime(): number {
    return this._simTime;
  }

  public get stepCount(): number {
    return this._stepCount;
  }

  public reset(): void {
    this.accumulator = 0;
    this._simTime = 0;
    this._stepCount = 0;
  }

  /**
   * Advances accumulator by clamped wall delta and invokes stepFn for each fixed dt slice.
   * Returns number of fixed substeps executed.
   */
  public advance(wallDeltaSec: number, stepFn: (dt: number, simTime: number) => void): number {
    // Clamp wall delta to avoid spiral of death when tab is backgrounded
    const clamped = Math.min(Math.max(wallDeltaSec, 0), 0.05);
    this.accumulator += clamped * this.timeScale;

    let steps = 0;
    while (this.accumulator >= this.fixedDt && steps < this.maxSubstepsPerFrame) {
      stepFn(this.fixedDt, this._simTime);
      this._simTime += this.fixedDt;
      this._stepCount += 1;
      this.accumulator -= this.fixedDt;
      steps += 1;
    }

    // Drop leftover accumulator beyond cap to preserve real-time responsiveness
    if (steps >= this.maxSubstepsPerFrame && this.accumulator > this.fixedDt) {
      this.accumulator = 0;
    }

    return steps;
  }

  /** Executes exactly one deterministic fixed step regardless of pause state. */
  public stepOnce(stepFn: (dt: number, simTime: number) => void): void {
    stepFn(this.fixedDt, this._simTime);
    this._simTime += this.fixedDt;
    this._stepCount += 1;
  }
}
