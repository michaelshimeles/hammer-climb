/**
 * Measures the production build in a real browser, driven by real pointer events.
 *
 *   node tools/bench.ts start      time to first picture and to playable, bytes sent, blocking
 *   node tools/bench.ts frames     main-thread time per frame at nine heights, in a long fall, and with 11 friends
 *   node tools/bench.ts draw       draw calls, triangles, memory, overdraw, and shaders compiled after the start
 *   node tools/bench.ts quality    automatic quality against simulated slow frames
 *   node tools/bench.ts leaks      ten minutes of play with friends coming and going and several restarts
 *
 * It builds the game, serves it on port 4312, and stops the server at the end. Options: --port N, --root DIR measures
 * another checkout, --no-build uses its dist as it is, --slow N slows the processor N times, --runs N, --at X,Y (repeatable).
 *
 * Browsers on this kind of machine draw in software, which says nothing about a real GPU. So `start` and `frames` send
 * every draw call with no triangles in it: the game's own work, uploads and the cost of issuing draws are real, and
 * drawing time is left out. --drawn puts it back for `start`.
 */
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { SourceMap } from 'node:module';
import { cpus, loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type Browser, type CDPSession, type Page } from 'playwright';
import { WebSocket } from 'ws';
import type { TestHandle } from '../src/client/main.ts';

const args = process.argv.slice(2);
const opt = (n: string, d: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1]! : d; };
const root = resolve(opt('root', '.')), slow = Number(opt('slow', '1')), runs = Number(opt('runs', '5'));
const PORT = Number(opt('port', '4312')), url = `http://localhost:${PORT}`;
const PLACES: [string, number, number][] = [
  ['allotment', 0, 0.42], ['greenhouse', 14, 14], ['flue', 16, 27], ['rooftops', 17, 40], ['orchestra', 16, 53], ['crane', 14, 66], ['clockwork', 18, 80], ['falls', 16, 93], ['belltower', 17, 108],
];

type Win = Window & { __climb: TestHandle; __bench: Hooks };
interface Hooks {
  calls: number; triangles: number; shadowCalls: number; shadowTriangles: number; links: number; uploads: number; uploadBytes: number;
  textures: number; textureBytes: number; buffers: number; bufferBytes: number; firstBig: number; tasks: [number, number][]; hollow: boolean; clock: { step: number } | null; now: number; frames: number;
}

const pick = (v: number[], q: number) => (v.length ? v.toSorted((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * q))]! : 0);
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
const ms = (v: number) => v.toFixed(v < 10 ? 2 : 0);
const load = () => `load ${loadavg()[0]!.toFixed(0)} on ${cpus().length} threads`;
const sleep = (t: number) => new Promise((r) => setTimeout(r, t));

/** Runs in the page before the game does. Counts what the game asks of the GPU and notes long tasks. */
function hook(o: { hollow: boolean; auto: boolean; layers: boolean }) {
  const h: Hooks = { calls: 0, triangles: 0, shadowCalls: 0, shadowTriangles: 0, links: 0, uploads: 0, uploadBytes: 0, textures: 0, textureBytes: 0, buffers: 0, bufferBytes: 0, firstBig: 0, tasks: [], hollow: o.hollow, clock: null, now: 0, frames: 0 };
  (window as unknown as Win).__bench = h;
  // The game leaves quality alone in a test browser. Here the real thing should run.
  if (o.auto) Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) h.tasks.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true });
  const G = WebGL2RenderingContext.prototype;
  const wrap = <K extends keyof WebGL2RenderingContext>(name: K, before: (gl: WebGL2RenderingContext, a: number[]) => void) => {
    const was = G[name] as unknown as (...a: unknown[]) => unknown;
    (G as unknown as Record<string, unknown>)[name as string] = function (this: WebGL2RenderingContext, ...a: unknown[]) { before(this, a as number[]); return was.apply(this, a); };
  };
  let target: unknown = null;
  wrap('bindFramebuffer', (_gl, a) => { target = a[1]; });
  const draw = (mode: number, count: number) => {
    const t = mode === 4 ? count / 3 : 0;
    if (target) { h.shadowCalls++; h.shadowTriangles += t; } else { h.calls++; h.triangles += t; if (count > 3000) h.firstBig ||= performance.now(); }
  };
  const count = (gl: WebGL2RenderingContext) => { if (o.layers && !target) { gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); } };
  wrap('drawElements', (gl, a) => { draw(a[0]!, a[1]!); count(gl); if (h.hollow) a[1] = 0; });
  wrap('drawArrays', (gl, a) => { draw(a[0]!, a[2]!); count(gl); if (h.hollow) a[2] = 0; });
  wrap('linkProgram', () => { h.links++; });
  if (o.layers) {
    // Every fragment adds one to a colour channel instead of being shaded: red for lit surfaces, green for sky, water and blended layers.
    wrap('shaderSource', (gl, a) => {
      const src = a[1] as unknown as string;
      if (gl.getShaderParameter(a[0] as unknown as WebGLShader, gl.SHADER_TYPE) !== gl.FRAGMENT_SHADER) return;
      const lit = /uColorMap|cStudio/.test(src) && !/uNormalMap;\s*varying vec3 vW;/.test(src);
      a[1] = `${src.replace(/void main\s*\(\s*\)/, 'void shade()').replace(/\bdiscard\b/g, '')}\nvoid main() { shade(); gl_FragColor = vec4(${lit ? '1.0, 0.0' : '0.0, 1.0'}, 0.0, 0.0) * 4.0 / 255.0; }` as unknown as number;
    });
    wrap('clearColor', (_gl, a) => { a[0] = a[1] = a[2] = a[3] = 0; });
  }
  // Bytes held by live textures and buffers, worked out from the calls that size them.
  const sizes = new Map<unknown, number>(), bound = new Map<number, unknown>();
  let unit = 0;
  const set = (key: unknown, bytes: number, what: 'textureBytes' | 'bufferBytes') => { h[what] += bytes - (sizes.get(key) ?? 0); sizes.set(key, bytes); };
  wrap('activeTexture', (_gl, a) => { unit = a[0]!; });
  wrap('bindTexture', (_gl, a) => { bound.set(unit * 100000 + a[0]!, a[1]); });
  const PIXEL: Record<number, number> = { 0x8058: 4, 0x8c43: 4, 0x81a6: 4, 0x8cac: 4, 0x81a5: 2, 0x8229: 1, 0x822b: 2, 0x881a: 8 };
  wrap('texStorage2D', (_gl, a) => { let n = 0; for (let l = 0; l < a[1]!; l++) n += Math.max(1, a[3]! >> l) * Math.max(1, a[4]! >> l); set(bound.get(unit * 100000 + a[0]!), n * (PIXEL[a[2]!] ?? 4), 'textureBytes'); });
  wrap('texStorage3D', (_gl, a) => { let n = 0; for (let l = 0; l < a[1]!; l++) n += Math.max(1, a[3]! >> l) * Math.max(1, a[4]! >> l) * a[5]!; set(bound.get(unit * 100000 + a[0]!), n * (PIXEL[a[2]!] ?? 4), 'textureBytes'); });
  wrap('createTexture', () => { h.textures++; });
  wrap('deleteTexture', (_gl, a) => { if (a[0]) { h.textures--; set(a[0], 0, 'textureBytes'); sizes.delete(a[0]); } });
  const slot = new Map<number, unknown>();
  wrap('bindBuffer', (_gl, a) => { slot.set(a[0]!, a[1]); });
  wrap('createBuffer', () => { h.buffers++; });
  wrap('deleteBuffer', (_gl, a) => { if (a[0]) { h.buffers--; set(a[0], 0, 'bufferBytes'); sizes.delete(a[0]); } });
  wrap('bufferData', (_gl, a) => { const n = typeof a[1] === 'number' ? a[1] : ((a[1] as unknown as ArrayBufferView | null)?.byteLength ?? 0); h.uploads++; h.uploadBytes += n; set(slot.get(a[0]!), n, 'bufferBytes'); });
  // With a clock set, frames come as fast as they can and each one believes `step` milliseconds went by.
  const raf = window.requestAnimationFrame.bind(window), real = performance.now.bind(performance), port = new MessageChannel(), queue: FrameRequestCallback[] = [];
  performance.now = () => (h.clock ? h.now : real());
  port.port1.onmessage = () => { h.now += h.clock?.step ?? 16.667; h.frames++; for (const f of queue.splice(0)) f(h.now); };
  window.requestAnimationFrame = (f) => {
    if (!h.clock) return raf((t) => { h.now = t; h.frames++; f(t); });
    if (queue.push(f) === 1) port.port2.postMessage(0);
    return 0;
  };
}

function build() {
  if (args.includes('--no-build')) return;
  execFileSync('npx', ['vite', 'build', '--sourcemap', 'hidden', '--logLevel', 'error'], { cwd: root, stdio: 'inherit' });
}

async function serve() {
  const p = spawn(process.execPath, ['server/index.ts'], { cwd: root, env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise<void>((ok, no) => { p.stdout.on('data', (d) => { if (String(d).includes('listening')) ok(); }); p.once('exit', (c) => no(new Error(`server stopped with ${c}`))); });
  return () => { p.kill(); };
}

const launch = () => chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const rendererName = (page: Page) => page.evaluate(() => { const gl = (window as unknown as Win).__climb.stage.renderer.getContext(), d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? String(gl.getParameter(d.UNMASKED_RENDERER_WEBGL)) : '?'; });

async function open(browser: Browser, o: { size?: [number, number]; hollow?: boolean; auto?: boolean; quality?: string; path?: string; wait?: boolean; layers?: boolean } = {}) {
  const [width, height] = o.size ?? [1920, 1080];
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  if (slow > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
  await page.addInitScript((q) => { if (!localStorage.getItem('hammer-climb.settings')) localStorage.setItem('hammer-climb.settings', JSON.stringify({ quality: q, name: 'Bench' })); }, o.quality ?? 'auto');
  await page.addInitScript(hook, { hollow: !!o.hollow, auto: o.auto ?? true, layers: !!o.layers });
  await page.goto(url + (o.path ?? '/'));
  if (o.wait !== false) await ready(page);
  return { ctx, page, cdp };
}

/** Waits for the game, and for the whole mountain if it arrives in parts. */
async function ready(page: Page) {
  await page.waitForFunction(() => { const c = (window as unknown as Win).__climb; return !!c && (c.stage as { built: { done?: boolean } }).built.done !== false; }, undefined, { timeout: 50_000, polling: 30 });
}
const play = (page: Page) => page.locator('[data-testid=play]:visible').first().click();
const teleport = (page: Page, x: number, y: number) => page.evaluate(([px, py]) => (window as unknown as Win).__climb.teleport(px!, py!), [x, y]);

/** Swings the hammer round with the real mouse for a while. */
async function swing(page: Page, millis: number, tick?: () => void) {
  const { width, height } = page.viewportSize()!, t0 = performance.now(), r = height * 0.16;
  while (performance.now() - t0 < millis) {
    const a = ((performance.now() - t0) / 1000) * 5;
    await page.mouse.move(width / 2 + Math.cos(a) * r * 1.4, height / 2 - 30 + Math.sin(a) * r);
    tick?.();
    await sleep(8);
  }
}

// Main-thread time, split by what the code was doing

const PARTS = ['physics', 'climber', 'audio', 'ui', 'net', 'scene', 'render', 'other'] as const;
type Part = (typeof PARTS)[number];

/** Turns minified positions back into source files, so time can be split without changing the game. */
function sources() {
  const dir = join(root, 'dist/assets'), maps = new Map<string, SourceMap>();
  for (const f of readdirSync(dir)) if (f.endsWith('.js.map')) maps.set(f.slice(0, -4), new SourceMap(JSON.parse(readFileSync(join(dir, f), 'utf8'))));
  if (!maps.size) throw new Error('No source maps in dist/assets. Run without --no-build.');
  return (at: string, line: number, column: number): string => {
    const e = maps.get(at.split('/').at(-1)!)?.findEntry(line, column);
    return e && 'originalSource' in e ? e.originalSource : '';
  };
}

interface TraceEvent { name: string; ph: string; ts: number; dur?: number; tdur?: number; pid: number; tid: number }
interface Profile { startTime: number; samples: number[]; timeDeltas: number[]; nodes: { id: number; children?: number[]; callFrame: { functionName: string; url: string; lineNumber: number; columnNumber: number } }[] }

/**
 * Records a DevTools trace and a profile while `run` plays, then works out where each frame's time went.
 * Times are processor time, not wall time, so other work on a busy machine does not count against the game.
 */
async function trace(browser: Browser, page: Page, cdp: CDPSession, find: ReturnType<typeof sources>, run: () => Promise<void>) {
  const count = () => page.evaluate(() => { const h = (window as unknown as Win).__bench; return { ...h, tick: (window as unknown as Win).__climb.state().tick }; });
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
  await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8', 'v8.execute', 'disabled-by-default-v8.gc'] });
  await cdp.send('Profiler.start');
  const c0 = await count();
  await run();
  const c1 = await count(), { profile } = (await cdp.send('Profiler.stop')) as { profile: Profile };
  const events = (JSON.parse((await browser.stopTracing()).toString()) as { traceEvents: TraceEvent[] }).traceEvents;
  const all = events.filter((e) => e.name === 'FireAnimationFrame' && e.dur).sort((a, b) => a.ts - b.ts), main = all[0];
  if (!main) throw new Error('No frames in the trace');
  const mine = events.filter((e) => e.pid === main.pid && e.tid === main.tid && e.dur), frames = all.filter((e) => e.pid === main.pid && e.ts > profile.startTime);
  const cpu = frames.map((f) => (f.tdur ?? f.dur!) / 1000);

  const nodes = new Map(profile.nodes.map((n) => [n.id, n])), part = new Map<number, Part | 'gc'>();
  const visit = (id: number, above: Part | null) => {
    const n = nodes.get(id)!, f = n.callFrame, src = !above && f.url ? find(f.url, f.lineNumber, f.columnNumber) : '';
    const here: Part | null = above ?? (/shared\/sim|planck/.test(src) ? 'physics' : /client\/character/.test(src) ? 'climber' : /client\/audio/.test(src) ? 'audio' : /client\/ui/.test(src) ? 'ui' : /client\/net/.test(src) ? 'net' : /client\/art/.test(src) ? (f.functionName === 'render' ? 'render' : 'scene') : /node_modules\/three/.test(src) ? 'render' : null);
    part.set(id, f.functionName === '(garbage collector)' ? 'gc' : (here ?? 'other'));
    for (const c of n.children ?? []) visit(c, here);
  };
  visit(profile.nodes[0]!.id, null);
  const hits = frames.map(() => new Map<Part, number>());
  let at = profile.startTime, i = 0;
  for (const [k, id] of profile.samples.entries()) {
    at += profile.timeDeltas[k]!;
    while (i < frames.length && frames[i]!.ts + frames[i]!.dur! < at) i++;
    const p = part.get(id)!;
    if (i < frames.length && at >= frames[i]!.ts && p !== 'gc') hits[i]!.set(p, (hits[i]!.get(p) ?? 0) + 1);
  }
  const split = new Map<Part, number[]>(PARTS.map((p) => [p, hits.map((h, j) => { const n = sum([...h.values()]); return n ? ((h.get(p) ?? 0) / n) * cpu[j]! : 0; })]));
  const n = c1.frames - c0.frames || 1;
  // A part can take less than the time between two samples, so parts are averaged over ten frames at a time.
  const even = (v: number[]) => v.map((_, j) => { const w = v.slice(Math.max(0, j - 9), j + 1); return sum(w) / w.length; }).slice(Math.min(9, v.length - 1));
  return {
    frames: frames.length, cpu, split: new Map([...split].map(([p, v]) => [p, even(v)])), gaps: frames.slice(1).map((f, j) => (f.ts - frames[j]!.ts) / 1000),
    gc: mine.filter((e) => e.name === 'MinorGC' || e.name === 'MajorGC').map((e) => (e.tdur ?? e.dur!) / 1000),
    // The first and last frames sit next to the tools starting and stopping.
    long: mine.filter((e) => e.name === 'RunTask' && e.ts > (frames[1]?.ts ?? 0) && e.ts < (frames.at(-2)?.ts ?? 0)).map((e) => (e.tdur ?? e.dur!) / 1000).filter((d) => d > 50), ticks: (c1.tick - c0.tick) / n,
    calls: (c1.calls - c0.calls) / n, triangles: (c1.triangles - c0.triangles) / n, shadowCalls: (c1.shadowCalls - c0.shadowCalls) / n, shadowTriangles: (c1.shadowTriangles - c0.shadowTriangles) / n, links: c1.links - c0.links, uploaded: (c1.uploadBytes - c0.uploadBytes) / 1e6,
  };
}

/** Eleven people climbing around one spot, over real sockets. */
async function crowd(room: string, n: number, x: number, y: number) {
  const all = await Promise.all(Array.from({ length: n }, (_, i) => new Promise<WebSocket>((ok, no) => {
    const ws = new WebSocket(`ws://localhost:${PORT}/ws`), t0 = performance.now();
    ws.once('error', no);
    ws.once('open', () => {
      ws.send(JSON.stringify({ t: 'join', room, key: `bench-${room}-${i}-key-0123456789`, name: `Friend ${i + 1}`, color: i % 8, best: y }));
      const go = setInterval(() => {
        if (ws.readyState !== 1) return clearInterval(go);
        const t = (performance.now() - t0) / 1000 + i;
        const p = [x + ((i % 6) - 2.5) * 1.5 + 0.2 * Math.sin(t), y + (i > 5 ? 1.6 : 0) + 0.3 * Math.abs(Math.sin(t * 2)), 0.1 * Math.sin(t), ((t * 3) % 6.2) - 3.1, 1.1 + 0.6 * Math.sin(t * 1.7)].map((v) => Math.round(v * 1000) / 1000);
        ws.send(JSON.stringify({ t: 'pose', ms: Math.round(performance.now()), p }));
      }, 50);
      ok(ws);
    });
  })));
  return () => { for (const w of all) w.close(1000); };
}

async function frames(browser: Browser) {
  const find = sources(), { page, ctx, cdp } = await open(browser, { hollow: true, quality: opt('quality', 'auto') });
  await play(page);
  await swing(page, 1500);
  console.log(`main-thread processor milliseconds per frame, median/p95/worst (parts are ten-frame averages), processor slowed ${slow}x, ${load()}`);
  console.log(['place'.padEnd(12), 'frames', ...['all', ...PARTS].map((p) => p.padStart(16)), '  ticks  gaps>25ms  tasks>50ms  gc'].join(' '));
  const row = (name: string, t: Awaited<ReturnType<typeof trace>>) => {
    const three = (v: number[]) => `${ms(pick(v, 0.5))}/${ms(pick(v, 0.95))}/${ms(Math.max(...v))}`.padStart(16);
    console.log([name.padEnd(12), String(t.frames).padStart(6), three(t.cpu), ...PARTS.map((p) => three(t.split.get(p)!)), t.ticks.toFixed(1).padStart(7), `${t.gaps.filter((g) => g > 25).length}`.padStart(10), `${t.long.length}${t.long.length ? ` (${ms(Math.max(...t.long))})` : ''}`.padStart(11), `  ${t.gc.length}x${t.gc.length ? ` max ${ms(Math.max(...t.gc))} sum ${ms(sum(t.gc))}` : ''}`].join(' '));
    console.log(`${''.padEnd(12)}        draws ${t.calls.toFixed(0)} + ${t.shadowCalls.toFixed(0)} shadow, triangles ${(t.triangles / 1000).toFixed(0)}k + ${(t.shadowTriangles / 1000).toFixed(0)}k shadow, programs linked ${t.links}, uploaded ${t.uploaded.toFixed(1)} MB`);
  };
  const only = opt('only', '');
  for (const [name, x, y] of PLACES) {
    if (only && !only.split(',').includes(name)) continue;
    await teleport(page, x, y);
    await swing(page, 400);
    row(name, await trace(browser, page, cdp, find, () => swing(page, 2500)));
  }
  if (!only || only.includes('fall')) {
    // Off to the left of everything, so nothing breaks the fall.
    await teleport(page, -6, 112);
    row('long fall', await trace(browser, page, cdp, find, () => swing(page, 4500)));
  }
  if (!only || only.includes('friends')) {
    await teleport(page, 0, 0.42);
    const room = await page.evaluate(() => { const c = (window as unknown as Win).__climb; c.net.join('benchroom', { key: 'bench-host-key-0123456789', name: 'Bench', color: 0, best: 0 }); return 'benchroom'; });
    const leave = await crowd(room, 11, 0, 0.6);
    await page.waitForFunction(() => (window as unknown as Win).__climb.net.players.size === 12, undefined, { timeout: 10_000 });
    row('arriving', await trace(browser, page, cdp, find, () => swing(page, 1200)));
    row('11 friends', await trace(browser, page, cdp, find, () => swing(page, 3000)));
    leave();
  }
  await ctx.close();
}

// Start-up

async function start() {
  const rows: Record<string, number[]> = {};
  const note = (k: string, v: number) => (rows[k] ??= []).push(v);
  const net = opt('net', '');
  for (let i = 0; i < runs; i++) {
    const browser = await launch();
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } }), page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
    if (slow > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
    await cdp.send('Network.enable');
    if (net) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: (Number(net) * 1e6) / 8, uploadThroughput: 1e6 });
    let bytes = 0, late = false, before = 0;
    cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; if (!late) before += e.encodedDataLength; });
    await page.addInitScript(hook, { hollow: !args.includes('--drawn'), auto: true, layers: false });
    await page.goto(url, { waitUntil: 'commit' });
    await page.waitForSelector('[data-testid=play]', { timeout: 50_000 });
    late = true;
    const at = await page.evaluate(() => performance.now());
    await ready(page);
    const whole = await page.evaluate(() => performance.now());
    await page.waitForTimeout(700);
    const r = await page.evaluate(() => {
      const h = (window as unknown as Win).__bench, paint = performance.getEntriesByType('paint').find((e) => e.name === 'first-contentful-paint')?.startTime ?? 0, s = (window as unknown as Win).__climb.stage as unknown as { built: { milliseconds: number; near?: number } };
      return { paint, mountain: h.firstBig, tasks: h.tasks, built: s.built, links: h.links };
    });
    note('first paint (page background, loading words)', r.paint); note('first picture of the mountain', r.mountain); note('menu ready to click', at); note('whole mountain ready', whole);
    note('main thread blocked, total over 50 ms per task', sum(r.tasks.map(([, d]) => Math.max(0, d - 50)))); note('longest task', Math.max(0, ...r.tasks.map(([, d]) => d)));
    note('kB sent before the menu', before / 1000); note('kB sent in all', bytes / 1000); note('shader programs', r.links);
    await browser.close();
  }
  console.log(`start-up over ${runs} cold loads at 1920x1080, processor slowed ${slow}x, ${net ? `${net} Mbit/s and 40 ms` : 'local network'}, ${load()}`);
  for (const [k, v] of Object.entries(rows)) console.log(`${k.padEnd(48)} median ${pick(v, 0.5).toFixed(0).padStart(6)}   worst ${Math.max(...v).toFixed(0).padStart(6)}`);
}

// What the GPU is asked to do

async function draw(browser: Browser) {
  const { page, ctx } = await open(browser, { size: [960, 540], quality: opt('quality', 'auto'), layers: true });
  await play(page);
  await page.waitForTimeout(700);
  const info = await page.evaluate(() => {
    const s = (window as unknown as Win).__climb.stage, h = (window as unknown as Win).__bench;
    return { links: h.links, textures: h.textures, textureMB: h.textureBytes / 1e6, bufferMB: h.bufferBytes / 1e6, geometries: s.renderer.info.memory.geometries, programs: s.renderer.info.programs?.length };
  });
  console.log(`renderer: ${await rendererName(page)}\nafter the start: ${info.programs} programs, ${info.textures} textures ${info.textureMB.toFixed(0)} MB, ${info.geometries} geometries, buffers ${info.bufferMB.toFixed(0)} MB, ${load()}`);
  console.log('layers shaded per pixel, average and 95th percentile');
  for (const [name, x, y] of [...PLACES, ['open air', -6, 100] as [string, number, number]]) {
    await teleport(page, x, y);
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const { stage: s } = (window as unknown as Win).__climb, h = (window as unknown as Win).__bench, gl = s.renderer.getContext() as WebGL2RenderingContext, w = gl.drawingBufferWidth, t = gl.drawingBufferHeight, px = new Uint8Array(w * t * 4);
      const was = { ...h };
      s.render();
      gl.readPixels(0, 0, w, t, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const lit = new Float32Array(w * t), air = new Float32Array(w * t);
      let a = 0, b = 0;
      for (let i = 0; i < w * t; i++) { a += lit[i] = px[i * 4]! / 4; b += air[i] = px[i * 4 + 1]! / 4; }
      lit.sort(); air.sort();
      const at = Math.floor(w * t * 0.95);
      return { lit: a / (w * t), litHigh: lit[at]!, air: b / (w * t), airHigh: air[at]!, calls: h.calls - was.calls, tris: h.triangles - was.triangles, sc: h.shadowCalls - was.shadowCalls, st: h.shadowTriangles - was.shadowTriangles, links: h.links };
    });
    console.log(`${name.padEnd(12)} lit ${r.lit.toFixed(2)} (${r.litHigh.toFixed(1)}), sky and blended ${r.air.toFixed(2)} (${r.airHigh.toFixed(1)}); draws ${r.calls} + ${r.sc} shadow, triangles ${(r.tris / 1000).toFixed(0)}k + ${(r.st / 1000).toFixed(0)}k shadow; programs linked since the start ${r.links - info.links}`);
  }
  await ctx.close();
}

// Automatic quality. The clock is made up, so frames can take as long as a chosen machine would need.

/** Frame time in ms from the pixels the stage is drawing, on a screen that shows at most 60 a second. */
interface Machine { name: string; /** Milliseconds per million pixels with full surface detail. */ fill: number; /** Fixed milliseconds. */ base: number; odd?: 'hitch' | 'hidden' | 'noise' | 'recovers' }
const MACHINES: Machine[] = [
  { name: 'fast', fill: 1, base: 3 }, { name: 'just too slow', fill: 7.5, base: 3 }, { name: 'slow', fill: 12, base: 4 }, { name: 'very slow', fill: 30, base: 6 },
  { name: 'processor is the limit', fill: 0.5, base: 26 }, { name: 'one long frame every 4 s', fill: 2, base: 4, odd: 'hitch' }, { name: 'tab hidden and shown', fill: 2, base: 4, odd: 'hidden' },
  { name: 'uneven, near the edge', fill: 5.5, base: 3, odd: 'noise' }, { name: 'busy for 20 s, then free', fill: 2, base: 4, odd: 'recovers' },
];

async function quality(browser: Browser) {
  const only = opt('only', '');
  console.log(`simulated machines at 1920x1080, three minutes of play each, ${load()}`);
  for (const m of MACHINES) {
    if (only && !m.name.includes(only)) continue;
    const { page, ctx } = await open(browser, { hollow: true, size: [1920, 1080] });
    const r = await page.evaluate(async (c) => {
      const h = (window as unknown as Win).__bench, s = (window as unknown as Win).__climb.stage as unknown as { tier: number; worn?: string; renderer: { getPixelRatio(): number }; update(dt: number, ...a: unknown[]): void };
      const log: [number, number][] = [], seconds: number[] = [];
      let hidden = false, t = 0, seed = 7;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      Object.defineProperty(document, 'hidden', { get: () => hidden, configurable: true });
      h.clock = { step: 16.667 };
      const was = s.update.bind(s);
      s.update = (dt, ...rest) => {
        was(dt, ...rest);
        t += dt;
        if (log.at(-1)?.[1] !== s.tier) log.push([Math.round(t * 10) / 10, s.tier]);
        const k = Math.floor(t);
        seconds[k] = (seconds[k] ?? 0) + 1;
        const mp = (1920 * 1080 * s.renderer.getPixelRatio() ** 2) / 1e6, plain = (s.worn ? s.worn === 'plain' : s.tier >= 3) ? 0.6 : 1;
        let cost = c.base + c.fill * mp * plain + (c.odd === 'recovers' && t < 20 ? 22 : 0);
        if (c.odd === 'noise') cost *= 0.75 + rnd() * 0.6;
        const turn = Math.floor(t / 4), hit = c.odd === 'hitch' && Math.floor((t - dt) / 4) !== turn;
        hidden = c.odd === 'hidden' && t % 30 > 20 && t % 30 < 28;
        h.clock!.step = hidden ? 1000 : hit ? 400 : Math.max(1, Math.ceil(cost / 16.667 - 0.02)) * 16.667;
      };
      while (t < 180) await new Promise((r) => setTimeout(r, 20));
      return { log, tier: s.tier, last: seconds.slice(-12, -2) };
    }, m);
    console.log(`${m.name.padEnd(26)} levels ${r.log.map(([t, v]) => `${v} at ${t}s`).join(', ')}; ends at ${r.tier}, ${pick(r.last, 0.5)} frames a second`);
    await ctx.close();
  }
}

// Leaks

async function leaks(browser: Browser) {
  const { page, ctx, cdp } = await open(browser, { hollow: true, size: [960, 540] });
  await play(page);
  const room = 'leakroom';
  await page.evaluate((r) => (window as unknown as Win).__climb.net.join(r, { key: 'bench-host-key-0123456789', name: 'Bench', color: 0, best: 0 }), room);
  const known = new Set<string>();
  const look = async (when: string) => {
    for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage');
    const { usedSize } = await cdp.send('Runtime.getHeapUsage'), dom = await cdp.send('Memory.getDOMCounters');
    const r = await page.evaluate(() => { const h = (window as unknown as Win).__bench, c = (window as unknown as Win).__climb, i = c.stage.renderer.info; return { frames: h.frames, textures: h.textures, buffers: h.buffers, tb: h.textureBytes / 1e6, bb: h.bufferBytes / 1e6, g: i.memory.geometries, t: i.memory.textures, p: i.programs?.length, links: h.links, kids: c.stage.scene.children.length, names: i.programs?.map((q) => `${(q as unknown as { type: string }).type} ${q.name} ${q.cacheKey.slice(-70)}`) ?? [] }; });
    const late = known.size ? r.names.filter((n) => !known.has(n)) : [];
    for (const n of r.names) known.add(n);
    console.log(`${when.padEnd(26)} heap ${(usedSize / 1e6).toFixed(1).padStart(6)} MB  three geometries ${r.g} textures ${r.t} programs ${r.p} (linked ${r.links})  GL textures ${r.textures} (${r.tb.toFixed(1)} MB) buffers ${r.buffers} (${r.bb.toFixed(1)} MB)  scene ${r.kids}  DOM ${dom.nodes} nodes ${dom.jsEventListeners} listeners  frames ${r.frames}${late.map((n) => `\n    new shader: ${n}`).join('')}`);
  };
  const minutes = Number(opt('minutes', '10')), rounds = 5;
  await swing(page, 800);
  // One round first, so things made once and kept do not look like growth.
  for (let k = 0; k <= rounds; k++) {
    const goal = await page.evaluate(() => { const h = (window as unknown as Win).__bench; h.clock = { step: 16.667 }; return h.frames; }) + (minutes * 3600) / rounds;
    while ((await page.evaluate(() => (window as unknown as Win).__bench.frames)) < goal) {
      const [, x, y] = PLACES[Math.floor(Math.random() * PLACES.length)]!;
      await teleport(page, x, y);
      const leave = await crowd(room, 6, x, y);
      await swing(page, 350);
      leave();
      await swing(page, 120);
    }
    await page.evaluate(() => { (window as unknown as Win).__bench.clock = null; });
    // Start over from the pause menu, as a player would.
    await page.evaluate(() => { window.dispatchEvent(new Event('blur')); });
    for (const id of ['restart', 'confirm']) await page.locator(`[data-testid=${id}]:visible`).click({ timeout: 5000 });
    await page.waitForTimeout(700);
    await look(k ? `after ${((k * minutes) / rounds).toFixed(0)} minutes` : 'after a warm-up round');
  }
  await ctx.close();
}

const what = args[0];
build();
const stop = await serve();
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => { stop(); process.exit(1); });
try {
  if (what === 'start') await start();
  else {
    const browser = await launch();
    try {
      if (what === 'frames') await frames(browser);
      else if (what === 'draw') await draw(browser);
      else if (what === 'quality') await quality(browser);
      else if (what === 'leaks') await leaks(browser);
      else console.log('Say what to measure: start, frames, draw, quality or leaks');
    } finally { await browser.close(); }
  }
} finally { stop(); }
