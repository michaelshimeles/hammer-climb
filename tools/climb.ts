/**
 * Proves the mountain can be climbed with mouse movement alone.
 *
 *   node tools/climb.ts 3              check stretch 3, leg by leg, and draw it
 *   node tools/climb.ts 3 --draw       only draw it
 *   node tools/climb.ts tape           extend the bottom-to-top recording, resuming where it stopped
 *
 * Options: --seeds N (default 3), --limit S seconds of real time per attempt (default 25),
 * --budget S seconds for one call (default 55; it always prints what it has). BOT_WORKERS sets parallelism.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { METRES_PER_PIXEL } from '../src/shared/config.ts';
import { LEVEL } from '../src/shared/level/index.ts';
import { Sim } from '../src/shared/sim.ts';
import type { SimState, Waypoint } from '../src/shared/types.ts';
import type { Tape } from './bot/pilot.ts';
import { runGroups, type Job } from './bot/pool.ts';
import { filmSvg, savePng } from './film.ts';

const args = process.argv.slice(2);
const flag = (name: string, d: number) => { const i = args.indexOf(`--${name}`); return i >= 0 ? Number(args[i + 1]) : d; };
const seeds = flag('seeds', 3), limit = flag('limit', 25), budget = flag('budget', 55);
const t0 = performance.now();
const wall = () => (performance.now() - t0) / 1000;
mkdirSync('.artifacts', { recursive: true });

/** Splits a route at its rest spots. Each leg starts and ends sitting still. */
function legsOf(route: Waypoint[]): Waypoint[][] {
  const legs: Waypoint[][] = [];
  let from = 0;
  route.forEach((w, i) => { if (i > 0 && (w.rest || i === route.length - 1)) { legs.push(route.slice(from, i + 1)); from = i; } });
  return legs;
}

async function section(n: number) {
  const s = LEVEL.sections[n - 1];
  if (!s) throw new Error(`No stretch ${n}`);
  const xs = [...s.pieces.flatMap((p) => p.pts.map((q) => q[0])), ...s.route.map((w) => w.x)].filter((x) => Math.abs(x) < 45);
  const ys = [...s.route.map((w) => w.y)];
  const view = { x0: Math.max(Math.min(...xs) - 1, -25), x1: Math.min(Math.max(...xs) + 1, 45), y0: Math.min(...ys) - 2.5, y1: Math.max(...ys) + 3 };
  const px = Math.min(110, 1900 / (view.x1 - view.x0));
  const wps = s.route.map((w) => [w.x, w.y] as const);
  const file = `.artifacts/section-${String(n).padStart(2, '0')}.png`;
  if (args.includes('--draw')) {
    await savePng([filmSvg(LEVEL.pieces, [], view, px, wps)], file);
    console.log('drew', file);
    return;
  }
  const legs = legsOf(s.route);
  const groups = legs.map((route) => Array.from({ length: seeds }, (_, k): Job => ({ pieces: LEVEL.pieces, route, seed: k + 1, patience: 14, wallLimit: limit })));
  const rs = await runGroups(groups, undefined, undefined, budget * 1000);
  let bad = 0;
  rs.forEach((r, i) => {
    if (!r) { bad++; console.log(`leg ${i} NOT FINISHED inside the budget`); return; }
    const a = legs[i]![0]!, b = legs[i]!.at(-1)!;
    if (!r.ok) bad++;
    console.log(`leg ${i} (${a.x.toFixed(1)},${a.y.toFixed(1)}) -> (${b.x.toFixed(1)},${b.y.toFixed(1)})  ${r.ok ? `OK ${r.seconds.toFixed(1)}s of play` : `STUCK heading for waypoint ${r.next}/${legs[i]!.length - 1} (${legs[i]![Math.min(r.next, legs[i]!.length - 1)]!.x.toFixed(1)},${legs[i]![Math.min(r.next, legs[i]!.length - 1)]!.y.toFixed(1)})`}`);
  });
  const frames = rs.flatMap((r) => (r?.states ?? []).filter((_, i) => i % 5 === 0).slice(-60));
  await savePng([filmSvg(LEVEL.pieces, frames.map((f) => ({ ...f, label: '' })), view, px, wps)], file);
  console.log(`${bad ? `${bad} leg(s) unproven` : 'all legs proven'} in ${wall().toFixed(0)}s, drawing in ${file}`);
  process.exitCode = bad ? 1 : 0;
}

interface TapeFile { legs: { to: [number, number]; ticks: string }[] }
const TAPE = 'tests/fixtures/climb.json';
const encode = (t: Tape) => t.map((p) => p.join(',')).join(' ');
const decode = (s: string): Tape => s.split(' ').map((p) => p.split(',').map(Number) as [number, number]);

async function tape() {
  mkdirSync('tests/fixtures', { recursive: true });
  const legs = legsOf(LEVEL.route);
  const old: TapeFile = existsSync(TAPE) ? JSON.parse(readFileSync(TAPE, 'utf8')) : { legs: [] };
  const sim = new Sim({ pieces: LEVEL.pieces, spawn: LEVEL.spawn, bellId: LEVEL.bellId });
  const kept: TapeFile = { legs: [] };
  const reached = (s: SimState, w: Waypoint) => Math.hypot(s.x - w.x, s.y - w.y) < (w.r ?? 0.6) + 0.02;
  const play = (t: Tape) => { for (const [x, y] of t) sim.step(x * METRES_PER_PIXEL, -y * METRES_PER_PIXEL); };
  // Replay what we have. Everything after the first leg that no longer lands is redone.
  let resume = sim.getState();
  const history: Tape[] = [];
  for (const [i, leg] of old.legs.entries()) {
    const t = decode(leg.ticks);
    play(t);
    if (!legs[i] || !reached(sim.getState(), legs[i]!.at(-1)!)) break;
    kept.legs.push(leg); history.push(t); resume = sim.getState();
  }
  console.log(`kept ${kept.legs.length}/${legs.length} legs`);
  let fails = 0, seedBase = 100;
  while (kept.legs.length < legs.length && wall() < budget && fails < 12) {
    const i = kept.legs.length;
    seedBase += 10;
    const jobs = Array.from({ length: Math.max(seeds, 6) }, (_, k): Job => ({ pieces: LEVEL.pieces, route: legs[i]!, start: resume, seed: seedBase + k, patience: 14, wallLimit: limit }));
    const [r] = await runGroups([jobs]);
    // Rebuild from the very start so the recording never depends on a teleport.
    const replay = new Sim({ pieces: LEVEL.pieces, spawn: LEVEL.spawn, bellId: LEVEL.bellId });
    const run = (ts: Tape[]) => { for (const t of ts) for (const [x, y] of t) replay.step(x * METRES_PER_PIXEL, -y * METRES_PER_PIXEL); return replay.getState(); };
    const w = legs[i]!.at(-1)!;
    // Let the pot settle before the next leg, so legs hand over at rest and saves look natural.
    const settled: Tape = r?.ok ? [...r.tape, ...Array.from({ length: 40 }, (): [number, number] => [0, 0])] : [];
    const end = run([...history, settled]);
    if (!r?.ok || !reached(end, w)) {
      fails++;
      console.log(`leg ${i} ${r?.ok ? 'did not stay put' : `stuck at waypoint ${r?.next}/${legs[i]!.length - 1}`}, try ${fails}  [${wall().toFixed(0)}s]`);
      // Twice in a row from the same spot: the starting position is probably poor, so redo the leg before it.
      if (fails % 2 === 0 && history.length) {
        history.pop(); kept.legs.pop();
        const back = new Sim({ pieces: LEVEL.pieces, spawn: LEVEL.spawn, bellId: LEVEL.bellId });
        for (const t of history) for (const [x, y] of t) back.step(x * METRES_PER_PIXEL, -y * METRES_PER_PIXEL);
        resume = back.getState();
      }
      continue;
    }
    fails = 0;
    history.push(settled); resume = end;
    kept.legs.push({ to: [w.x, w.y], ticks: encode(settled) });
    writeFileSync(TAPE, JSON.stringify(kept));
    console.log(`leg ${i} OK ${(settled.length / 120).toFixed(1)}s of play, now at ${end.y.toFixed(1)} m  [${wall().toFixed(0)}s]`);
  }
  if (kept.legs.length < legs.length) process.exitCode = 1;
  else {
    const all = new Sim({ pieces: LEVEL.pieces, spawn: LEVEL.spawn, bellId: LEVEL.bellId });
    let rang = false;
    for (const [x, y] of history.flat()) { all.step(x * METRES_PER_PIXEL, -y * METRES_PER_PIXEL); rang ||= all.events.some((e) => e.type === 'bell'); }
    console.log(rang ? 'and it rings the bell' : 'it stops short of the bell, which tests/e2e-climb.ts will ring');
  }
  console.log(`${kept.legs.length}/${legs.length} legs, ${(history.reduce((n, t) => n + t.length, 0) / 120).toFixed(0)}s of play`);
}

if (args[0] === 'tape') await tape();
else await section(Number(args[0]));
