/**
 * Renders the game's real sound graph offline in Chromium and measures it.
 *
 *   node tools/voice/soundcheck.ts                 every scene
 *   node tools/voice/soundcheck.ts hits music      only scenes whose name starts with these
 *   node tools/voice/soundcheck.ts --wav           also writes .artifacts/voice/<scene>.wav
 *
 * Needs the Vite dev server (npm run dev).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const wav = args.includes('--wav'), only = args.filter((a) => !a.startsWith('--'));
const url = process.env.URL ?? 'http://localhost:4311';

const SECTIONS = ['allotment', 'greenhouse', 'flue', 'rooftops', 'orchestra', 'crane', 'clockwork', 'falls', 'belltower'];
const SURFACES = ['stone', 'brick', 'wood', 'metal', 'glass', 'ice', 'fabric'];
type Step = [at: number, what: 'hit' | 'pot' | 'scrape' | 'bell' | 'finale', speed: number, surface?: string, piece?: string];
interface Scene { name: string; seconds: number; height?: number; section?: string; steps?: Step[]; music?: boolean; /** Seconds spent falling, from the start. */ fall?: number; voice?: string; /** Only measure from here on. */ from?: number }

const drag = (surface: string, from: number, to: number, speed: number) => Array.from({ length: (to - from) * 60 }, (_, i) => [from + i / 60, 'scrape', speed, surface] as Step);
const scenes: Scene[] = [
  ...SURFACES.map((s) => ({ name: `hits-${s}`, seconds: 3, steps: [[0.3, 'hit', 2, s], [1.1, 'hit', 6, s], [2, 'hit', 12, s]] as Step[] })),
  ...SURFACES.map((s) => ({ name: `scrape-${s}`, seconds: 1.6, from: 0.4, steps: drag(s, 0.2, 1.5, 5) })),
  { name: 'pot-knock', seconds: 1, steps: [[0.2, 'pot', 2.5, 'stone']] },
  { name: 'pot-land', seconds: 2, steps: [[0.2, 'pot', 18, 'stone']] },
  { name: 'chatter', seconds: 3, steps: Array.from({ length: 300 }, (_, i) => [0.2 + i / 120, 'hit', 4 + (i % 3), 'stone'] as Step) },
  ...['piano', 'tuba', 'bass-drum', 'cello', 'cymbal'].map((p) => ({ name: `strike-${p}`, seconds: 3, section: 'orchestra', height: 50, steps: [[0.2, 'hit', 7, 'wood', `orchestra-${p}`]] as Step[] })),
  { name: 'wind-low', seconds: 8, height: 2, from: 2 },
  { name: 'wind-high', seconds: 8, height: 112, section: 'belltower', from: 2 },
  { name: 'fall', seconds: 5, height: 90, section: 'falls', fall: 3.4, steps: [[3.45, 'pot', 25, 'ice']] },
  { name: 'bell', seconds: 14, height: 114, section: 'belltower', steps: [[0.3, 'bell', 8]] },
  ...SECTIONS.map((s) => ({ name: `music-${s}`, seconds: 75, section: s, music: true, from: 8 })),
  { name: 'ending', seconds: 45, height: 114, section: 'belltower', music: true, steps: [[0.5, 'bell', 8], [0.5, 'finale', 0]] },
  { name: 'talk-low', seconds: 9, height: 2, music: true, voice: 'open-1' },
  { name: 'talk-high', seconds: 9, height: 112, section: 'belltower', music: true, voice: 'at-belltower' },
  { name: 'everything', seconds: 6, height: 112, section: 'belltower', music: true, voice: 'at-belltower', fall: 3, steps: [[1, 'bell', 12], ...drag('metal', 0.5, 5, 12), ...Array.from({ length: 60 }, (_, i) => [0.5 + i * 0.08, i % 2 ? 'hit' : 'pot', 20, SURFACES[i % 7]] as Step)] },
];

const browser = await chromium.launch();
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE', m.text().slice(0, 300)); });
await page.route('**/__soundcheck', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>sound check</title>' }));
await page.goto(`${url}/__soundcheck`);
if (wav) mkdirSync('.artifacts/voice', { recursive: true });

for (const scene of scenes) {
  if (only.length && !only.some((o) => scene.name.startsWith(o))) continue;
  const r = await page.evaluate(async ({ scene, wav }) => {
    // The page imports the game's modules by URL, so the types come from the checkout instead.
    const load = (f: string) => import(/* @vite-ignore */ `/src/client/audio/${f}.ts`);
    const { desk } = await load('audio') as typeof import('../../src/client/audio/audio.ts');
    const { Effects } = await load('fx') as typeof import('../../src/client/audio/fx.ts');
    const { SoundBank } = await load('bank') as typeof import('../../src/client/audio/bank.ts');
    const { Music } = await load('music') as typeof import('../../src/client/audio/music.ts');
    const RATE = 48_000, ctx = new OfflineAudioContext(2, scene.seconds * RATE, RATE), mix = desk(ctx), bank = new SoundBank(ctx, false);
    // The default sliders, through the same curve the game uses.
    const d = { master: 0.8, music: 0.6, voice: 1, sfx: 0.9 }, c = (v: number) => v ** 1.5;
    mix.master.gain.value = c(d.master);
    mix.music.gain.value = mix.musicEcho.gain.value = c(d.music);
    mix.voice.gain.value = c(d.voice);
    mix.sfx.gain.value = mix.sfxEcho.gain.value = c(d.sfx);
    const fx = new Effects(ctx, bank, mix.sfx, mix.sfxEcho), music = scene.music ? new Music(ctx, bank, mix.music, mix.musicEcho) : null;
    if (scene.voice) {
      const src = ctx.createBufferSource();
      src.buffer = await ctx.decodeAudioData(await (await fetch(`/voice/${scene.voice}.mp3`)).arrayBuffer());
      src.connect(mix.voice);
      src.start(0.5);
      music?.duckFor(true);
      fx.duckFor(true);
    }
    const steps = [...scene.steps ?? []], section = scene.section ?? 'allotment', top = scene.height ?? 2, dt = 1 / 60;
    const frame = () => {
      const t = ctx.currentTime, falling = !!scene.fall && t < scene.fall, v = falling ? 28 * Math.tanh((16 * t) / 28) : 0;
      const fell = scene.fall ? (28 * 28 / 16) * Math.log(Math.cosh((16 * Math.min(t, scene.fall)) / 28)) : 0;
      fx.update(dt, { height: top - fell, best: top, dropped: fell, airborne: falling, speed: v, sectionId: section, time: t, resting: !falling });
      music?.update({ height: top - fell, best: top, dropped: fell, airborne: falling, speed: v, sectionId: section, time: t, resting: !falling });
      while (steps[0] && steps[0][0] <= t) {
        const [, what, speed, surface, piece] = steps.shift()!;
        if (what === 'finale') music?.finale();
        else if (what === 'bell') fx.sim({ type: 'bell', speed });
        else if (what === 'scrape') fx.sim({ type: 'scrape', speed, x: 0, y: 0, surface: surface as 'stone' });
        else fx.sim({ type: 'hit', part: what === 'pot' ? 'pot' : 'head', speed, x: 0, y: 0, surface: surface as 'stone', pieceId: piece ?? 'x' });
      }
    };
    frame();
    for (let t = dt; t < scene.seconds - 0.01; t += dt) void ctx.suspend(t).then(() => { frame(); return ctx.resume(); });
    const out = await ctx.startRendering(), L = out.getChannelData(0), R = out.getChannelData(1);

    const from = Math.floor((scene.from ?? 0) * RATE), N = 4096, bands = [0, 0, 0, 0, 0, 0], edges = [0, 150, 500, 1500, 4000, 9000, 24_000];
    let peak = 0, sum = 0, bad = 0, clipped = 0, loudest = 0, centre = 0, total = 0;
    for (let i = from; i < L.length; i++) {
      const a = Math.max(Math.abs(L[i]!), Math.abs(R[i]!));
      if (!Number.isFinite(a)) bad++;
      if (a >= 0.99) clipped++;
      peak = Math.max(peak, a);
      sum += (L[i]! ** 2 + R[i]! ** 2) / 2;
    }
    // Plain DFT on a decimated set of frames would alias, so use a small FFT.
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let at = from; at + N <= L.length; at += N) {
      let e = 0;
      for (let i = 0; i < N; i++) { const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N); re[i] = (L[at + i]! + R[at + i]!) * 0.5 * w; im[i] = 0; e += re[i]! ** 2; }
      loudest = Math.max(loudest, Math.sqrt((e / N) * 2.67));
      for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j]!, re[i]!]; } }
      for (let len = 2; len <= N; len <<= 1) for (let i = 0; i < N; i += len) for (let k = 0; k < len / 2; k++) {
        const ang = (-2 * Math.PI * k) / len, cr = Math.cos(ang), ci = Math.sin(ang), p = i + k, q = p + len / 2;
        const xr = re[q]! * cr - im[q]! * ci, xi = re[q]! * ci + im[q]! * cr;
        re[q] = re[p]! - xr; im[q] = im[p]! - xi; re[p]! += xr; im[p]! += xi;
      }
      for (let k = 1; k < N / 2; k++) { const f = (k * RATE) / N, pw = re[k]! ** 2 + im[k]! ** 2; bands[edges.findIndex((x) => f < x) - 1]! += pw; centre += f * pw; total += pw; }
    }
    let pcm = '';
    if (wav) {
      const b = new Uint8Array(L.length * 4), v = new DataView(b.buffer);
      for (let i = 0; i < L.length; i++) { v.setInt16(i * 4, Math.max(-1, Math.min(1, L[i]!)) * 32767, true); v.setInt16(i * 4 + 2, Math.max(-1, Math.min(1, R[i]!)) * 32767, true); }
      for (let i = 0; i < b.length; i += 32_768) pcm += String.fromCharCode(...b.subarray(i, i + 32_768));
      pcm = btoa(pcm);
    }
    return { peak, rms: Math.sqrt(sum / (L.length - from)), loudest, bad, clipped, centre: centre / total, bands: bands.map((b) => Math.round((100 * b) / total)), pcm };
  }, { scene, wav });
  const db = (v: number) => (20 * Math.log10(v + 1e-9)).toFixed(1).padStart(6);
  const verdict = r.bad ? 'NOT FINITE' : r.clipped ? `CLIPS ${r.clipped}` : r.peak < 0.003 ? 'SILENT' : 'ok';
  console.log(`${scene.name.padEnd(18)} peak ${db(r.peak)}  average ${db(r.rms)}  loudest ${db(r.loudest)} dB  centre ${String(Math.round(r.centre)).padStart(5)} Hz  bands ${r.bands.map((b) => String(b).padStart(3)).join('')}  ${verdict}`);
  if (wav) {
    const data = Buffer.from(r.pcm, 'base64'), h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
    h.writeUInt32LE(48_000, 24); h.writeUInt32LE(192_000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
    writeFileSync(`.artifacts/voice/${scene.name}.wav`, Buffer.concat([h, data]));
  }
}
await browser.close();
