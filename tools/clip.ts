/**
 * Films the climb that tests/e2e-climb.ts made in the browser. Run that first.
 *
 *   node tools/clip.ts [--url http://localhost:4310] [--shots 0,14.5,48] [--secs 4] [--size 1280x720]
 *
 * Each shot opens a fresh game, replays the climb from the garden to the chosen second with drawing off, then draws
 * every 30th of a second. The browser's clock is held still in between, so a slow machine still gives smooth film.
 * Shots run at the same time. The film goes to .artifacts/clip.mp4 and has no sound.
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
type W = Window & { __climb: TestHandle; __draw: boolean };

async function film(n: number) {
  const dir = `.artifacts/clip/${n}`, from = Math.round(shots[n]! * 120);
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => console.log(`shot ${n}: ${e.message}`));
  await page.addInitScript(() => localStorage.setItem('hammer-climb.settings', '{"quality":"high","subtitles":false}'));
  await page.clock.install();
  await page.goto(url);
  await page.waitForFunction(() => '__climb' in window && (window as unknown as W).__climb.stage.ready, undefined, { timeout: 60_000 });
  await page.waitForTimeout(3000);
  await page.evaluate(() => (window as unknown as W).__climb.manual(true));
  await page.locator('[data-testid=play]:visible').first().click();
  await page.waitForTimeout(1500);
  // Draw only when asked. The clock fires more frames than the film needs.
  await page.evaluate(() => {
    const w = window as unknown as W, stage = w.__climb.stage, draw = stage.render.bind(stage);
    stage.render = () => { if (w.__draw) { w.__draw = false; draw(); } };
  });
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  const feed = (t: Tape) => page.evaluate((x) => (window as unknown as W).__climb.feed(x), t);
  await feed(tape.slice(0, from));
  // Let the camera catch up with the climber before the first picture.
  await page.clock.runFor(1500);
  const frames = Math.min(secs * FPS, Math.floor((tape.length - from) / STEP));
  let y = 0;
  for (let f = 0; f < frames; f++) {
    ({ y } = await feed(tape.slice(from + f * STEP, from + (f + 1) * STEP)));
    await page.evaluate(() => { (window as unknown as W).__draw = true; });
    await page.clock.runFor(1000 / FPS);
    await page.screenshot({ path: `${dir}/${String(f).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 92 });
  }
  console.log(`shot ${n}: ${frames} frames, ends at ${heightOf(y).toFixed(0)} m`);
  await browser.close();
}

rmSync('.artifacts/clip', { recursive: true, force: true });
await Promise.all(shots.map((_, n) => film(n)));
for (const n of shots.keys()) execFileSync(FFMPEG, ['-v', 'error', '-y', '-framerate', String(FPS), '-i', `.artifacts/clip/${n}/%04d.jpg`, '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', `.artifacts/clip/${n}.mp4`]);
execFileSync(FFMPEG, ['-v', 'error', '-y', ...[...shots.keys()].flatMap((n) => ['-i', `.artifacts/clip/${n}.mp4`]), '-filter_complex', `${[...shots.keys()].map((n) => `[${n}:v]`).join('')}concat=n=${shots.length}:v=1[v]`, '-map', '[v]', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '.artifacts/clip.mp4']);
console.log('.artifacts/clip.mp4');
