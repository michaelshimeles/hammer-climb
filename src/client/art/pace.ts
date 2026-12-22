/** Seconds of frames judged together. */
const WINDOW = 1;
/** Frames ignored after a change, while the browser and the GPU settle. */
const SETTLE = 0.7;
/** Slower than this on average counts as slow, quicker than the other as easy. In between nothing changes. */
const SLOW = 1 / 52, EASY = 1 / 57;
/** Easy play needed before trying for more. */
const PATIENCE = 12;
/** A step has to change the work by this much to be worth making. */
const WORTH = 0.08;

/**
 * Picks a quality level from frame times alone. 0 is the best level.
 *
 * It judges whole seconds with the longest frames left out, so one hitch never counts. Going down continues until play
 * is smooth. If even the lowest level is no quicker, something other than drawing is the limit and the picture is put
 * back. A level that turned out too slow gets one more chance later, so it always settles.
 */
export class Pace {
  level: number;
  private readonly best: number;
  private readonly last: number;
  private readonly cost: (level: number) => number;
  private frames: number[] = [];
  private spent = 0;
  private settle = SETTLE;
  private clock = 0;
  private slow = 0;
  private easy = 0;
  /** Where the current way down began, and how long frames took there. */
  private descent: { from: number; time: number } | null = null;
  /** After a step up, where to go back to if it does not hold. */
  private climb: { from: number; until: number } | null = null;
  /** When each level may next be tried, and how often it has failed. */
  private readonly retry: number[];
  private readonly failed: number[];
  /** Set while something other than drawing is known to be the limit. */
  private blocked = 0;
  private pointless = 0;

  /** `cost` gives the drawing work of a level in any unit. It may change with the window. */
  constructor(levels: number, start: number, cost: (level: number) => number, best = 0) {
    this.level = start;
    this.best = best;
    this.last = levels - 1;
    this.cost = cost;
    this.retry = new Array<number>(levels).fill(0);
    this.failed = new Array<number>(levels).fill(0);
  }

  /** Forgets the frames so far. Call it when time stood still: a hidden tab, a resize, a new picture. */
  pause() {
    this.frames.length = 0;
    this.spent = 0;
    this.settle = SETTLE;
  }

  /** Takes one frame time in seconds. True when `level` has changed. */
  frame(dt: number): boolean {
    this.clock += dt;
    if (this.settle > 0) { this.settle -= dt; return false; }
    this.frames.push(dt);
    this.spent += dt;
    if (this.spent < WINDOW || this.frames.length < 8) return false;
    const f = this.frames.sort((a, b) => a - b), n = f.length - Math.max(1, Math.ceil(f.length * 0.1));
    let time = 0;
    for (let i = 0; i < n; i++) time += f[i]! / n;
    this.frames = [];
    this.spent = 0;
    return this.judge(time);
  }

  private judge(time: number): boolean {
    this.slow = time > SLOW ? this.slow + 1 : 0;
    this.easy = time < EASY ? this.easy + WINDOW : 0;
    if (this.descent) {
      if (!this.slow) { this.descent = null; return false; }
      const next = this.below(time);
      if (next !== null) return this.go(next);
      const { from, time: before } = this.descent;
      this.descent = null;
      if (time < before * 0.85) return false;
      // Nothing gained all the way down. Put it back, look once more in three minutes, then leave it alone.
      this.blocked = this.pointless++ ? Infinity : this.clock + 180;
      return this.go(from);
    }
    if (this.climb && this.clock > this.climb.until) this.climb = null;
    if (this.climb && this.slow) {
      const { from } = this.climb;
      this.climb = null;
      this.bar(this.level);
      return this.go(from);
    }
    if (this.slow >= 2 && this.clock >= this.blocked) {
      const next = this.below(time);
      if (next === null) return false;
      this.bar(this.level);
      this.descent = { from: this.level, time };
      return this.go(next);
    }
    if (this.easy >= PATIENCE) {
      const next = this.above();
      if (next !== null && this.clock >= this.retry[next]!) { this.climb = { from: this.level, until: this.clock + 20 }; return this.go(next); }
    }
    return false;
  }

  /** The first failure rules a level out for two minutes, the second for good. */
  private bar(level: number) { this.retry[level] = this.failed[level]!++ ? Infinity : this.clock + 120; }

  /** The next level down that saves real work, or the one after when frames take twice too long. */
  private below(time: number): number | null {
    let work = this.cost(this.level), left = time > 1 / 32 ? 2 : 1, found: number | null = null;
    for (let l = this.level + 1; l <= this.last && left; l++) if (this.cost(l) < work * (1 - WORTH)) { found = l; work = this.cost(l); left--; }
    return found;
  }

  private above(): number | null {
    for (let l = this.level - 1; l >= this.best; l--) if (this.cost(l) > this.cost(this.level) * (1 + WORTH)) return l;
    return null;
  }

  private go(level: number): boolean {
    this.level = level;
    this.slow = this.easy = 0;
    this.pause();
    return true;
  }
}
