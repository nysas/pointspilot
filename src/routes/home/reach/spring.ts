/**
 * A damped spring for one number, stepped on rAF only while it moves (FR-01 polish: the Reach
 * section's balance figure chases the slider with a little overshoot). Framework-free.
 */
export class Spring {
  x: number;
  v = 0;
  private target: number;
  private raf = 0;
  private last = 0;
  constructor(
    x: number,
    private draw: (x: number, v: number) => void,
    private k = 150,
    private c = 16,
  ) {
    this.x = x;
    this.target = x;
    draw(x, 0);
  }
  to(target: number, instant = false): void {
    this.target = target;
    if (instant) {
      this.stop();
      this.x = target;
      this.v = 0;
      this.draw(target, 0);
      return;
    }
    if (!this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    }
  }
  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
  private tick = (now: number) => {
    const dt = Math.min(0.034, (now - this.last) / 1000);
    this.last = now;
    // Two half steps keep it stable on slow frames.
    for (let i = 0; i < 2; i++) {
      const a = -this.k * (this.x - this.target) - this.c * this.v;
      this.v += a * (dt / 2);
      this.x += this.v * (dt / 2);
    }
    if (Math.abs(this.v) < 2 && Math.abs(this.x - this.target) < 1) {
      this.x = this.target;
      this.v = 0;
      this.draw(this.x, 0);
      this.raf = 0;
      return;
    }
    this.draw(this.x, this.v);
    this.raf = requestAnimationFrame(this.tick);
  };
}
