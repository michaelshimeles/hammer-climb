/**
 * Estimates how hard the mountain is with a clumsy, slow-reacting player.
 *
 *   node tools/playtest.ts              every leg, 8 tries each
 *   node tools/playtest.ts 3 6          only stretches 3 and 6
 *   node tools/playtest.ts calibrate    the reference ledges the model is tuned on
 *
 * This is a MODEL, not a person. It sees the world late, moves its hand at a limited
 * speed, misses what it aims at, considers few options and sometimes slips. It does not
 * learn, tire, panic or read the scenery. Trust it to rank legs, not to give real minutes.
 *
 * Options: --tries N (default 8), --budget S seconds for one call (default 55),
 * --skill new|practised|learned (default new). Results are kept in .artifacts/playtest.json and
 * reused until the leg, the pieces near it, the physics or the model changes, so run it again to add
 * tries. BOT_WORKERS sets parallelism.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { FEEL, METRES_PER_PIXEL } from '../src/shared/config.ts';
import { LEVEL } from '../src/shared/level/index.ts';
import { at, box, rest } from '../src/shared/level/shapes.ts';
import { Sim } from '../src/shared/sim.ts';
import type { Piece, SimState, Vec2, Waypoint } from '../src/shared/types.ts';
import { Pilot, rng } from './bot/pilot.ts';

export interface Skill {
  /** Ticks between something happening and the player acting on it. 120 per second. */
  delay: number;
  /** Ticks between decisions. */
  think: number;
  /** Fastest hand speed, in pixels per tick. */
  hand: number;
  /** Aiming error: a fixed part in metres plus a share of the distance moved. */
  wobble: number;
  miss: number;
  /** Chance per decision of a plain mistake. */
  slip: number;
  /** Mouse paths considered per decision. */
  ideas: number;
}

export const SKILLS: Record<string, Skill> = {
  new: { delay: 22, think: 30, hand: 8, wobble: 0.03, miss: 0.1, slip: 0.05, ideas: 18 },
  practised: { delay: 18, think: 24, hand: 11, wobble: 0.02, miss: 0.06, slip: 0.02, ideas: 30 },
  /** Practised hands that have also worked out the trick of every move. */
  learned: { delay: 18, think: 24, hand: 11, wobble: 0.02, miss: 0.06, slip: 0.02, ideas: 110 },
};

const KNOTS = 3, SEG = 36, HOLD = 60, HORIZON = KNOTS * SEG + HOLD;
/** Seconds before a try that is going nowhere is written off. */
const PATIENCE = 30;
const NEAR = 9;
/** Metres of progress given up per m/s of falling at the end of a plan. */
const FEAR = Number(process.env.FEAR ?? 0.35);
const POOL_SIZE = Math.max(1, Math.min(Number(process.env.BOT_WORKERS ?? 5), Math.floor(availableParallelism() / 2)));

export type Outcome = { end: 'made' | 'fell' | 'stuck'; secs: number; x: number; y: number; /** Times it got somewhere and dropped back without leaving the leg. */ drops: number };
type Path = Float64Array<ArrayBufferLike>;
interface Job { key: string; pieces: Piece[]; route: Waypoint[]; seed: number; skill: Skill }

const near = (pieces: Piece[], x: number, y: number, r: number) => pieces.filter((p) => {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const q of p.pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  return x1 > x - r && x0 < x + r && y1 > y - r && y0 < y + r;
});

/** Mouse travel for one tick toward a cursor target, in whole pixels, y up. */
function reach(cursor: Vec2, tx: number, ty: number, ticksLeft: number, hand: number): [number, number] {
  const n = Math.max(6, ticksLeft);
  let px = (tx - cursor[0]) / METRES_PER_PIXEL / n, py = (ty - cursor[1]) / METRES_PER_PIXEL / n;
  const m = Math.hypot(px, py);
  if (m > hand) { px *= hand / m; py *= hand / m; }
  return [Math.round(px), Math.round(py)];
}

class Player {
  readonly guide: Pilot;
  private readonly pieces: Piece[];
  private readonly route: Waypoint[];
  private readonly skill: Skill;
  private readonly rand: () => number;
  private last: Path | null = null;
  private head: { key: string; sim: Sim; holds: Vec2[] } | null = null;

  constructor(pieces: Piece[], route: Waypoint[], skill: Skill, seed: number) {
    this.pieces = pieces; this.route = route; this.skill = skill;
    this.rand = rng(seed * 7919 + 13);
    this.guide = new Pilot(pieces, route, seed);
  }

  private gauss() {
    return Math.sqrt(-2 * Math.log(1 - this.rand())) * Math.cos(2 * Math.PI * this.rand());
  }

  /** The part of the mountain around the player: something to imagine moves in, and the corners worth hooking. */
  private around(s: SimState) {
    const kx = Math.round(s.x / 4), ky = Math.round(s.y / 4), key = `${kx},${ky}`;
    if (this.head?.key !== key) {
      const pieces = near(this.pieces, kx * 4, ky * 4, NEAR);
      const holds = pieces.flatMap((p) => p.pts).filter(([x, y]) => !solidAt(pieces, x, y + 0.24));
      this.head = { key, holds, sim: new Sim({ pieces, spawn: [s.x, s.y], draft: true }) };
    }
    return this.head;
  }

  /** Over a corner the player can see, down onto it, then pull. */
  private hook(s: SimState, holds: Vec2[]): Path | null {
    const sx = s.x - Math.sin(s.a) * FEEL.shoulderY, sy = s.y + Math.cos(s.a) * FEEL.shoulderY;
    const close = holds.filter(([x, y]) => { const d = Math.hypot(x - sx, y - sy); return d > 0.5 && d < FEEL.reachMax + 0.25; });
    const c = close[Math.floor(this.rand() * close.length)];
    if (!c) return null;
    const x = c[0] - sx, y = c[1] - sy, inward = (this.rand() - 0.5) * 0.4, pull = this.rand() * 0.9 - 0.2;
    return new Float64Array([x + inward, y + 0.3, x + inward, y + 0.05, x * pull, y * pull - this.rand() * 0.9]);
  }

  /** How good a path looks. The climbing bot's judgement, but far more afraid of ending in a fall. */
  private judge(sim: Sim, s: SimState, k: Path): number {
    sim.setState(s);
    const base = this.guide.progress(s.x, s.y);
    let mid = 0, end = 0, worst = 0;
    for (let i = 0; i < HORIZON; i++) {
      const seg = Math.min(KNOTS - 1, Math.floor(i / SEG));
      const [px, py] = reach(sim.cursor(), k[seg * 2]!, k[seg * 2 + 1]!, (seg + 1) * SEG - i, this.skill.hand);
      sim.step(px * METRES_PER_PIXEL, py * METRES_PER_PIXEL);
      if (i % 6 !== 5) continue;
      const p = sim.pose(), g = this.guide.progress(p.x, p.y) - base;
      if (i > HORIZON * 0.5) mid += g;
      if (i >= HORIZON - 18) end += g / 3;
      worst = Math.min(worst, p.y - s.y);
      if (g < -2.5) return -5 + g + i / HORIZON;
    }
    const v = sim.velocity(), goal = this.route[Math.min(this.guide.next, this.route.length - 1)]!;
    return end + mid * 0.03 + Math.min(0, v[1] + 0.5) * FEAR + Math.min(0, worst + 1) * 0.5 - (goal.rest ? 0.02 * Math.hypot(v[0], v[1]) : 0);
  }

  private anywhere(k: Path, i: number) {
    const a = this.rand() * Math.PI * 2, r = Math.sqrt(this.rand()) * FEEL.reachMax;
    k[i * 2] = Math.cos(a) * r; k[i * 2 + 1] = Math.sin(a) * r;
  }

  /** Chooses a path from what the player saw `delay` ticks ago. */
  decide(seen: SimState, cursor: Vec2): Path {
    const s = { ...seen, cx: cursor[0], cy: cursor[1] }, { sim, holds } = this.around(s), n = KNOTS * 2;
    const still = new Float64Array(n);
    for (let i = 0; i < KNOTS; i++) { still[i * 2] = s.cx; still[i * 2 + 1] = s.cy; }
    let best: { k: Path; v: number } = { k: still, v: this.judge(sim, s, still) };
    const consider = (k: Path) => { const v = this.judge(sim, s, k); if (v > best.v) best = { k, v }; };
    if (this.last) consider(this.last);
    const half = Math.ceil(this.skill.ideas / 2);
    for (let j = 0; j < half; j++) {
      const aimed = j % 2 ? this.hook(s, holds) : null, k = aimed ?? new Float64Array(n);
      if (!aimed) for (let i = 0; i < KNOTS; i++) this.anywhere(k, i);
      consider(k);
    }
    for (let j = half; j < this.skill.ideas; j++) consider(best.k.map((v) => v + this.gauss() * 0.35));
    // Remember the rest of the path as the first idea next time.
    const shift = Math.round(this.skill.think / SEG);
    this.last = new Float64Array(n);
    for (let i = 0; i < KNOTS; i++) { const j = Math.min(KNOTS - 1, i + shift); this.last[i * 2] = best.k[j * 2]!; this.last[i * 2 + 1] = best.k[j * 2 + 1]!; }
    return best.k;
  }

  /** Where the hand really goes when it aims at (x, y). */
  aim(x: number, y: number, cursor: Vec2): Vec2 {
    const d = Math.hypot(x - cursor[0], y - cursor[1]), sd = this.skill.wobble + this.skill.miss * d;
    const bad = this.rand() < this.skill.slip ? 0.45 : 0;
    return [x + this.gauss() * (sd + bad), y + this.gauss() * (sd + bad)];
  }

  shake(): Path {
    const k = new Float64Array(KNOTS * 2);
    for (let i = 0; i < KNOTS; i++) this.anywhere(k, i);
    this.last = null;
    return k;
  }
}

const solidAt = (pieces: Piece[], x: number, y: number) => pieces.some(({ pts }) => {
  let odd = false;
  pts.forEach((a, i) => { const b = pts.at(i - 1)!; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd; });
  return odd;
});
/** Sitting still at a rest, with the hammer pulled in where the usual pose would bury it in a wall. */
function sitting(pieces: Piece[], w: Waypoint): SimState {
  const s = Sim.restState(w.x, w.y), buried = [0.8, 0.95, 1.1, 1.25].some((r) => solidAt(pieces, w.x + Math.cos(s.h) * r, w.y + FEEL.shoulderY + Math.sin(s.h) * r));
  return buried ? { ...s, h: 1.4, r: 0.4, cx: Math.cos(1.4) * 0.4, cy: Math.sin(1.4) * 0.4 } : s;
}

/** One try at one leg, from sitting still at its start until it is made, lost or given up on. */
export function attempt(job: Omit<Job, 'key'>, watch?: (s: SimState) => void): Outcome {
  const { pieces, route, skill } = job, a = route[0]!, b = route.at(-1)!;
  const sim = new Sim({ pieces, spawn: [a.x, a.y] }), p = new Player(pieces, route, skill, job.seed);
  sim.setState(sitting(pieces, a));
  for (let i = 0; i < 60; i++) sim.step(0, 0);
  const seen: SimState[] = [sim.getState()], floor = Math.min(...route.map((w) => w.y)) - 0.8;
  let calm = 0, there = 0, high = -Infinity, flat = 0, lost = false, drops = 0, peak = 0, trough = 0;
  const start = p.guide.progress(a.x, a.y);
  const out = (end: Outcome['end'], t: number): Outcome => { const s = sim.pose(); return { end, secs: Math.round(t / 12) / 10, x: Math.round(s.x * 100) / 100, y: Math.round(s.y * 100) / 100, drops }; };
  let k: Path = new Float64Array(KNOTS * 2), i = 0, len = 0, aimed: Vec2 = [0, 0], seg = -1;
  for (let t = 1; t < (PATIENCE + 20) * 120; t++) {
    if (!lost && t > PATIENCE * 120) return out('stuck', t);
    if (!lost && i >= len) {
      const s = seen[Math.max(0, seen.length - 1 - skill.delay)]!;
      const gain = p.guide.progress(s.x, s.y);
      if (gain > high + 0.15) { high = gain; flat = 0; } else flat += len;
      const stumped = flat > 420;
      if (stumped) { flat = 0; high = -Infinity; }
      k = stumped ? p.shake() : p.decide(s, sim.cursor());
      len = stumped ? 60 : skill.think; i = 0; seg = -1;
    }
    let move: [number, number] = [0, 0];
    if (!lost) {
      const now = Math.min(KNOTS - 1, Math.floor(i / SEG));
      if (now !== seg) { seg = now; aimed = p.aim(k[seg * 2]!, k[seg * 2 + 1]!, sim.cursor()); }
      move = reach(sim.cursor(), aimed[0], aimed[1], (seg + 1) * SEG - i, skill.hand);
      i++;
    }
    sim.step(move[0] * METRES_PER_PIXEL, move[1] * METRES_PER_PIXEL);
    const s = sim.getState(), v = Math.hypot(s.vx, s.vy);
    seen.push(s);
    watch?.(s);
    if (seen.length > 60) seen.shift();
    p.guide.observe(s);
    const along = p.guide.progress(s.x, s.y) - start;
    // A go counts once it has gained 0.8 m, and ends when most of that is gone again.
    if (peak - trough > 0.8 && along < trough + (peak - trough) * 0.3) { drops++; trough = peak = along; }
    peak = Math.max(peak, along);
    if (peak - trough < 0.8) trough = Math.min(trough, along);
    calm = v < 0.25 ? calm + 1 : 0;
    there = Math.hypot(s.x - b.x, s.y - b.y) < Math.max(b.r ?? 0.6, 0.6) && v < 1.5 ? there + 1 : 0;
    if (there > 48) return out('made', t);
    if (s.y < floor - 3.2) lost = true;
    if (s.y < floor && calm > 100) return out('fell', t);
  }
  return out('fell', (PATIENCE + 20) * 120);
}

if (!isMainThread && parentPort && workerData === 'playtest') {
  const port = parentPort;
  port.on('message', (j: Job) => port.postMessage({ key: j.key, r: attempt(j) }));
} else if (isMainThread && process.argv[1]?.endsWith('playtest.ts')) await main();

export function legsOf(route: Waypoint[]): Waypoint[][] {
  const legs: Waypoint[][] = [];
  let from = 0;
  route.forEach((w, i) => { if (i > 0 && (w.rest || i === route.length - 1)) { legs.push(route.slice(from, i + 1)); from = i; } });
  return legs;
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (n: string, d: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args.splice(i, 2)[1]! : d; };
  const tries = Number(opt('tries', '8')), budget = Number(opt('budget', '55')) * 1000, level = opt('skill', 'new');
  const skill = SKILLS[level]!, t0 = performance.now();
  const FILE = '.artifacts/playtest.json';
  mkdirSync('.artifacts', { recursive: true });
  const book: Record<string, Outcome[]> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
  const salt = JSON.stringify(['holds', skill, FEAR, KNOTS, SEG, HOLD, PATIENCE, FEEL, readFileSync(new URL('../src/shared/sim.ts', import.meta.url), 'utf8'), process.env.PLAYTEST_TAG ?? '']);

  interface Leg { name: string; section: number; route: Waypoint[]; pieces: Piece[]; key: string }
  const legs: Leg[] = [];
  const add = (name: string, section: number, route: Waypoint[], pieces: Piece[]) => {
    const local = pieces.filter((p) => route.some((w) => near([p], w.x, w.y, 6).length));
    const key = createHash('sha1').update(salt + (sitting(pieces, route[0]!).r < 1 ? 'pulled in' : '') + JSON.stringify([route, local.map((p) => [p.pts, p.surface])])).digest('hex').slice(0, 16);
    legs.push({ name, section, route, pieces, key });
  };
  if (args[0] === 'calibrate') {
    const ground = box('ground', 0, -5, 200, 10);
    for (const h of [0.6, 1.2, 1.8]) add(`ledge ${h} m`, 0, [rest(0, 0.42), at(1.1, h + 0.7), rest(2.2, h + 0.42)], [ground, box('ledge', 11.4, h / 2 - 0.5, 20, h + 1)]);
    add('gap 1.2 m', 0, [rest(0, 0.42), at(1.4, 1.1), rest(2.8, 0.42)], [box('left', -9.4, -0.5, 20, 1), box('right', 11.8, -0.5, 20, 1), box('pit', 0, -5, 200, 1)]);
  } else {
    const only = args.filter((a) => /^\d+$/.test(a)).map(Number);
    LEVEL.sections.forEach((s, i) => legsOf(s.route).forEach((route, j) => { if (!only.length || only.includes(i + 1)) add(`${i + 1}.${j}`, i + 1, route, LEVEL.pieces); }));
  }

  const queue: Job[] = [];
  for (let n = 0; n < tries; n++) for (const l of legs) if ((book[l.key]?.length ?? 0) <= n) queue.push({ key: l.key, pieces: l.pieces, route: l.route, seed: n + 1, skill });
  const asked = queue.length;
  await Promise.all(Array.from({ length: Math.min(POOL_SIZE, queue.length) }, async () => {
    const w = new Worker(new URL(import.meta.url), { workerData: 'playtest' });
    for (let j = queue.shift(); j; j = queue.shift()) {
      const left = budget - (performance.now() - t0);
      if (left < 500) { queue.unshift(j); break; }
      w.postMessage(j);
      let timer: NodeJS.Timeout | undefined;
      const r = await Promise.race([
        new Promise<{ key: string; r: Outcome }>((ok, no) => { w.removeAllListeners(); w.once('message', ok); w.once('error', no); }),
        new Promise<null>((ok) => { timer = setTimeout(() => ok(null), left); }),
      ]);
      clearTimeout(timer);
      if (!r) { queue.unshift(j); break; }
      (book[r.key] ??= []).push(r.r);
    }
    await w.terminate();
  }));
  writeFileSync(FILE, JSON.stringify(book));

  console.log(`Model of a ${level} player, not a person. "per go" counts every time it gained 0.8 m and lost most of it again.`);
  console.log('leg    from            to              tries  made  fell stuck  per go  s/success  usual loss  worst loss');
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
  for (const l of legs) {
    const o = (book[l.key] ?? []).slice(0, Math.max(tries, 1) * 10), a = l.route[0]!, b = l.route.at(-1)!;
    if (!o.length) { console.log(`${l.name.padEnd(6)} no tries yet`); continue; }
    const made = o.filter((r) => r.end === 'made'), fell = o.filter((r) => r.end === 'fell');
    const loss = fell.map((r) => a.y - r.y).sort((x, y) => x - y), pct = (n: number) => `${Math.round((n / o.length) * 100)}%`.padStart(5);
    const at2 = (w: Waypoint) => `${w.x.toFixed(1)},${w.y.toFixed(1)}`.padEnd(15);
    console.log(`${l.name.padEnd(6)} ${at2(a)} ${at2(b)} ${String(o.length).padStart(5)} ${pct(made.length)} ${pct(fell.length)} ${pct(o.length - made.length - fell.length)} ${`${Math.round((made.length / (o.length + mean(o.map((r) => r.drops)) * o.length)) * 100)}%`.padStart(7)} ${(made.length ? (mean(o.map((r) => r.secs)) * o.length / made.length).toFixed(0) : 'never').padStart(9)} ${(loss.length ? `${loss[loss.length >> 1]!.toFixed(1)} m` : '-').padStart(11)} ${(loss.length ? `${loss.at(-1)!.toFixed(1)} m` : '-').padStart(11)}`);
  }
  if (args[0] !== 'calibrate') whole(legs, book);
  console.log(`${asked - queue.length} new tries, ${queue.length} left to run, ${((performance.now() - t0) / 1000).toFixed(0)} s`);
}

/**
 * Plays the whole climb many times by drawing from the recorded tries, with every fall resuming where it landed.
 * People get better at a move by repeating it, so a leg's chance of failing halves every few tries at it. How many
 * is a guess and the answer depends on it, so use this to compare layouts and do not quote the hours.
 */
function whole(legs: { route: Waypoint[]; key: string; section: number }[], book: Record<string, Outcome[]>) {
  const all = legsOf(LEVEL.route);
  if (legs.length !== all.length || legs.some((l) => !book[l.key]?.length)) return;
  const resume = (x: number, y: number) => {
    let best = 0, d = Infinity;
    all.forEach((leg, i) => { for (const w of leg.slice(0, -1)) { const e = Math.hypot(w.x - x, (w.y - y) * (w.y > y + 0.8 ? 3 : 1)); if (e < d) { d = e; best = i; } } });
    return best;
  };
  const from = legs.map((l) => book[l.key]!.map((o) => ({ ...o, to: o.end === 'fell' ? resume(o.x, o.y) : -1 })));
  const good = from.map((o) => { const m = o.filter((r) => r.end === 'made'); return m.length ? m : [{ secs: 10 }]; });
  const rand = rng(5), runs = 300, pick = <T>(a: T[]) => a[Math.floor(rand() * a.length)]!;
  for (const halves of [4, 8, 16]) {
    const hours: number[] = [], spent = new Array<number>(10).fill(0);
    let resets = 0;
    for (let r = 0; r < runs; r++) {
      const tried = new Array<number>(legs.length).fill(0);
      let i = 0, t = 0;
      while (i < legs.length && t < 3600 * 100) {
        const o = pick(from[i]!), learned = o.end !== 'made' && rand() > 0.5 ** (tried[i]!++ / halves);
        const secs = learned ? pick(good[i]!).secs : o.secs;
        t += secs; spent[legs[i]!.section]! += secs;
        if (learned || o.end === 'made') i++;
        else if (o.end === 'fell') { if (i > 25 && o.to < 8) resets++; i = o.to; }
      }
      hours.push(t / 3600);
    }
    hours.sort((a, b) => a - b);
    const q = (f: number) => hours[Math.floor(f * (runs - 1))]!.toFixed(1);
    console.log(`Whole climb if failing halves every ${halves} failures: median ${q(0.5)} h, middle half ${q(0.25)} to ${q(0.75)} h, sent back to the garden ${(resets / runs).toFixed(1)} times. Minutes by stretch: ${spent.slice(1).map((s) => (s / runs / 60).toFixed(0)).join(' ')}`);
  }
}
