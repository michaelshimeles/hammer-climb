import type { SurfaceId } from '../../shared/types.ts';

/**
 * Sounds as plain sample arrays, worked out once and then played many times.
 * No Web Audio in here, so tests can measure every sound directly.
 */
export type Rand = () => number;
export function seeded(seed: number): Rand {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One ringing partial: Hz, level, and seconds to fall by 60 dB. */
type Mode = readonly [freq: number, gain: number, ring: number];

const blank = (rate: number, seconds: number) => new Float32Array(Math.ceil(rate * seconds));

function ring(out: Float32Array, rate: number, modes: readonly Mode[], attack = 0.0006, from = 0, rnd?: Rand) {
  for (const [f, g, t60] of modes) {
    if (f > rate * 0.45) continue;
    const w = (2 * Math.PI * f) / rate, k = Math.exp(-6.91 / (t60 * rate)), cw = Math.cos(w) * k, sw = Math.sin(w) * k;
    const phase = rnd ? rnd() * 6.283 : 0;
    let c = Math.cos(phase) * g, s = Math.sin(phase) * g;
    const start = Math.floor(from * rate), rise = Math.max(1, attack * rate), end = Math.min(out.length, start + Math.ceil(t60 * rate * 1.3));
    for (let i = start; i < end; i++) {
      const n = i - start;
      out[i]! += n < rise ? s * (n / rise) : s;
      const c2 = c * cw - s * sw;
      s = s * cw + c * sw;
      c = c2;
    }
  }
}

interface Burst { lo: number; hi: number; gain: number; ring: number; attack?: number; from?: number; /** 0 is smooth noise, 1 is separate grains. */ grain?: number }
/** Filtered noise with a sharp start. */
function burst(out: Float32Array, rate: number, rnd: Rand, b: Burst) {
  const start = Math.floor((b.from ?? 0) * rate), rise = Math.max(1, (b.attack ?? 0.0005) * rate), k = Math.exp(-6.91 / (b.ring * rate));
  const end = Math.min(out.length, start + Math.ceil(b.ring * rate * 1.2)), grain = b.grain ?? 0;
  const lp = 1 - Math.exp((-2 * Math.PI * Math.min(b.hi, rate * 0.45)) / rate), hp = 1 - Math.exp((-2 * Math.PI * b.lo) / rate);
  let e = b.gain * 2, a1 = 0, a2 = 0, h = 0;
  for (let i = start; i < end; i++) {
    let x = rnd() * 2 - 1;
    if (grain > 0 && rnd() < grain * 0.97) x = 0; else if (grain > 0) x *= 1 + grain * 2;
    a1 += lp * (x - a1);
    a2 += lp * (a1 - a2);
    h += hp * (a2 - h);
    const n = i - start;
    out[i]! += (a2 - h) * e * (n < rise ? n / rise : 1);
    e *= k;
  }
}

/** A falling thump, like something heavy meeting something solid. */
function thump(out: Float32Array, rate: number, f0: number, f1: number, gain: number, t60: number) {
  const k = Math.exp(-6.91 / (t60 * rate)), glide = Math.exp(-1 / (0.03 * rate));
  let e = gain, ph = 0, d = f0 - f1;
  for (let i = 0; i < out.length; i++) {
    out[i]! += Math.sin(ph) * e * Math.min(1, i / (0.002 * rate));
    ph += (2 * Math.PI * (f1 + d)) / rate;
    d *= glide;
    e *= k;
  }
}

/** Scales to a peak and fades the last few milliseconds so nothing ends in a click. */
export function finish(x: Float32Array, rate: number, peak = 1): Float32Array {
  let m = 0;
  for (const v of x) m = Math.max(m, Math.abs(v));
  const g = m > 0 ? peak / m : 0, f = Math.min(x.length, Math.floor(0.02 * rate));
  for (let i = 0; i < x.length; i++) x[i]! *= g * Math.min(1, (x.length - 1 - i) / f);
  return x;
}

const spread = (rnd: Rand, modes: readonly Mode[], by = 0.03): Mode[] =>
  modes.map(([f, g, t]) => [f * (1 + (rnd() - 0.5) * 2 * by), g * (0.6 + rnd() * 0.8), t * (0.8 + rnd() * 0.4)]);

/** The steel head itself rings a little against anything hard. */
const HEAD: Mode[] = [[1870, 0.16, 0.16], [3140, 0.1, 0.12], [4790, 0.05, 0.08]];

/** The hammer head striking a surface at full strength. Softer hits are filtered at playback. */
export function hit(surface: SurfaceId, seed: number, rate: number): Float32Array {
  const r = seeded(seed * 31 + surface.length * 7 + surface.charCodeAt(0));
  const seconds: Record<SurfaceId, number> = { stone: 0.3, brick: 0.34, wood: 0.4, metal: 1.5, glass: 0.6, ice: 0.42, fabric: 0.36 };
  const o = blank(rate, seconds[surface]);
  switch (surface) {
    case 'stone':
      thump(o, rate, 190, 120, 0.55, 0.09);
      burst(o, rate, r, { lo: 500, hi: 3600, gain: 1, ring: 0.05 });
      ring(o, rate, spread(r, [[430, 0.4, 0.07], [985, 0.42, 0.06], [1730, 0.3, 0.045], [2650, 0.18, 0.035]], 0.07));
      ring(o, rate, spread(r, HEAD));
      break;
    case 'brick':
      thump(o, rate, 170, 105, 0.6, 0.1);
      burst(o, rate, r, { lo: 300, hi: 2400, gain: 0.95, ring: 0.07 });
      burst(o, rate, r, { lo: 900, hi: 5200, gain: 0.34, ring: 0.26, from: 0.018, grain: 0.95 });
      ring(o, rate, spread(r, [[310, 0.42, 0.08], [720, 0.36, 0.06], [1290, 0.2, 0.05]], 0.08));
      ring(o, rate, spread(r, HEAD).map(([f, g, t]) => [f, g * 0.6, t]));
      break;
    case 'wood':
      thump(o, rate, 150, 96, 0.5, 0.12);
      burst(o, rate, r, { lo: 250, hi: 2600, gain: 0.55, ring: 0.03 });
      ring(o, rate, spread(r, [[188, 0.7, 0.2], [421, 0.6, 0.16], [768, 0.42, 0.11], [1243, 0.25, 0.08], [1980, 0.12, 0.05]], 0.06));
      break;
    case 'metal':
      thump(o, rate, 160, 110, 0.35, 0.08);
      burst(o, rate, r, { lo: 1200, hi: 8000, gain: 0.4, ring: 0.025 });
      ring(o, rate, spread(r, [[312, 0.42, 1.1], [796, 0.4, 0.9], [1487, 0.32, 0.75], [2361, 0.24, 0.55], [3490, 0.15, 0.4], [4710, 0.09, 0.28], [6230, 0.05, 0.2]], 0.04), 0.0004, 0, r);
      break;
    case 'glass':
      burst(o, rate, r, { lo: 2500, hi: 11000, gain: 0.5, ring: 0.012 });
      thump(o, rate, 260, 190, 0.22, 0.05);
      ring(o, rate, spread(r, [[1240, 0.3, 0.2], [1960, 0.42, 0.36], [3330, 0.36, 0.3], [4740, 0.22, 0.22], [6580, 0.12, 0.16], [8210, 0.06, 0.1]], 0.05), 0.0004, 0, r);
      burst(o, rate, r, { lo: 3000, hi: 9000, gain: 0.1, ring: 0.22, from: 0.03, grain: 0.985 });
      break;
    case 'ice': {
      burst(o, rate, r, { lo: 1800, hi: 9500, gain: 0.8, ring: 0.022 });
      thump(o, rate, 230, 140, 0.4, 0.07);
      // The crack runs away through the ice and drops in pitch as it goes.
      let ph = 0;
      const end = Math.floor(0.12 * rate);
      for (let i = 0; i < end; i++) {
        const t = i / rate;
        o[i]! += Math.sin(ph) * 0.3 * Math.exp(-t / 0.025);
        ph += (2 * Math.PI * (900 + 3600 * Math.exp(-t / 0.018))) / rate;
      }
      ring(o, rate, spread(r, [[905, 0.24, 0.12], [2140, 0.24, 0.1], [3720, 0.14, 0.08]], 0.08));
      burst(o, rate, r, { lo: 2500, hi: 9000, gain: 0.16, ring: 0.3, from: 0.02, grain: 0.98 });
      break;
    }
    case 'fabric':
      thump(o, rate, 130, 78, 0.7, 0.13);
      burst(o, rate, r, { lo: 60, hi: 520, gain: 1, ring: 0.16, attack: 0.005 });
      burst(o, rate, r, { lo: 700, hi: 2600, gain: 0.1, ring: 0.12, attack: 0.008 });
      break;
  }
  return finish(o, rate);
}

/** The glazed pot knocking against something. */
export function pot(seed: number, rate: number): Float32Array {
  const r = seeded(seed + 900), o = blank(rate, 0.5);
  thump(o, rate, 165, 118, 0.5, 0.11);
  burst(o, rate, r, { lo: 400, hi: 3200, gain: 0.45, ring: 0.02 });
  ring(o, rate, spread(r, [[612, 0.55, 0.22], [1418, 0.4, 0.17], [2255, 0.24, 0.13], [3360, 0.12, 0.09]], 0.035));
  return finish(o, rate);
}

/** Landing hard: weight first, then the glaze complaining quietly. */
export function landing(seed: number, rate: number): Float32Array {
  const r = seeded(seed + 1700), o = blank(rate, 1.1);
  thump(o, rate, 118, 46, 1, 0.42);
  burst(o, rate, r, { lo: 50, hi: 420, gain: 0.8, ring: 0.16, attack: 0.002 });
  burst(o, rate, r, { lo: 700, hi: 3600, gain: 0.16, ring: 0.4, from: 0.03, grain: 0.96 });
  ring(o, rate, spread(r, [[486, 0.13, 0.85], [1126, 0.1, 0.7], [1893, 0.06, 0.5], [2874, 0.03, 0.35]], 0.02), 0.002);
  return finish(o, rate);
}

/** A short breath with a bit of voice in it. */
export function grunt(seed: number, rate: number): Float32Array {
  const r = seeded(seed + 2600), long = 0.17 + r() * 0.12, o = blank(rate, long + 0.12);
  const f0 = 118 + r() * 34, formants: [number, number, number][] = [[520 + r() * 90, 90, 1], [1120 + r() * 160, 130, 0.42], [2450, 220, 0.14]];
  const src = blank(rate, long + 0.12);
  let ph = 0, breath = 0;
  for (let i = 0; i < src.length; i++) {
    const t = i / rate / long, env = Math.min(1, t / 0.12) * Math.exp(-3.4 * Math.max(0, t - 0.25));
    ph += (f0 * (1.12 - 0.3 * t) * (1 + (r() - 0.5) * 0.05)) / rate;
    ph -= Math.floor(ph);
    breath += 0.35 * (r() * 2 - 1 - breath);
    src[i] = ((ph < 0.6 ? 1 - Math.cos((ph / 0.6) * Math.PI * 2) : 0) * 0.42 - 0.2 + breath * 0.9) * env;
  }
  for (const [f, width, g] of formants) {
    const k = Math.exp((-Math.PI * width) / rate), b1 = 2 * k * Math.cos((2 * Math.PI * f) / rate), b2 = -k * k, a0 = (1 - k) * g;
    let y1 = 0, y2 = 0;
    for (let i = 0; i < src.length; i++) { const y = a0 * src[i]! + b1 * y1 + b2 * y2; y2 = y1; y1 = y; o[i]! += y; }
  }
  return finish(o, rate);
}

/** Two seconds of dragging the head along a surface, made to loop without a seam. */
export function scrapeLoop(surface: SurfaceId, rate: number): Float32Array {
  const r = seeded(surface.charCodeAt(0) * 13 + surface.length), n = Math.floor(rate * 2), fade = Math.floor(rate * 0.2);
  const o = blank(rate, 2.2);
  const [lo, hi, grain, tone]: [number, number, number, number] = {
    stone: [500, 3200, 0.9, 0], brick: [320, 2300, 0.94, 0], wood: [220, 1500, 0.86, 240], metal: [1100, 6500, 0.55, 1650],
    glass: [2400, 9000, 0.6, 2950], ice: [1500, 7500, 0.82, 0], fabric: [180, 900, 0.1, 0],
  }[surface] as [number, number, number, number];
  burst(o, rate, r, { lo, hi, gain: 0.8, ring: 1e6, grain });
  burst(o, rate, r, { lo: lo * 0.5, hi: hi * 0.6, gain: 0.35, ring: 1e6 });
  // Drag is never even: it catches and lets go.
  let g = 1, to = 1;
  for (let i = 0; i < o.length; i++) {
    if (i % Math.floor(rate * 0.013) === 0) to = 0.35 + r() * 0.95;
    g += (to - g) * 0.004;
    o[i]! *= g;
    if (tone) o[i]! += Math.sin((2 * Math.PI * tone * i) / rate + 3 * Math.sin((2 * Math.PI * 7 * i) / rate)) * 0.03 * g * g;
  }
  const out = o.slice(0, n);
  for (let i = 0; i < fade; i++) { const k = i / fade; out[i] = o[i]! * Math.sqrt(k) + o[n + i]! * Math.sqrt(1 - k); }
  return level(out, 0.16);
}

/** Air. Loops without a seam. */
export function air(seed: number, rate: number, seconds = 6): Float32Array {
  const r = seeded(seed + 77), n = Math.floor(rate * seconds), fade = Math.floor(rate * 0.5), o = blank(rate, seconds + 0.5);
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < o.length; i++) {
    const w = r() * 2 - 1;
    a = 0.997 * a + w * 0.03; b = 0.96 * b + w * 0.08; c = 0.6 * c + w * 0.25;
    o[i] = a * 1.4 + b + c * 0.5;
  }
  const out = o.slice(0, n);
  for (let i = 0; i < fade; i++) { const k = i / fade; out[i] = o[i]! * Math.sqrt(k) + o[n + i]! * Math.sqrt(1 - k); }
  return level(out, 0.2);
}

/** Scales to an average level instead of a peak. For steady sounds. */
function level(x: Float32Array, rms: number): Float32Array {
  let s = 0;
  for (const v of x) s += v * v;
  const g = rms / Math.sqrt(s / x.length + 1e-12);
  for (let i = 0; i < x.length; i++) x[i] = Math.max(-1, Math.min(1, x[i]! * g));
  return x;
}

export const hertz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** A piano with felt between the hammers and the strings. `bright` 1 is a bare hammer inside the case. */
export function piano(midi: number, rate: number, bright = 0, seconds = 4.2): Float32Array {
  const r = seeded(midi), o = blank(rate, seconds), f = hertz(midi), modes: Mode[] = [];
  const life = Math.min(seconds * 1.1, 7 * 2 ** (-(midi - 45) / 22)), roll = 2.1 - bright * 1.1;
  for (let n = 1; n <= 7 + bright * 14; n++) {
    const p = f * n * Math.sqrt(1 + (0.00028 + bright * 0.0003) * n * n), g = (n === 1 ? 1 : 0.95 / n ** roll) * (0.8 + r() * 0.4);
    const t = life / n ** 0.75;
    // Two strings a hair apart, so the note breathes as it dies.
    modes.push([p * 0.99985, g * 0.6, t], [p * 1.00022, g * 0.45, t * 1.25]);
  }
  ring(o, rate, modes, bright ? 0.001 : 0.006);
  burst(o, rate, r, { lo: 60, hi: 380 + bright * 2500, gain: 0.16 + bright * 0.3, ring: 0.07, attack: 0.003 });
  return finish(o, rate);
}

/** Karplus-Strong string, plucked with a soft thumb. */
export function pluck(midi: number, rate: number, seconds = 3.2, damp = 0): Float32Array {
  const r = seeded(midi + 300), o = blank(rate, seconds), period = rate / hertz(midi) - 0.5, n = Math.floor(period - 0.2), frac = period - n;
  const line = new Float32Array(n + 2);
  let lp = 0;
  for (let i = 0; i < n; i++) { lp += 0.32 * (r() * 2 - 1 - lp); line[i] = lp; }
  const pick = Math.max(1, Math.floor(n * 0.21)), soft = line.slice();
  for (let i = 0; i < n; i++) line[i] = soft[i]! - soft[(i + pick) % n]!;
  const keep = 0.9985 - damp * 0.02 - Math.max(0, midi - 60) * 0.00006;
  let i0 = 0, last = 0, ap = 0;
  for (let i = 0; i < o.length; i++) {
    const x = line[i0]!, avg = (x + last) * 0.5 * keep;
    last = x;
    // All-pass for the fraction of a sample, or high notes go out of tune.
    const c = (1 - frac) / (1 + frac), y = c * avg + ap;
    ap = avg - c * y;
    line[i0] = y;
    i0 = i0 + 1 >= n ? 0 : i0 + 1;
    o[i] = x * Math.min(1, i / (0.0015 * rate));
  }
  ring(o, rate, [[105, 0.09, 0.12], [212, 0.06, 0.09]], 0.002);
  return finish(o, rate);
}

/** Music box comb. */
export function box(midi: number, rate: number, seconds = 2.8): Float32Array {
  const r = seeded(midi + 600), o = blank(rate, seconds), f = hertz(midi);
  ring(o, rate, [[f, 1, 2.6], [f * 1.0016, 0.35, 2.2], [f * 2.76, 0.12, 0.6], [f * 5.4, 0.07, 0.25]], 0.0015);
  burst(o, rate, r, { lo: 1500, hi: 6000, gain: 0.05, ring: 0.01 });
  return finish(o, rate);
}

export type Instrument = 'piano' | 'strings' | 'drum' | 'brass' | 'cymbal' | 'bars' | 'pipe';
const NAMES: [RegExp, Instrument][] = [
  [/piano|keyboard|keys?\b|\bharp(?!oon)|clavi|\blid\b|\bleg/, 'piano'],
  [/timpani|drum|kettle|\btom\b|tambour|bongo/, 'drum'],
  [/tuba|horn|trumpet|trombone|brass|bugle|cornet|euphonium|sousaphone|bell-?mouth/, 'brass'],
  [/cymbal|gong|hi-?hat/, 'cymbal'],
  [/triangle|xylo|marimba|glock|vibraphone|celesta|chime/, 'bars'],
  [/violin|viola|cello|fiddle|\bbass(?!oon)|guitar|lute|banjo|string|\bneck|\bscroll|\bpeg/, 'strings'],
  [/organ|flute|clarinet|oboe|bassoon|pipe|recorder|accordion|sax/, 'pipe'],
];
/** Reads the instrument out of a piece id such as "orchestra-grand-piano-lid". */
export function instrumentOf(pieceId: string): Instrument | null {
  const id = pieceId.toLowerCase().replace(/^orchestra-?/, '');
  return NAMES.find(([re]) => re.test(id))?.[1] ?? null;
}

/** An abandoned instrument being struck with a hammer. */
export function instrument(kind: Instrument, midi: number, rate: number): Float32Array {
  const r = seeded(midi * 3 + kind.length), f = hertz(midi);
  switch (kind) {
    case 'piano': {
      // Hitting the case shakes several strings at once, the low ones longest.
      const o = blank(rate, 4.5);
      for (const [step, g] of [[-12, 0.8], [0, 1], [7, 0.5], [12, 0.45], [16, 0.25]] as const) {
        const one = piano(midi + step, rate, 0.8, 4.5), late = Math.floor(r() * 0.03 * rate);
        for (let i = late; i < o.length; i++) o[i]! += one[i - late]! * g;
      }
      thump(o, rate, 120, 74, 0.8, 0.2);
      return finish(o, rate);
    }
    case 'strings': {
      const o = pluck(midi, rate, 2.2, 0.25);
      ring(o, rate, [[178, 0.3, 0.16], [292, 0.24, 0.14], [471, 0.14, 0.1]]);
      return finish(o, rate);
    }
    case 'drum': {
      const o = blank(rate, 1.5), low = hertz(36 + (midi % 12));
      thump(o, rate, low * 1.5, low, 1, 0.9);
      ring(o, rate, [[low * 1.5, 0.34, 0.7], [low * 1.99, 0.24, 0.5], [low * 2.44, 0.14, 0.4], [low * 2.9, 0.08, 0.3]], 0.002);
      burst(o, rate, r, { lo: 90, hi: 1500, gain: 0.4, ring: 0.06, attack: 0.001 });
      return finish(o, rate);
    }
    case 'brass': {
      // A clank on the bell of the horn, then a surprised low note.
      const o = blank(rate, 1.6), low = f / 2;
      for (let n = 1; n <= 9; n++) {
        const w = (2 * Math.PI * low * n) / rate, late = 0.035 + n * 0.006;
        for (let i = Math.floor(late * rate); i < o.length; i++) {
          const t = i / rate - late, e = Math.min(1, t / 0.05) * Math.exp(-t * (3.2 + n * 0.8));
          o[i]! += Math.sin(w * i + 0.18 * Math.sin((2 * Math.PI * 5.2 * i) / rate)) * e * (0.5 / n ** 0.8);
        }
      }
      ring(o, rate, spread(r, [[417, 0.2, 0.8], [1033, 0.16, 0.6], [1762, 0.1, 0.45], [2790, 0.06, 0.3]], 0.03), 0.0005, 0, r);
      return finish(o, rate);
    }
    case 'cymbal': {
      const o = blank(rate, 2.6), modes: Mode[] = [];
      for (let i = 0; i < 26; i++) modes.push([320 * 1.135 ** i * (1 + r() * 0.07), 0.5 / (1 + i * 0.12), 0.7 + r() * 1.7]);
      ring(o, rate, modes, 0.002, 0, r);
      burst(o, rate, r, { lo: 2500, hi: 12000, gain: 0.7, ring: 1.3, attack: 0.002 });
      return finish(o, rate);
    }
    case 'bars': {
      const o = blank(rate, 1.6), g = f * 2;
      ring(o, rate, [[g, 1, 1.1], [g * 3.93, 0.3, 0.3], [g * 9.2, 0.08, 0.09]], 0.0008);
      burst(o, rate, r, { lo: 500, hi: 4000, gain: 0.2, ring: 0.02 });
      return finish(o, rate);
    }
    case 'pipe': {
      const o = blank(rate, 1.1);
      for (const [n, g] of [[1, 0.8], [2, 0.22], [3, 0.3], [5, 0.08]] as const) {
        const w = (2 * Math.PI * f * n) / rate;
        for (let i = 0; i < o.length; i++) { const t = i / rate; o[i]! += Math.sin(w * i) * g * Math.min(1, t / 0.045) * Math.exp(-t * 4.6); }
      }
      burst(o, rate, r, { lo: 600, hi: 3500, gain: 0.3, ring: 0.3, attack: 0.02 });
      ring(o, rate, [[240, 0.3, 0.1], [610, 0.2, 0.08]]);
      return finish(o, rate);
    }
  }
}

/** Several tonnes of bronze, struck once. The low hum outlasts everything else. */
export function bell(rate: number, seconds = 15): Float32Array {
  const r = seeded(4242), o = blank(rate, seconds), f = 146.8;
  const partials: Mode[] = [
    [0.5, 0.75, 26], [1, 0.85, 17], [1.19, 0.8, 13], [1.5, 0.38, 9], [2, 1, 9.5], [2.51, 0.3, 5.5], [2.66, 0.26, 5],
    [3.01, 0.42, 4.6], [4.17, 0.34, 3.4], [5.43, 0.24, 2.4], [6.79, 0.17, 1.8], [8.21, 0.11, 1.3], [9.7, 0.08, 1], [11.3, 0.05, 0.7], [13.1, 0.03, 0.5],
  ].map(([k, g, t]) => [k! * f, g!, t!] as const);
  // A cast bell is never quite round, so each partial is a slightly mistuned pair that beats.
  ring(o, rate, partials.flatMap(([p, g, t]) => [[p * 0.9994, g * 0.8, t], [p * 1.0007, g * 0.3, t * 0.94]] as Mode[]), 0.0015, 0, r);
  thump(o, rate, 92, 52, 1.1, 0.5);
  burst(o, rate, r, { lo: 300, hi: 5200, gain: 0.7, ring: 0.09 });
  const fade = Math.floor(rate * 3);
  for (let i = 0; i < fade; i++) o[o.length - 1 - i]! *= i / fade;
  return finish(o, rate);
}

/** Impulse response of a large, soft space. One call per ear. */
export function hall(seed: number, rate: number, seconds = 2.8): Float32Array {
  const r = seeded(seed + 5000), o = blank(rate, seconds);
  let lp = 0, hp = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / rate, x = (r() * 2 - 1) * Math.exp((-6.91 * t) / seconds) * Math.min(1, t / 0.012);
    // Highs die first, as they do in a real room.
    const k = 0.55 * Math.exp(-t * 1.5) + 0.05;
    lp += k * (x - lp);
    hp += 0.02 * (lp - hp);
    o[i] = lp - hp;
  }
  for (let i = 0; i < 7; i++) { const at = Math.floor((0.011 + r() * 0.07) * rate); o[at]! += (r() < 0.5 ? -1 : 1) * (0.4 - i * 0.04); }
  return finish(o, rate, 0.5);
}
