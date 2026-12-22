import { FEEL } from '../../shared/config.ts';
import { SEND_HZ } from '../../shared/protocol.ts';
import { wrapAngle } from '../../shared/sim.ts';
import type { Pose } from '../../shared/types.ts';

/** How far behind the friend's clock we draw, in ms. Grows inside this band as the connection gets less even. */
const MIN_DELAY = 100, MAX_DELAY = 150;
/** Transit times are watched over windows this long, so a changed route is noticed within two of them. */
const WINDOW = 4000;
/**
 * The delay changes by playing slightly fast or slow. It closes the gap with
 * this time constant in ms, at no less than MIN_SLEW and no more than MAX_SLEW
 * of real time. A gap past JUMP ms is skipped instead.
 */
const SETTLE = 400, MIN_SLEW = 0.05, MAX_SLEW = 0.5, JUMP = 400;
/** On a gap the last motion carries on and eases to a stop over this many ms. */
const COAST = 160;
/** Corrections fade with this time constant, in ms. */
const FADE = 70;
/** Moves faster than anything the physics allows (28 m/s terminal fall) are teleports. */
const TELEPORT_BASE = 0.5, TELEPORT_SPEED = 40;
/** Corrections longer than this many metres snap. */
const MAX_FIX = 2.5;

type Vals = [x: number, y: number, a: number, h: number, r: number];
interface Sample { ms: number; v: Vals; /** Reached by teleport, so never blend into it. */ cut: boolean }

const zero = (): Vals => [0, 0, 0, 0, 0];
const map = (f: (i: number) => number): Vals => [f(0), f(1), f(2), f(3), f(4)];

/**
 * Plays back one friend's poses. Works on the sender's timestamps, so uneven
 * delivery does not show, and joins samples with a curve that never overshoots.
 */
export class Track {
  private buf: Sample[] = [];
  /** Lowest and highest (arrival - sent) seen in this window and the one before. */
  private low = [Infinity, Infinity];
  private high = [-Infinity, -Infinity];
  private windowEnd = -Infinity;
  /** Viewer clock minus playhead. Infinite until the first pose is drawn, so the first delay is taken at once. */
  private lag = Infinity;
  private head = -Infinity;
  private seenAt = NaN;
  /** Difference between what was on screen and what newer data says, fading out. */
  private fix = zero();
  private out: Pose | null = null;

  /** `ms` is the sender's clock, `at` is this machine's clock on arrival. */
  push(ms: number, p: Pose, at: number) {
    let last = this.buf.at(-1);
    if (last && ms === last.ms) return;
    if (last && ms < last.ms) { this.reset(); last = undefined; } // the friend reloaded, so their clock restarted
    if (at >= this.windowEnd) {
      const stale = at >= this.windowEnd + WINDOW;
      this.low = [Infinity, stale ? Infinity : this.low[0]!];
      this.high = [-Infinity, stale ? -Infinity : this.high[0]!];
      this.windowEnd = at + WINDOW;
    }
    this.low[0] = Math.min(this.low[0]!, at - ms);
    this.high[0] = Math.max(this.high[0]!, at - ms);

    const h = last ? last.v[3] + wrapAngle(p.h - last.v[3]) : p.h;
    const v: Vals = [p.x, p.y, p.a, h, p.r];
    const cut = !!last && Math.hypot(v[0] - last.v[0], v[1] - last.v[1]) > TELEPORT_BASE + (TELEPORT_SPEED * (ms - last.ms)) / 1000;
    const before = last && this.at(this.head);
    this.buf.push({ ms, v, cut });
    if (this.buf.length > 64) this.buf.shift();
    if (!before) return;
    // New data can change the curve under the playhead. Keep the picture where it was and fade the difference.
    const after = this.at(this.head);
    this.fix = map((i) => this.fix[i]! + before[i]! - after[i]!);
    if ((cut && this.head >= ms) || Math.hypot(this.fix[0], this.fix[1]) > MAX_FIX) this.fix = zero();
  }

  /** Pose to draw at `now`. Asking twice for the same frame gives the same answer. */
  sample(now: number): Pose | null {
    if (!this.buf.length) return null;
    if (now === this.seenAt && this.out) return this.out;
    const dt = Number.isNaN(this.seenAt) ? 0 : Math.max(0, now - this.seenAt);
    this.seenAt = now;
    const want = this.wantedLag(), off = want - this.lag, gap = Math.abs(off);
    const step = Math.min(gap, dt * Math.min(MAX_SLEW, Math.max(MIN_SLEW, gap / SETTLE)));
    this.lag = gap <= JUMP ? this.lag + step * Math.sign(off) : want;

    const from = this.head;
    this.head = now - this.lag;
    if (this.buf.some((s) => s.cut && s.ms > from && s.ms <= this.head)) this.fix = zero();
    // Keep one sample behind the current segment, which the curve needs.
    while (this.buf.length > 3 && this.buf[2]!.ms <= this.head) this.buf.shift();

    const v = this.at(this.head), keep = Math.exp(-dt / FADE);
    this.fix = map((i) => this.fix[i]! * keep);
    const [x, y, a, h, r] = map((i) => v[i]! + this.fix[i]!);
    return (this.out = { x, y, a, h: wrapAngle(h), r: Math.min(FEEL.reachMax, Math.max(FEEL.reachMin, r)) });
  }

  /**
   * In ms: `lag` is this clock minus the playhead, `delay` is how far that sits
   * behind the fastest delivery, `jitter` is how uneven delivery has been.
   */
  get timing() {
    const low = Math.min(...this.low);
    return { lag: this.lag, delay: this.lag - low, jitter: Math.max(...this.high) - low };
  }

  private reset() {
    this.buf = [];
    this.low = [Infinity, Infinity];
    this.high = [-Infinity, -Infinity];
    this.windowEnd = -Infinity;
    this.lag = Infinity;
    this.head = -Infinity;
    this.fix = zero();
  }

  private wantedLag() {
    const low = Math.min(...this.low), jitter = Math.max(...this.high) - low;
    return low + Math.min(MAX_DELAY, Math.max(MIN_DELAY, 1000 / SEND_HZ + jitter + 5));
  }

  /** The curve through the samples at sender time `t`, before corrections. */
  private at(t: number): Vals {
    const b = this.buf, n = b.length - 1;
    if (t <= b[0]!.ms) return b[0]!.v;
    if (t >= b[n]!.ms) {
      const u = Math.min(t - b[n]!.ms, COAST), ease = u - (u * u) / (2 * COAST);
      const slope = this.slopes(n);
      return map((i) => b[n]!.v[i]! + slope[i]! * ease);
    }
    let i = n - 1;
    while (b[i]!.ms > t) i--;
    const p = b[i]!, q = b[i + 1]!;
    if (q.cut) return p.v;
    const w = q.ms - p.ms, s = (t - p.ms) / w, s2 = s * s, s3 = s2 * s;
    const m0 = this.slopes(i), m1 = this.slopes(i + 1);
    return map((k) => (2 * s3 - 3 * s2 + 1) * p.v[k]! + (s3 - 2 * s2 + s) * w * m0[k]! + (3 * s2 - 2 * s3) * q.v[k]! + (s3 - s2) * w * m1[k]!);
  }

  /** Rate of change at sample `i`, limited so the curve stays between its samples (monotone cubic). */
  private slopes(i: number): Vals {
    const a = this.secant(i), b = this.secant(i + 1);
    if (!a || !b) return a ?? b ?? zero();
    const s = this.buf, wa = s[i]!.ms - s[i - 1]!.ms, wb = s[i + 1]!.ms - s[i]!.ms;
    const ka = 2 * wb + wa, kb = wb + 2 * wa;
    return map((k) => (a[k]! * b[k]! > 0 ? (ka + kb) / (ka / a[k]! + kb / b[k]!) : 0));
  }

  private secant(i: number): Vals | null {
    const p = this.buf[i - 1], q = this.buf[i];
    if (!p || !q || q.cut) return null;
    return map((k) => (q.v[k]! - p.v[k]!) / (q.ms - p.ms));
  }
}
