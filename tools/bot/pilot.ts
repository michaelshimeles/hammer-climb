import { FEEL, METRES_PER_PIXEL } from '../../src/shared/config.ts';
import { Sim } from '../../src/shared/sim.ts';
import type { Piece, SimState, Vec2, Waypoint } from '../../src/shared/types.ts';

/** Small fast seeded generator, so a bot run can be repeated exactly. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Per-tick mouse travel in whole pixels, y down, exactly what a browser reports. */
export type Tape = [number, number][];

/** Fastest hand speed the bot may use, in pixels per tick. 14 px at 120 Hz is a brisk flick. */
const MAX_PX = 14;
const KNOTS = 4;
const SEG = 28;
const HOLD = 30;
const HORIZON = KNOTS * SEG + HOLD;

interface Plan { knots: Float64Array; score: number }

/**
 * Climbs by imagining. Every few ticks it simulates a batch of possible mouse
 * paths from the current state, keeps the best, and plays the start of it. It
 * only ever outputs mouse movement.
 */
export class Pilot {
  private readonly route: Waypoint[];
  private readonly cum: number[] = [0];
  private readonly pieces: Piece[];
  private sims: { key: string; sim: Sim } | null = null;
  private readonly rand: () => number;
  private last: Float64Array | null = null;
  /** Index of the next waypoint to reach. */
  next = 1;

  constructor(pieces: Piece[], route: Waypoint[], seed = 1) {
    this.pieces = pieces;
    this.route = route;
    this.rand = rng(seed);
    for (let i = 1; i < route.length; i++) {
      this.cum.push(this.cum[i - 1]! + Math.hypot(route[i]!.x - route[i - 1]!.x, route[i]!.y - route[i - 1]!.y));
    }
  }

  get done() {
    return this.next >= this.route.length;
  }

  /** Advances `next` past any waypoint the pot has reached. */
  observe(s: SimState) {
    for (let i = this.next; i < Math.min(this.route.length, this.next + 3); i++) {
      const w = this.route[i]!;
      if (Math.hypot(s.x - w.x, s.y - w.y) < (w.r ?? 0.6)) this.next = i + 1;
    }
  }

  /** Distance travelled along the route, minus how far off it we are. */
  progress(x: number, y: number): number {
    let best = -Infinity;
    const from = Math.max(1, this.next - 1), to = Math.min(this.route.length - 1, this.next + 1);
    for (let i = from; i <= to; i++) {
      const a = this.route[i - 1]!, b = this.route[i]!;
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1e-6;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (len * len)));
      const off = Math.hypot(x - a.x - dx * t, y - a.y - dy * t);
      best = Math.max(best, this.cum[i - 1]! + t * len - off * 1.1);
    }
    return best;
  }

  private simNear(s: SimState): Sim {
    const kx = Math.round(s.x / 4), ky = Math.round(s.y / 4), key = `${kx},${ky}`;
    if (this.sims?.key !== key) {
      const R = 12, cx = kx * 4, cy = ky * 4;
      const near = this.pieces.filter((p) => {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const q of p.pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
        return x1 > cx - R && x0 < cx + R && y1 > cy - R && y0 < cy + R;
      });
      this.sims = { key, sim: new Sim({ pieces: near, spawn: [s.x, s.y], draft: true }) };
    }
    return this.sims.sim;
  }

  private rollout(sim: Sim, s: SimState, k: Float64Array): number {
    sim.setState(s);
    const base = this.progress(s.x, s.y);
    let cx = s.cx, cy = s.cy, mid = 0, end = 0, worst = 0;
    for (let i = 0; i < HORIZON; i++) {
      const seg = Math.min(KNOTS - 1, Math.floor(i / SEG));
      const left = Math.max(1, (seg + 1) * SEG - i);
      const [px, py] = pixels(k[seg * 2]! - cx, k[seg * 2 + 1]! - cy, left);
      sim.step(px * METRES_PER_PIXEL, -py * METRES_PER_PIXEL);
      [cx, cy] = sim.cursor();
      if (i % 6 === 5) {
        const p = sim.pose();
        const g = this.progress(p.x, p.y) - base;
        if (i > HORIZON * 0.5) mid += g;
        if (i >= HORIZON - 18) end += g / 3;
        worst = Math.min(worst, p.y - s.y);
        // A plan this far off the route is lost. Stop paying for it.
        if (g < -2.5) return -5 + g + i / HORIZON;
      }
    }
    const v = sim.velocity();
    const goal = this.route[Math.min(this.next, this.route.length - 1)]!;
    const calm = goal.rest ? 0.02 * Math.hypot(v[0], v[1]) : 0;
    return end + mid * 0.03 + Math.min(0, v[1] + 1) * 0.12 + Math.min(0, worst + 1.5) * 0.5 - calm;
  }

  /** Picks the next `ticks` of mouse movement from state `s`. */
  plan(s: SimState, samples: number, rounds: number): { knots: Float64Array; score: number } {
    const sim = this.simNear(s);
    const n = KNOTS * 2;
    let mean = new Float64Array(n), sd = new Float64Array(n).fill(1.0);
    for (let i = 0; i < KNOTS; i++) { mean[i * 2] = s.cx; mean[i * 2 + 1] = s.cy; }
    let best: Plan = { knots: mean, score: this.rollout(sim, s, mean) };
    if (this.last) {
      const score = this.rollout(sim, s, this.last);
      if (score > best.score) best = { knots: this.last, score };
    }
    for (let round = 0; round < rounds; round++) {
      const plans: Plan[] = [best];
      for (let j = 0; j < samples; j++) {
        const k = new Float64Array(n);
        // First round: half the batch is uniform over the whole reach, so big reversals get tried.
        const wide = round === 0 && j % 2 === 0;
        for (let i = 0; i < KNOTS; i++) {
          if (wide) {
            const a = this.rand() * Math.PI * 2, r = Math.sqrt(this.rand()) * FEEL.reachMax;
            k[i * 2] = Math.cos(a) * r; k[i * 2 + 1] = Math.sin(a) * r;
          } else {
            const src = round === 0 ? best.knots : mean;
            k[i * 2] = src[i * 2]! + this.gauss() * sd[i * 2]!;
            k[i * 2 + 1] = src[i * 2 + 1]! + this.gauss() * sd[i * 2 + 1]!;
          }
        }
        plans.push({ knots: k, score: this.rollout(sim, s, k) });
      }
      plans.sort((a, b) => b.score - a.score);
      best = plans[0]!;
      const elite = plans.slice(0, Math.max(4, Math.floor(samples * 0.12)));
      mean = new Float64Array(n); sd = new Float64Array(n);
      for (const e of elite) for (let i = 0; i < n; i++) mean[i]! += e.knots[i]! / elite.length;
      for (const e of elite) for (let i = 0; i < n; i++) sd[i]! += (e.knots[i]! - mean[i]!) ** 2 / elite.length;
      for (let i = 0; i < n; i++) sd[i] = Math.sqrt(sd[i]!) + 0.05;
    }
    return best;
  }

  /** A random reach-wide plan, used to shake loose from a dead end. */
  scramble(): Float64Array {
    const k = new Float64Array(KNOTS * 2);
    for (let i = 0; i < KNOTS; i++) {
      const a = this.rand() * Math.PI * 2, r = Math.sqrt(this.rand()) * FEEL.reachMax;
      k[i * 2] = Math.cos(a) * r; k[i * 2 + 1] = Math.sin(a) * r;
    }
    this.last = null;
    return k;
  }

  private gauss() {
    return Math.sqrt(-2 * Math.log(1 - this.rand())) * Math.cos(2 * Math.PI * this.rand());
  }

  /** Remembers the unplayed tail of a plan as a starting guess for the next one. */
  carry(knots: Float64Array, played: number) {
    const shift = Math.round(played / SEG);
    const k = new Float64Array(KNOTS * 2);
    for (let i = 0; i < KNOTS; i++) {
      const j = Math.min(KNOTS - 1, i + shift);
      k[i * 2] = knots[j * 2]!; k[i * 2 + 1] = knots[j * 2 + 1]!;
    }
    this.last = k;
  }

  /** Mouse pixels for tick `i` of a plan, given where the cursor is now. */
  static pixelsFor(knots: Float64Array, i: number, cursor: Vec2): [number, number] {
    const seg = Math.min(KNOTS - 1, Math.floor(i / SEG));
    const left = Math.max(1, (seg + 1) * SEG - i);
    return pixels(knots[seg * 2]! - cursor[0], knots[seg * 2 + 1]! - cursor[1], left);
  }
}

function pixels(dx: number, dy: number, ticksLeft: number): [number, number] {
  const n = Math.max(4, ticksLeft);
  let px = dx / METRES_PER_PIXEL / n, py = -dy / METRES_PER_PIXEL / n;
  const m = Math.hypot(px, py);
  if (m > MAX_PX) { px *= MAX_PX / m; py *= MAX_PX / m; }
  // Adding 0 turns -0 into 0 so tapes serialise cleanly.
  return [Math.round(px) + 0, Math.round(py) + 0];
}

export interface RunResult {
  ok: boolean;
  tape: Tape;
  /** Waypoint index the run was heading for when it stopped. */
  next: number;
  seconds: number;
  states: SimState[];
}

export interface RunOptions {
  pieces: Piece[];
  route: Waypoint[];
  seed?: number;
  start?: SimState;
  /** Give up after this many seconds of game time without a new waypoint. */
  patience?: number;
  samples?: number;
  rounds?: number;
  replan?: number;
  /** Stop after this many seconds of real time. */
  wallLimit?: number;
  onProgress?: (next: number, s: SimState) => void;
}

/** Plays a route from its first waypoint to its last using mouse movement only. */
export function runRoute(o: RunOptions): RunResult {
  const w0 = o.route[0]!;
  const sim = new Sim({ pieces: o.pieces, spawn: [w0.x, w0.y] });
  if (o.start) sim.setState(o.start);
  const pilot = new Pilot(o.pieces, o.route, o.seed ?? 1);
  const tape: Tape = [], states: SimState[] = [sim.getState()];
  const patience = (o.patience ?? 25) * 120, replan = o.replan ?? 16;
  let since = 0, best = 1, high = -Infinity, flat = 0;
  const deadline = performance.now() + (o.wallLimit ?? 50) * 1000;
  while (!pilot.done && since < patience && performance.now() < deadline) {
    const s = sim.getState();
    const gain = pilot.progress(s.x, s.y);
    if (gain > high + 0.15) { high = gain; flat = 0; } else flat += replan;
    const stuck = flat > 300;
    if (stuck) { flat = 0; high = -Infinity; }
    const knots = stuck ? pilot.scramble() : pilot.plan(s, o.samples ?? 44, o.rounds ?? 2).knots;
    for (let i = 0; i < (stuck ? 48 : replan); i++) {
      const [px, py] = Pilot.pixelsFor(knots, i, sim.cursor());
      sim.step(px * METRES_PER_PIXEL, -py * METRES_PER_PIXEL);
      tape.push([px, py]);
      since++;
      const n = sim.getState();
      if (sim.tick % 6 === 0) states.push(n);
      pilot.observe(n);
      if (pilot.next > best) { best = pilot.next; since = 0; high = -Infinity; o.onProgress?.(best, n); }
      if (pilot.done) break;
    }
    pilot.carry(knots, replan);
  }
  return { ok: pilot.done, tape, next: pilot.next, seconds: tape.length / 120, states };
}
