/** Turns uneven frame times into an even number of fixed steps, so physics behaves the same at any frame rate. */
export class FixedClock {
  readonly step: number;
  private readonly maxSteps: number;
  private acc = 0;

  constructor(step = 1 / 60, maxSteps = 6) {
    this.step = step;
    this.maxSteps = maxSteps;
  }

  /** Returns how many steps to run for this frame. Long pauses are dropped, not replayed. */
  tick(frameSeconds: number): number {
    this.acc += Math.max(0, Math.min(frameSeconds, this.step * this.maxSteps));
    const steps = Math.min(this.maxSteps, Math.floor(this.acc / this.step + 1e-9));
    this.acc = Math.max(0, this.acc - steps * this.step);
    return steps;
  }

  /** 0..1 position between the last step and the next one, for smooth drawing. */
  get alpha(): number { return Math.min(1, this.acc / this.step); }
}

/** Rolling frame statistics for the FPS counter. */
export class FrameStats {
  private times: Float64Array;
  private next = 0;
  private count = 0;

  constructor(size = 120) { this.times = new Float64Array(size); }

  push(frameMs: number): void {
    this.times[this.next] = frameMs;
    this.next = (this.next + 1) % this.times.length;
    this.count = Math.min(this.count + 1, this.times.length);
  }
  get fps(): number {
    let sum = 0;
    for (let i = 0; i < this.count; i++) sum += this.times[i]!;
    return sum > 0 ? (1000 * this.count) / sum : 0;
  }
  get worstMs(): number {
    let worst = 0;
    for (let i = 0; i < this.count; i++) worst = Math.max(worst, this.times[i]!);
    return worst;
  }
}
