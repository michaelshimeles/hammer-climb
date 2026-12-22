/**
 * Films the climb that tests/e2e-climb.ts made in the browser. Run that first.
 *
 *   node tools/clip.ts [--url http://localhost:4310] [--shots 0,14.5,48] [--secs 4] [--size 1280x720]
 *
 * Each shot opens a fresh game, replays the climb from the garden to the chosen second with drawing off, then draws
 * every 30th of a second. The browser's clock is held still in between, so a slow machine still gives smooth film.
 * Three shots run at a time. The film goes to .artifacts/clip.mp4 and has no sound.
 * Needs ffmpeg with libx264. FFMPEG names the binary if it is not on the path.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { chromium } from 'playwright';
import type { TestHandle } from '../src/client/main.ts';
import { heightOf } from '../src/shared/level/index.ts';
import type { Tape } from './bot/pilot.ts';

const opt = (n: string, d: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1]! : d; };
const url = opt('url', 'http://localhost:4310'), secs = Number(opt('secs', '4'));
const shots = opt('shots', '0,30,60,90').split(',').map(Number);
const [width, height] = opt('size', '1280x720').split('x').map(Number) as [number, number];
const tape = (JSON.parse(readFileSync('.artifacts/climb-browser.json', 'utf8')) as Tape[]).flat();
// A moment after the bell, for the ending.
tape.push(...Array.from({ length: 360 }, (): [number, number] => [0, 0]));
const FPS = 30, STEP = 120 / FPS, FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
type W = Window & { __climb: TestHandle; __hold(): void; __tick(ms: number): void };

/** Runs in the page before the game. After __hold(), frames, timers and animations only move on when __tick() says so. */
function clock() {
  const w = window as unknown as W, frame = window.requestAnimationFrame.bind(window), now = performance.now.bind(performance), later = window.setTimeout.bind(window);
  let held = false, t = 0;
  let frames: FrameRequestCallback[] = [], timers: { at: number; run: () => void }[] = [];
  window.requestAnimationFrame = (f) => (held ? frames.push(f) : frame(f));
  performance.now = () => (held ? t : now());
  window.setTimeout = ((f: () => void, ms = 0) => (held ? -timers.push({ at: t + ms, run: f }) : later(f, ms))) as typeof window.setTimeout;
  w.__hold = () => { t = now(); held = true; };
  w.__tick = (ms) => {
    t += ms;
    const due = timers.filter((x) => x.at <= t);
    timers = timers.filter((x) => x.at > t);
    for (const x of due) x.run();
    const run = frames;
    frames = [];
    for (const f of run) f(t);
    for (const a of document.getAnimations()) { a.pause(); a.currentTime = Number(a.currentTime ?? 0) + ms; }
  };
}

async function film(n: number) {
  const dir = `.artifacts/clip/${n}`, from = Math.round(shots[n]! * 120);
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => console.log(`shot ${n}: ${e.message}`));
  await page.addInitScript(() => { localStorage.setItem('hammer-climb.settings', '{"quality":"high","subtitles":false}'); localStorage.setItem('hammer-climb.ui', '{"hinted":true}'); });
  await page.addInitScript(clock);
  await page.goto(url);
  await page.waitForFunction(() => '__climb' in window && (window as unknown as W).__climb.stage.ready, undefined, { timeout: 60_000 });
  // Drawing is slow in software, so there is none until the camera rolls.
  await page.evaluate(() => { const c = (window as unknown as W).__climb; c.manual(true); const s = c.stage as unknown as { render(): void; draw(): void }; s.draw = s.render.bind(s); s.render = () => {}; });
  await page.waitForTimeout(2500);
  await page.locator('[data-testid=play]:visible').first().click();
  await page.waitForTimeout(1200);
  await page.evaluate(() => (window as unknown as W).__hold());
  await page.waitForTimeout(100);
  const feed = (t: Tape) => page.evaluate((x) => (window as unknown as W).__climb.feed(x), t);
  await feed(tape.slice(0, from));
  // Let the camera catch up with the climber, and old titles fade, before the first picture.
  await page.evaluate(() => { const w = window as unknown as W; for (let i = 0; i < 360; i++) w.__tick(1000 / 30); const s = w.__climb.stage as unknown as { render(): void; draw(): void }; s.render = s.draw; });
  const frames = Math.min(secs * FPS, Math.floor((tape.length - from) / STEP));
  let y = 0;
  for (let f = 0; f < frames; f++) {
    ({ y } = await feed(tape.slice(from + f * STEP, from + (f + 1) * STEP)));
    await page.evaluate((ms) => (window as unknown as W).__tick(ms), 1000 / FPS);
    await page.screenshot({ path: `${dir}/${String(f).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 92 });
  }
  console.log(`shot ${n}: ${frames} frames, ends at ${heightOf(y).toFixed(0)} m`);
  await browser.close();
}

rmSync('.artifacts/clip', { recursive: true, force: true });
const queue = [...shots.keys()];
await Promise.all(Array.from({ length: 3 }, async () => { for (let n = queue.shift(); n !== undefined; n = queue.shift()) await film(n); }));
for (const n of shots.keys()) execFileSync(FFMPEG, ['-v', 'error', '-y', '-framerate', String(FPS), '-i', `.artifacts/clip/${n}/%04d.jpg`, '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', `.artifacts/clip/${n}.mp4`]);
execFileSync(FFMPEG, ['-v', 'error', '-y', ...[...shots.keys()].flatMap((n) => ['-i', `.artifacts/clip/${n}.mp4`]), '-filter_complex', `${[...shots.keys()].map((n) => `[${n}:v]`).join('')}concat=n=${shots.length}:v=1[v]`, '-map', '[v]', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '.artifacts/clip.mp4']);
console.log('.artifacts/clip.mp4');
