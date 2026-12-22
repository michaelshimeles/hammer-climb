/**
 * Two browsers in one room on the running game.
 *
 *   node tests/e2e-rooms.ts [--url http://localhost:4311]
 *
 * Ann swings her hammer with the real mouse, Bob watches. Then Ann closes her
 * tab and comes back. Exits 1 if anything is off.
 */
import assert from 'node:assert/strict';
import { chromium, type BrowserContext, type Page } from 'playwright';
import type { TestHandle } from '../src/client/main.ts';

const flag = process.argv.indexOf('--url');
const url = flag > 0 ? process.argv[flag + 1]! : 'http://localhost:4311';
const room = `e2e${Date.now().toString(36).slice(-6)}`;
/** Rest spot at the end of the first stretch, so there is height to keep. */
const PERCH = [14, 9.42] as const, WATCH_MS = 6000;

type W = Window & { __climb: TestHandle; __rec: [number, number, number, number, number][] };
const started = performance.now(), log = (s: string) => console.log(`${((performance.now() - started) / 1000).toFixed(1).padStart(5)} s  ${s}`);
const until = async <T>(what: string, ask: () => Promise<T | null | undefined | false>, ms = 15_000): Promise<T> => {
  for (const end = performance.now() + ms; ;) {
    const v = await ask();
    if (v) return v;
    if (performance.now() > end) throw new Error(`timed out waiting for: ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
};

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors: string[] = [];

async function open(ctx: BrowserContext): Promise<Page> {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${url}/?room=${room}`);
  await page.waitForFunction(() => '__climb' in window, undefined, { timeout: 25_000 });
  await page.locator('[data-testid=play]:visible').first().click();
  await page.waitForFunction(() => (window as unknown as W).__climb.net.status === 'online', undefined, { timeout: 15_000 });
  return page;
}
async function person(name: string): Promise<BrowserContext> {
  const ctx = await browser.newContext({ viewport: { width: 480, height: 270 } });
  await ctx.addInitScript((n) => {
    if (!localStorage.getItem('hammer-climb.settings')) localStorage.setItem('hammer-climb.settings', JSON.stringify({ name: n, quality: 'low', master: 0 }));
  }, name);
  return ctx;
}
/** What `page` knows about player `id`. */
const seen = (page: Page, id: string) => page.evaluate((i) => {
  const { net } = (window as unknown as W).__climb, p = net.players.get(i);
  return p ? { ...p, pose: net.poseOf(i, performance.now()), timing: net.timingOf(i) } : null;
}, id);

try {
  const annsBrowser = await person('Ann'), bobsBrowser = await person('Bob');
  const bob = await open(bobsBrowser), first = await open(annsBrowser);
  const ann = await first.evaluate(() => (window as unknown as W).__climb.net.myId);
  await until('Bob sees Ann', () => seen(bob, ann));
  log(`both in room ${room}`);

  // Placing Ann also puts her cursor 136 px right of and 93 px above her shoulder. With the mouse here
  // first, the shoulder lands on the middle of the window and the hammer can make full turns around it.
  await first.mouse.move(376, 42);
  await first.waitForTimeout(200);
  await first.evaluate(([x, y]) => (window as unknown as W).__climb.teleport(x, y), PERCH);
  await until('Bob sees Ann on the perch', async () => Math.abs(((await seen(bob, ann))?.pose?.y ?? 0) - PERCH[1]) < 0.3);

  // Each page notes what it draws. Playback lag is measured against Ann's clock, so the two line up exactly.
  await first.evaluate(() => {
    const w = window as unknown as W, step = () => { const s = w.__climb.state(); w.__rec.push([performance.now(), s.x, s.y, s.h, s.r]); requestAnimationFrame(step); };
    w.__rec = [];
    step();
  });
  await bob.evaluate((id) => {
    const w = window as unknown as W, { net } = w.__climb, step = (now: number) => {
      const p = net.poseOf(id, now), t = net.timingOf(id);
      if (p && t) w.__rec.push([now - t.lag, p.x, p.y, p.h, p.r]);
      requestAnimationFrame(step);
    };
    w.__rec = [];
    requestAnimationFrame(step);
  }, ann);

  const t0 = performance.now();
  let moves = 0;
  while (performance.now() - t0 < WATCH_MS) {
    const a = ((performance.now() - t0) / 1000) * 5;
    await first.mouse.move(240 + Math.cos(a) * 95, 135 + Math.sin(a) * 95);
    moves++;
    await first.waitForTimeout(12);
  }
  const truth = await first.evaluate(() => (window as unknown as W).__rec), drawn = await bob.evaluate(() => (window as unknown as W).__rec);
  const timing = (await seen(bob, ann))!.timing!;

  const TAU = 2 * Math.PI, wrap = (d: number) => d - TAU * Math.round(d / TAU);
  const head = (p: number[]) => [p[1]! + Math.cos(p[3]!) * p[4]!, p[2]! + Math.sin(p[3]!) * p[4]!] as const;
  /** Ann's recorded state at a moment on her clock. */
  const real = (ms: number) => {
    const i = truth.findIndex((p) => p[0] > ms);
    if (i < 1) return null;
    const a = truth[i - 1]!, b = truth[i]!, t = (ms - a[0]) / (b[0] - a[0]);
    return a.map((v, k) => v + (k === 3 ? wrap(b[3] - v) : b[k]! - v) * t);
  };
  const off: number[] = [], jumps: number[] = [];
  let turned = 0, wraps = 0;
  for (const [i, p] of drawn.entries()) {
    const r = real(p[0]), q = drawn[i - 1], rq = q && real(q[0]);
    if (!r) continue;
    const [hx, hy] = head(p), [rx, ry] = head(r);
    off.push(Math.hypot(hx - rx, hy - ry));
    if (!q || !rq) continue;
    const [qx, qy] = head(q), [sx, sy] = head(rq);
    jumps.push(Math.hypot(hx - qx - (rx - sx), hy - qy - (ry - sy)));
    turned += Math.abs(wrap(p[3] - q[3]));
    if (Math.abs(p[3] - q[3]) > Math.PI) wraps++;
  }
  const pct = (v: number[], q: number) => v.toSorted((a, b) => a - b)[Math.floor((v.length - 1) * q)]! * 100;
  const back = drawn.filter((p, i) => i && p[0] < drawn[i - 1]![0]).length;
  log(`${moves} mouse moves; Ann drew ${truth.length} frames and Bob ${drawn.length} in ${WATCH_MS / 1000} s; hammer turned ${turned.toFixed(1)} rad on Bob's screen, ${wraps} times across the seam`);
  log(`hammer head on Bob's screen against Ann's own: median ${pct(off, 0.5).toFixed(1)} cm, p95 ${pct(off, 0.95).toFixed(1)} cm; extra jump per frame: median ${pct(jumps, 0.5).toFixed(1)} cm, p95 ${pct(jumps, 0.95).toFixed(1)} cm`);
  log(`playback delay ${timing.delay.toFixed(0)} ms, delivery jitter ${timing.jitter.toFixed(0)} ms, ${back} backward steps in time`);
  assert(turned > 15 && wraps >= 2, 'the hammer should make full turns');
  assert(off.length > 10, 'too few frames to judge');
  assert(pct(off, 0.5) < 15 && pct(jumps, 0.95) < 35, 'motion is not smooth');
  assert.equal(back, 0, 'playback went backward');

  // Leave time for the two-second save, then drop out.
  await until('best reaches Bob', async () => ((await seen(bob, ann))?.best ?? 0) > 8.5);
  await first.waitForTimeout(2200);
  const left = await first.evaluate(() => (window as unknown as W).__climb.state()), before = (await seen(bob, ann))!;
  await first.close();
  await until('Bob sees Ann offline', async () => (await seen(bob, ann))?.online === false);
  log(`Ann closed her tab at ${left.y.toFixed(2)} m, best ${before.best} m; Bob sees her offline`);

  const again = await open(annsBrowser);
  const mine = await again.evaluate(() => { const c = (window as unknown as W).__climb; return { id: c.net.myId, y: c.state().y, best: c.run().best }; });
  const after = await until('Bob sees Ann back', async () => { const s = await seen(bob, ann); return s?.online && s.pose ? s : null; });
  log(`Ann is back: id ${mine.id} (was ${ann}), at ${mine.y.toFixed(2)} m, best ${after.best} m`);
  assert.equal(mine.id, ann);
  assert(after.best >= before.best && mine.best > 8.5, 'best height was lost');
  assert(Math.abs(mine.y - left.y) < 1, 'position was lost');
  assert(Math.abs(after.pose!.y - mine.y) < 1, 'Bob sees her somewhere else');
  assert.equal(await bob.evaluate(() => (window as unknown as W).__climb.net.players.size), 2);
  assert.deepEqual(errors, []);
  log('PASS');
} finally {
  await browser.close();
}
