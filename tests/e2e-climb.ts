/**
 * Climbs the whole mountain in a real browser, from the garden to the bell, with nothing but mouse movement.
 *
 *   node tests/e2e-climb.ts [--url http://localhost:4310] [--budget 400] [--save]
 *
 * It opens a fresh game, presses Play and sends pointer events to the game's canvas, one per physics tick. They go
 * through the same input code as a hand on a mouse, at sensitivity 1. No teleport, no saved position, no undo. The clock runs as fast as the machine allows and drawing
 * is off.
 *
 * Engines round sines a little differently, which grows into a missed hook after half a minute, so a recording only
 * repeats in the browser that made it. For each leg this tries the moves in tests/fixtures/climb.json, then small
 * changes of them, then has the bot plan the leg afresh. Moves are rehearsed in a copy of the physics in the same
 * browser before the game gets them. With --save the moves that worked replace the recording, and the next run in the
 * same browser takes seconds instead of minutes. Everything sent is also kept in .artifacts/climb-browser.json, for
 * tools/clip.ts.
 *
 * Exits 1 unless the bell rings.
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { build } from 'vite';
import type { TestHandle } from '../src/client/main.ts';
import { METRES_PER_PIXEL } from '../src/shared/config.ts';
import { LEVEL, heightOf } from '../src/shared/level/index.ts';
import { Sim } from '../src/shared/sim.ts';
import type { SimState, Waypoint } from '../src/shared/types.ts';
import { rng, type Tape } from '../tools/bot/pilot.ts';
import { runGroups, type Job } from '../tools/bot/pool.ts';
import type { Rehearsal } from '../tools/bot/rehearse.ts';

const opt = (n: string, d: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1]! : d; };
const url = opt('url', 'http://localhost:4310'), budget = Number(opt('budget', '400')) * 1000;
const recorded = (JSON.parse(readFileSync('tests/fixtures/climb.json', 'utf8')) as { legs: { ticks: string }[] }).legs
  .map((l) => l.ticks.split(' ').map((p) => p.split(',').map(Number) as [number, number]));
const legs: Waypoint[][] = [];
LEVEL.route.reduce((from, w, i) => { if (i === 0 || (!w.rest && i < LEVEL.route.length - 1)) return from; legs.push(LEVEL.route.slice(from, i + 1)); return i; }, 0);
assert.equal(recorded.length, legs.length, 'the recording is for another mountain; run node tools/climb.ts tape');

const near = (s: SimState, w: Waypoint) => Math.hypot(s.x - w.x, s.y - w.y) < (w.r ?? 0.6);
const shadow = new Sim({ pieces: LEVEL.pieces, spawn: LEVEL.spawn, bellId: LEVEL.bellId });
/** True if these moves work out from here and from a hair to either side, so rounding cannot spoil them. */
function lands(from: SimState, tape: Tape, to: Waypoint | 'bell'): boolean {
  return [0, 2e-4, -2e-4].every((e) => {
    shadow.setState({ ...from, x: from.x + e, y: from.y + Math.abs(e) });
    let rang = false;
    for (const [x, y] of tape) { shadow.step(x * METRES_PER_PIXEL, -y * METRES_PER_PIXEL); rang ||= shadow.events.some((v) => v.type === 'bell'); }
    if (to === 'bell') return rang;
    for (let t = 0; t < 40; t++) shadow.step(0, 0);
    return near(shadow.getState(), to);
  });
}
const REST: Tape = Array.from({ length: 40 }, () => [0, 0]);
type How = 'recorded' | 'adjusted' | 'planned';
/** Moves for leg `i` that should land, best first. */
async function* ideas(from: SimState, i: number, seed: number): AsyncGenerator<{ tape: Tape; how: How }> {
  const base = recorded[i]!, to = legs[i]!.at(-1)!, r = rng(seed);
  yield { tape: base, how: 'recorded' };
  let found = 0;
  for (const t0 = performance.now(); performance.now() - t0 < 1500 && found < 4;) {
    // The same moves with a few pixels of difference here and there.
    const every = 8 + Math.floor(r() * 40), size = 1 + r() * 3;
    let kx = 0, ky = 0;
    const tape = base.map(([x, y], t): [number, number] => {
      if (t % every === 0) { kx = Math.round((r() - 0.5) * size); ky = Math.round((r() - 0.5) * size); }
      return x || y ? [x + kx, y + ky] : [0, 0];
    });
    if (lands(from, tape, to)) { found++; yield { tape, how: 'adjusted' }; }
  }
  for (let round = 0; round < 3; round++) {
    const jobs = Array.from({ length: 12 }, (_, k): Job => ({ pieces: LEVEL.pieces, route: legs[i]!, start: from, seed: (seed * 10 + round) * 100 + k, patience: 14, wallLimit: 20 }));
    const [run] = await runGroups([jobs]);
    if (run?.ok) yield { tape: [...run.tape, ...REST], how: 'planned' };
  }
}

/** From the last rest, a swing that rings the bell. */
function* swings(from: SimState, seed: number): Generator<Tape> {
  const r = rng(seed);
  for (const t0 = performance.now(); performance.now() - t0 < 20_000;) {
    const tape: Tape = Array.from({ length: 3 }, () => [Math.round((r() - 0.5) * 22), Math.round((r() - 0.5) * 22)] as const).flatMap(([x, y]) => Array.from({ length: 24 }, (): [number, number] => [x, y]));
    if (lands(from, tape, 'bell')) yield tape;
  }
}

type W = Window & { __climb: TestHandle; __rehearsal: Rehearsal };
const bundle = await build({ configFile: false, logLevel: 'error', build: { write: false, lib: { entry: 'tools/bot/rehearse.ts', formats: ['iife'], name: 'rehearse', fileName: 'rehearse' } } });
const rehearsal = (Array.isArray(bundle) ? bundle[0]! : bundle as Extract<typeof bundle, { output: unknown }>).output[0].code;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => '__climb' in window && (window as unknown as W).__climb.stage.ready, undefined, { timeout: 40_000 });
  await page.evaluate(() => { const c = (window as unknown as W).__climb; c.manual(true); c.stage.render = () => {}; });
  await page.locator('[data-testid=play]:visible').first().click();
  // The game ignores a jump right after the browser takes the mouse.
  await page.waitForTimeout(400);
  let at = await page.evaluate(() => (window as unknown as W).__climb.state());
  assert.deepEqual([at.x, at.y, at.tick], [...LEVEL.spawn, 0], 'the climb must start at the bottom');

  await page.evaluate(rehearsal);
  const sent: Tape[] = [], count: Record<How, number> = { recorded: 0, adjusted: 0, planned: 0 };
  const t0 = performance.now(), clock = () => `${((performance.now() - t0) / 1000).toFixed(0)} s`;
  /** Sends moves to the game as pointer events. */
  const play = async (tape: Tape) => {
    at = await page.evaluate((t) => { const w = window as unknown as W; w.__rehearsal.keep(t); return w.__climb.feed(t); }, tape);
    sent.push(tape);
  };
  const rehearse = (tape: Tape) => page.evaluate((t) => (window as unknown as W).__rehearsal.try(t), tape);
  const finished = () => page.evaluate(() => (window as unknown as W).__climb.run().finished);
  /** The moves that did each leg, shuffles included. */
  const done: Tape[] = [];
  let dropped = 0, shuffles = 0, extra: Tape = [];
  for (let i = 0, seed = 1; i < legs.length; seed++) {
    let good = false;
    for await (const { tape, how } of ideas(at, i, seed)) {
      assert(performance.now() - t0 < budget, `out of time on leg ${i + 1} at ${heightOf(at.y).toFixed(1)} m`);
      const { end } = await rehearse(tape);
      if (!near(end, legs[i]!.at(-1)!)) { dropped++; continue; }
      await play(tape);
      if (!await finished()) assert.deepEqual(at, end, 'the game must do what the rehearsal did');
      count[how]++;
      done[i] = [...extra, ...tape];
      extra = [];
      good = true;
      break;
    }
    if (good) {
      i++;
      if (i % 8 === 0 || i === legs.length) console.log(`leg ${String(i).padStart(2)}/${legs.length}  ${heightOf(at.y).toFixed(1).padStart(5)} m  ${clock()}`);
      continue;
    }
    // An awkward spot. Shuffle about a little, as a person would, and look again from there.
    const r = rng(seed * 7), was = i;
    const shuffle: Tape = [...Array.from({ length: 4 }, () => [Math.round((r() - 0.5) * 9), Math.round((r() - 0.5) * 9)] as const).flatMap(([x, y]) => Array.from({ length: 30 }, (): [number, number] => [x, y])), ...REST, ...REST];
    await play(shuffle);
    const gap = (k: number) => Math.hypot(legs[k]![0]!.x - at.x, legs[k]![0]!.y - at.y);
    i = legs.map((_, k) => k).filter((k) => k <= i).reduce((a, k) => (gap(k) <= gap(a) ? k : a), 0);
    extra = [...done.splice(i, was - i).flat(), ...extra, ...shuffle];
    shuffles++;
    console.log(`shuffled to ${at.x.toFixed(2)}, ${at.y.toFixed(2)}, going on from leg ${i + 1}  ${clock()}`);
  }
  // At the top. The climb is only over when the hammer strikes the bell.
  for (const tape of swings(at, 1)) {
    if (await finished()) break;
    if (!(await rehearse(tape)).rang) continue;
    await play(tape);
    done.push([...done.pop()!, ...tape]);
  }
  assert(await finished(), 'the bell must ring');
  const { best, time } = await page.evaluate(() => { const { best, time } = (window as unknown as W).__climb.run(); return { best, time }; });
  await page.waitForSelector('[data-screen=ending]:not([hidden])', { timeout: 40_000 });
  assert.deepEqual(errors, []);
  mkdirSync('.artifacts', { recursive: true });
  writeFileSync('.artifacts/climb-browser.json', JSON.stringify(sent));
  if (process.argv.includes('--save')) writeFileSync('tests/fixtures/climb.json', JSON.stringify({ legs: done.map((t, k) => ({ to: [legs[k]!.at(-1)!.x, legs[k]!.at(-1)!.y], ticks: t.map((p) => p.join(',')).join(' ') })) }));
  console.log(`PASS  rang the bell at ${best.toFixed(1)} m after ${time.toFixed(0)} s of play, ${sent.reduce((n, t) => n + t.length, 0)} physics ticks`);
  console.log(`legs sent as recorded ${count.recorded}, adjusted ${count.adjusted}, planned afresh ${count.planned}; ideas dropped in rehearsal ${dropped}, shuffles ${shuffles}; took ${clock()}`);
} finally {
  await browser.close();
}
