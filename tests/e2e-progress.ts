/**
 * Falls off the mountain in the real game and shows that the height is really gone, whatever the player tries.
 *
 *   node tests/e2e-progress.ts [--url http://localhost:4311]
 *
 * The climb starts from a saved rest at 59 m. Real mouse flicks push the pot over the edge. Halfway down the page is
 * paused, reloaded and killed, and each time the climber must be exactly where it was, still falling. An old tab that
 * was open before the fall must not bring the height back. Exits 1 if anything is off.
 */
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright';
import type { TestHandle } from '../src/client/main.ts';
import { JOINTS } from '../src/shared/level/joints.ts';
import type { SimState } from '../src/shared/types.ts';

const flag = process.argv.indexOf('--url');
const url = flag > 0 ? process.argv[flag + 1]! : 'http://localhost:4311';
/** A rest near the top of the organ. There is one ledge 2 m under it, then nothing for 5 m or more. */
const X = 0.46, Y = 59.68, BASE = JOINTS[0]![1];

type W = Window & { __climb: TestHandle };
const started = performance.now(), log = (s: string) => console.log(`${((performance.now() - started) / 1000).toFixed(1).padStart(5)} s  ${s}`);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 640, height: 640 } });
// Someone saving a file must not reload the page halfway through.
await ctx.routeWebSocket((u) => u.pathname !== '/ws', () => {});
const errors: string[] = [];

/** Waits for the game and stops the drawing, which is slow in software. Physics, input and saving are untouched. */
async function ready(page: Page) {
  await page.waitForFunction(() => '__climb' in window, undefined, { timeout: 30_000 });
  await page.evaluate(() => {
    const { stage, state } = (window as unknown as W).__climb;
    stage.render = () => {};
    // Runs after the game's own save, in the same moment, so this is the truth the save has to match.
    window.addEventListener('pagehide', () => sessionStorage.setItem('left', JSON.stringify(state())));
  });
}
async function open(): Promise<Page> {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await ready(page);
  return page;
}
const state = (page: Page) => page.evaluate(() => (window as unknown as W).__climb.state());
const run = (page: Page) => page.evaluate(() => (window as unknown as W).__climb.run());
const left = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('left')!) as SimState);
/** Every number of the physics state agrees. The hammer's reach is worked out from two bodies, so the last digit may differ. */
function same(a: SimState, b: SimState, why: string) {
  for (const k of Object.keys(b) as (keyof SimState)[]) assert(Math.abs(a[k] - b[k]) < 1e-9, `${why}: ${k} is ${a[k]}, not ${b[k]}`);
}
const height = (s: SimState) => `${(s.y - BASE).toFixed(2)} m`;
async function play(page: Page, button = 'play') {
  await page.locator(`[data-testid=${button}]:visible`).first().click();
  await page.waitForFunction(() => !document.querySelector('[data-screen]:not([hidden])'), undefined, { timeout: 15_000 });
}
/** Flicks the mouse about until the climber is dropping fast, past the ledge 2 m under `from`. The page reloads itself at that moment. */
async function fallAndReload(page: Page, from: number) {
  let done = false;
  page.once('load', () => { done = true; });
  await page.evaluate((from) => {
    const { state } = (window as unknown as W).__climb;
    const watch = setInterval(() => { const s = state(); if (s.y < from - 2.5 && s.vy < -4) { clearInterval(watch); location.reload(); } }, 4);
  }, from);
  for (const t0 = performance.now(); !done;) {
    assert(performance.now() - t0 < 45_000, 'the climber never fell');
    const a = Math.random() * 6.28, d = 60 + Math.random() * 200;
    await page.mouse.move(320 + Math.cos(a) * d, 320 + Math.sin(a) * d);
    await page.waitForTimeout(250);
  }
}
async function rest(page: Page): Promise<SimState> {
  let before = await state(page);
  for (let calm = 0; calm < 4;) {
    await page.waitForTimeout(150);
    const s = await state(page);
    calm = Math.hypot(s.x - before.x, s.y - before.y) < 0.004 ? calm + 1 : 0;
    before = s;
  }
  return before;
}

try {
  const seed = await ctx.newPage();
  await seed.goto(`${url}/icon.svg`);
  await seed.evaluate(([x, y, best]) => {
    localStorage.setItem('hammer-climb.settings', '{"quality":"low","master":0}');
    localStorage.setItem('hammer-climb.save', JSON.stringify({ v: 1, time: 600, best, fallen: 0, biggestFall: 0, finished: false, seenLines: [], state: { x, y, a: 0, h: 0.6, r: 1.1, vx: 0, vy: 0, w: 0, hw: 0, rv: 0, cx: 0.908, cy: 0.621, tick: 0 } }));
  }, [X, Y, Y - BASE] as const);
  await seed.close();

  const old = await open(), page = await open(), top = (await state(page)).y;
  assert.equal(top, Y);
  assert.match((await page.textContent('[data-testid=play]'))!, new RegExp(`${Math.floor(Y - BASE)}`));
  await play(page);
  log(`playing from ${height(await state(page))}, mouse ${(await page.evaluate(() => !!document.pointerLockElement)) ? 'held' : 'not held'}`);

  // Reload in mid-air.
  await fallAndReload(page, top);
  await ready(page);
  const gone = await left(page), back = await state(page);
  log(`reloaded in mid-air at ${height(gone)}, falling at ${(-gone.vy).toFixed(1)} m/s`);
  assert(gone.y < top - 2.5 && gone.vy < -3, 'the reload was meant to happen during the fall');
  same(back, gone, 'a reload must restore the exact state');
  const perch = await page.evaluate(() => (JSON.parse(localStorage.getItem('hammer-climb.save')!) as { perch: number }).perch);
  await page.waitForTimeout(500);
  same(await state(page), gone, 'nothing may move behind the title screen');

  // Pause in mid-air.
  await play(page);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForSelector('[data-screen=pause]:not([hidden])');
  const held = await state(page);
  await page.waitForTimeout(700);
  same(await state(page), held, 'a pause must hold everything still');
  log(`paused at ${height(held)}, and it stayed there`);
  await play(page, 'resume');
  const low = await rest(page), stats = await run(page);
  log(`landed at ${height(low)}; the game counts a fall of ${stats.biggestFall.toFixed(2)} m, best stays ${stats.best.toFixed(2)} m`);
  assert(low.y < top - 3, 'the fall must cost height');
  assert(Math.abs(stats.biggestFall - (perch - (low.y - BASE))) < 0.3, `the whole fall from ${perch.toFixed(2)} m must be counted, reload and all`);
  assert(stats.best >= top - BASE - 0.05);
  assert.match((await page.textContent('.hud-height'))!, new RegExp(`^${Math.floor(low.y - BASE + 0.02)} m`));

  // Kill the page without any warning, then open the game again.
  await page.waitForTimeout(2300);
  const dying = await state(page), cdp = await ctx.newCDPSession(page), crash = page.waitForEvent('crash');
  void cdp.send('Page.crash').catch(() => {});
  await crash;
  // The tab from before the fall still believes in the old height. Closing it must not write that down.
  assert.equal((await state(old)).y, top);
  await old.close({ runBeforeUnload: false });
  const again = await open(), after = await state(again);
  log(`killed at ${height(dying)}, old tab closed, reopened at ${height(after)}`);
  assert(Math.abs(after.y - dying.y) < 0.05 && Math.abs(after.x - dying.x) < 0.05, 'a crash must not move the climber');
  assert.deepEqual(errors, []);
  log('PASS');
} finally {
  await browser.close();
}
