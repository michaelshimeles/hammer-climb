/**
 * Decides which contacts are worth a sound. The physics can report the same
 * clatter many times a second; the ear should get one clear knock, plus a second
 * only if it is properly louder or properly later.
 */
export class HitGate {
  private level = 0;
  private at = -Infinity;
  private tokens: number;
  private readonly burst: number;
  private readonly refill: number;
  private readonly fade: number;

  /** `burst` sounds at once at most, then `refill` a second. `fade` is how long a knock masks weaker ones. */
  constructor(burst = 4, refill = 7, fade = 0.13) {
    this.burst = this.tokens = burst;
    this.refill = refill;
    this.fade = fade;
  }

  allow(t: number, strength: number): boolean {
    const dt = Math.max(0, t - this.at);
    if (dt < 0.03 && strength < this.level * 1.5) return false;
    if (strength < this.level * Math.exp(-dt / this.fade) * 0.9) return false;
    const tokens = Math.min(this.burst, this.tokens + (Number.isFinite(dt) ? dt * this.refill : this.burst));
    if (tokens < 1) return false;
    this.tokens = tokens - 1;
    this.level = strength;
    this.at = t;
    return true;
  }
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
/** Impact speed in m/s to 0..1. Below the floor there is no sound at all. */
export const force = (speed: number, floor: number, full: number) => clamp01((speed - floor) / (full - floor));
