import type { MaterialName } from './kit.ts';
import { random } from './solid.ts';

/** Order here is the layer order in the texture arrays. */
export const LAYERS: MaterialName[] = [
  'sandstone', 'granite', 'slate', 'moss', 'soil', 'brick', 'plaster', 'wood', 'darkwood', 'bark', 'paint',
  'iron', 'rust', 'brass', 'glass', 'ice', 'snow', 'cloth', 'leaf', 'ceramic', 'gold',
];

/** Metres covered by one repeat of each texture. */
export const TILE: Record<MaterialName, number> = {
  sandstone: 2.7, granite: 1.7, slate: 2.2, moss: 1.3, soil: 1.7, brick: 2, plaster: 2.6, wood: 1.5, darkwood: 1.6, bark: 1.1, paint: 1.6,
  iron: 1.3, rust: 1.4, brass: 1.2, glass: 2, ice: 2.6, snow: 2, cloth: 0.6, leaf: 0.5, ceramic: 1.2, gold: 0.7,
};

export const METAL: Record<MaterialName, number> = {
  sandstone: 0, granite: 0, slate: 0, moss: 0, soil: 0, brick: 0, plaster: 0, wood: 0, darkwood: 0, bark: 0, paint: 0,
  iron: 0.72, rust: 0.12, brass: 0.9, glass: 0, ice: 0, snow: 0, cloth: 0, leaf: 0, ceramic: 0, gold: 1,
};

type Field = Float32Array;
type RGB = [number, number, number];
const hex = (s: string): RGB => [parseInt(s.slice(1, 3), 16) / 255, parseInt(s.slice(3, 5), 16) / 255, parseInt(s.slice(5, 7), 16) / 255];
const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const step = (a: number, b: number, v: number) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function lut(...stops: string[]): Float32Array {
  const s = stops.map(hex), out = new Float32Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const f = (i / 255) * (s.length - 1), k = Math.min(s.length - 2, Math.floor(f));
    for (let c = 0; c < 3; c++) out[i * 3 + c] = s[k]![c]! + (s[k + 1]![c]! - s[k]![c]!) * (f - k);
  }
  return out;
}

/** Colour ramps, dark to light, baked to 256 steps. */
const RAMPS = {
  wood: [lut('#3a281c', '#553a28', '#6f4d35', '#8a6648'), lut('#8f5f35', '#ab7a48', '#c4935c', '#d9b07c')],
  sandstone: [lut('#b67c4c', '#cb9563', '#dcae7c', '#e9c795', '#f4deb8')],
  granite: [lut('#4c4a4b', '#625f5f'), lut('#8b8683', '#a39d97', '#b7b0a6'), lut('#c9c3b6', '#ddd8cc'), lut('#b59a86', '#cbb09a')],
  slate: [lut('#3f4852', '#536069', '#66747c', '#7e8a8c')],
  moss: [lut('#3b4a22', '#56682e', '#75863e', '#95a052', '#b2b56c')],
  soil: [lut('#35261c', '#4d382a', '#6a4d38', '#84664a')],
  brick: [lut('#7c3827', '#9c4a34', '#b05c41', '#a8553f', '#c57a58'), lut('#9c8d79', '#c2b39c')],
  plaster: [lut('#c2ab8a', '#d8c5a6', '#e6d8bf', '#efe5d0')],
  bark: [lut('#2f241c', '#54412f', '#77604a', '#9a8468')],
  paint: [lut('#d3cfc8', '#e2dfd9', '#ecebe6')],
  iron: [lut('#3d4147', '#50555b', '#676c71', '#83878a')],
  rust: [lut('#5a2c1a', '#84452a', '#a65d34', '#c47e48')],
  brass: [lut('#a87a30', '#c79a48', '#ddb566', '#ecc988')],
  glass: [lut('#c2ded8', '#d4ebe6', '#e6f5f0')],
  ice: [lut('#4f93bd', '#76b4d4', '#9dd0e4', '#c5e7f0')],
  snow: [lut('#d3e0ec', '#e6eef5', '#f6fafc')],
  cloth: [lut('#bba582', '#d4c2a0', '#e8dabd')],
  leaf: [lut('#7d9a4a', '#97b25c', '#b3c978')],
  ceramic: [lut('#1f646c', '#2d8088', '#4a9da0', '#7fbdb4')],
  gold: [lut('#d59b35', '#ecb950', '#ffd67c')],
};

/** Tiling fractal gradient noise, `px` by `py` cells in the first octave. Spread evenly about 0.5. */
export function fractal(N: number, px: number, py: number, octaves: number, seed: number, gain = 0.5): Field {
  const out = new Float32Array(N * N), r = random(seed), x0 = new Int32Array(N), x1 = new Int32Array(N), fx = new Float32Array(N), wx = new Float32Array(N);
  let amp = 1;
  for (let o = 0; o < octaves && px <= N && py <= N; o++, px *= 2, py *= 2) {
    const gx = new Float32Array(px * py), gy = new Float32Array(px * py);
    for (let i = 0; i < gx.length; i++) { const a = r() * 6.2832; gx[i] = Math.cos(a) * amp; gy[i] = Math.sin(a) * amp; }
    for (let x = 0; x < N; x++) { const f = ((x + 0.5) / N) * px, i = Math.floor(f), t = f - i; x0[x] = i; x1[x] = (i + 1) % px; fx[x] = t; wx[x] = t * t * t * (t * (t * 6 - 15) + 10); }
    for (let y = 0; y < N; y++) {
      const f = ((y + 0.5) / N) * py, j = Math.floor(f), v = f - j, wy = v * v * v * (v * (v * 6 - 15) + 10), a = j * px, b = ((j + 1) % py) * px, row = y * N;
      for (let x = 0; x < N; x++) {
        const u = fx[x]!, w = wx[x]!, p = a + x0[x]!, q = a + x1[x]!, m = b + x0[x]!, n = b + x1[x]!;
        const n0 = gx[p]! * u + gy[p]! * v, n1 = gx[q]! * (u - 1) + gy[q]! * v, n2 = gx[m]! * u + gy[m]! * (v - 1), n3 = gx[n]! * (u - 1) + gy[n]! * (v - 1);
        const top = n0 + (n1 - n0) * w, bot = n2 + (n3 - n2) * w;
        out[row + x]! += top + (bot - top) * wy;
      }
    }
    amp *= gain;
  }
  let mean = 0, dev = 0;
  for (let i = 0; i < out.length; i++) mean += out[i]!;
  mean /= out.length;
  for (let i = 0; i < out.length; i++) dev += (out[i]! - mean) ** 2;
  const k = 0.21 / Math.sqrt(dev / out.length || 1);
  for (let i = 0; i < out.length; i++) out[i] = sat(0.5 + (out[i]! - mean) * k);
  return out;
}

/** Tiling cells: distance to the nearest point, gap to the second nearest (0 on borders), and a random id. */
function cells(N: number, cx: number, cy: number, seed: number): { near: Field; edge: Field; id: Field } {
  const r = random(seed), px = new Float32Array(cx * cy), py = new Float32Array(cx * cy), pid = new Float32Array(cx * cy);
  for (let i = 0; i < px.length; i++) { px[i] = 0.1 + r() * 0.8; py[i] = 0.1 + r() * 0.8; pid[i] = r(); }
  const near = new Float32Array(N * N), edge = new Float32Array(N * N), id = new Float32Array(N * N), row = new Int32Array(3), col = new Int32Array(3);
  for (let y = 0; y < N; y++) {
    const fy = (y / N) * cy, iy = Math.floor(fy);
    for (let v = 0; v < 3; v++) row[v] = ((iy + v - 1 + cy) % cy) * cx;
    for (let x = 0, last = -1; x < N; x++) {
      const fx = (x / N) * cx, ix = Math.floor(fx);
      if (ix !== last) { last = ix; for (let u = 0; u < 3; u++) col[u] = (ix + u - 1 + cx) % cx; }
      let a = 9, b = 9, k = 0;
      for (let v = 0; v < 3; v++) for (let u = 0; u < 3; u++) {
        const c = row[v]! + col[u]!, dx = ix + u - 1 + px[c]! - fx, dy = iy + v - 1 + py[c]! - fy, d = dx * dx + dy * dy;
        if (d < a) { b = a; a = d; k = c; } else if (d < b) b = d;
      }
      const i = y * N + x;
      near[i] = Math.sqrt(a); edge[i] = Math.sqrt(b) - Math.sqrt(a); id[i] = pid[k]!;
    }
  }
  return { near, edge, id };
}

export interface TextureSet { size: number; /** Which layers these are, in order. */ layers: number[]; /** Colour, with roughness in alpha. */ color: Uint8Array; /** Normal x and y, height, and nothing in alpha. */ normal: Uint8Array }

/** Two halves that take about as long and share little of the noise they are made from. */
export const HALVES: number[][] = [[], []];
for (const [i, m] of LAYERS.entries()) HALVES[['wood', 'darkwood', 'bark', 'plaster', 'paint', 'glass', 'ice', 'moss', 'soil', 'gold', 'leaf'].includes(m) ? 0 : 1]!.push(i);

/** Paints the materials asked for. Runs in a worker at load. */
export function paintTextures(N: number, layers: number[] = LAYERS.map((_, i) => i)): TextureSet {
  const M = N - 1, L = layers.length;
  const color = new Uint8Array(N * N * 4 * L), normal = new Uint8Array(N * N * 4 * L);
  const A = fractal(N, 4, 4, 6, 1), B = fractal(N, 6, 6, 6, 2), C = fractal(N, 3, 3, 4, 3), fine = fractal(N, 64, 64, 3, 4, 0.7), mid = fractal(N, 20, 20, 4, 5);
  /** The rest is only made if one of these layers wants it. */
  const wants = (...m: MaterialName[]) => layers.some((l) => m.includes(LAYERS[l]!)), none = new Float32Array(0), nothing = { near: none, edge: none, id: none };
  const grain = wants('wood', 'darkwood', 'bark', 'soil') ? fractal(N, 64, 3, 3, 6, 0.6) : none, broad = wants('wood', 'darkwood', 'plaster', 'paint', 'glass', 'ice') ? fractal(N, 10, 2, 4, 7) : none;
  const layer = wants('sandstone', 'slate') ? fractal(N, 2, 26, 4, 8, 0.55) : none, scratch = wants('sandstone', 'slate', 'iron', 'brass') ? fractal(N, 2, 128, 2, 9) : none;
  const small = wants('granite', 'snow', 'ceramic') ? cells(N, 56, 56, 10) : nothing, pebble = wants('moss', 'soil', 'gold') ? cells(N, 18, 18, 11) : nothing, big = wants('plaster', 'iron', 'brass', 'ice') ? cells(N, 5, 5, 12) : nothing;
  const barkCell = wants('bark') ? cells(N, 12, 5, 13) : nothing, chip = wants('ice', 'ceramic') ? cells(N, 9, 9, 14) : nothing;
  const idOf = random(77), brickId = Float32Array.from({ length: 384 }, idOf);
  const get = (f: Field, x: number, y: number) => f[(y & M) * N + (x & M)]!;

  // `paint` returns height in metres and writes colour and roughness here.
  let r = 0, g = 0, b = 0, rough = 0.9;
  const ramp = (t: number, table: Float32Array) => { const k = ((sat(t) * 255) | 0) * 3; r = table[k]!; g = table[k + 1]!; b = table[k + 2]!; };
  const blend = (c: number, w: number) => {
    if (w <= 0) return;
    if (w > 1) w = 1;
    r += ((c >> 16) / 255 - r) * w; g += (((c >> 8) & 255) / 255 - g) * w; b += ((c & 255) / 255 - b) * w;
  };
  const dim = (k: number) => { r *= k; g *= k; b *= k; };

  const wood = (x: number, y: number, i: number, dark: boolean): number => {
    // Growth rings cut lengthways: bands across x that wander slowly along y.
    const warp = (get(broad, x, y) - 0.5) * 90 + (C[i]! - 0.5) * 60, k = 6.2832 / N, ring = 0.5 + 0.5 * Math.sin((x + warp) * k * 15), hair = get(grain, x + warp * 0.3, y);
    const t = 0.5 * ring ** 1.6 + 0.5 * hair, crack = step(0.9, 1, get(grain, x * 2, (y >> 1) + 77)) * step(0.45, 0.75, B[i]!);
    if (dark) ramp(t * 0.8 + A[i]! * 0.25, RAMPS.wood[0]!); else ramp(t * 0.75 + A[i]! * 0.3, RAMPS.wood[1]!);
    blend(dark ? 0x8a8072 : 0xa89880, step(0.55, 0.95, get(A, x + warp, y + warp * 2)) * 0.35);
    dim(1 - crack * 0.6);
    rough = 0.78 + 0.14 * hair;
    return 0.0022 * hair + 0.0016 * ring - crack * 0.006;
  };

  const paint: Record<MaterialName, (x: number, y: number, i: number) => number> = {
    sandstone(x, y, i) {
      const w = (A[i]! - 0.5) * 14 + (C[i]! - 0.5) * 46, bed = get(layer, x, y + w), thin = get(scratch, x, y * 2 + w * 2), pit = step(0.2, 0.05, fine[i]! * 0.5 + mid[i]! * 0.5);
      ramp(0.22 + bed * 0.5 + thin * 0.12 + (B[i]! - 0.5) * 0.3, RAMPS.sandstone[0]!);
      blend(0xa8603a, step(0.74, 0.92, get(layer, x + 200, y + w * 1.2 + 140)) * 0.42);
      blend(0xfff0d2, step(0.8, 0.95, get(layer, x + 90, y + w + 300)) * 0.35);
      dim(0.92 + 0.14 * fine[i]! - pit * 0.1);
      rough = 0.86 + 0.1 * fine[i]!;
      return 0.006 * bed + 0.0015 * thin + 0.0028 * fine[i]! + 0.007 * mid[i]! - 0.002 * pit;
    },
    granite(x, y, i) {
      // Crystals, with their borders frayed by noise so they do not read as tiles.
      const j = ((y + (((get(fine, x + 91, y) - 0.5) * 17 + (get(mid, x, y + 40) - 0.5) * 12) | 0)) & M) * N + ((x + (((fine[i]! - 0.5) * 17 + (mid[i]! - 0.5) * 12) | 0)) & M), id = small.id[j]!;
      if (id < 0.22) ramp(id * 4.5, RAMPS.granite[0]!); else if (id < 0.62) ramp((id - 0.22) * 2.5, RAMPS.granite[1]!); else if (id < 0.85) ramp((id - 0.62) * 4.3, RAMPS.granite[2]!); else ramp((id - 0.85) * 6.6, RAMPS.granite[3]!);
      dim(0.9 + 0.2 * fine[i]!);
      const stain = step(0.52, 0.8, A[i]!), lichen = step(0.6, 0.72, get(mid, x + 60, y)) * step(0.5, 0.75, B[i]!);
      blend(0x6e6a5c, stain * 0.45); blend(0xb8b878, lichen * 0.55);
      dim(0.84 + 0.3 * C[i]!);
      rough = id > 0.62 && id < 0.85 ? 0.62 : 0.86;
      return 0.0012 * id + 0.004 * mid[i]! + 0.009 * A[i]! + 0.0016 * fine[i]!;
    },
    slate(x, y, i) {
      const w = (A[i]! - 0.5) * 60, s = get(layer, x, y + w), t = get(scratch, x, y * 2 + w), ledge = Math.floor(s * 7) / 7;
      ramp(ledge * 0.7 + t * 0.25 + (B[i]! - 0.5) * 0.3, RAMPS.slate[0]!);
      blend(0x8c7a68, step(0.62, 0.85, get(B, x + 90, y)) * 0.4);
      blend(0xc3c7a4, step(0.66, 0.74, get(mid, x, y + 130)) * step(0.55, 0.7, C[i]!) * 0.7);
      dim(0.88 + 0.2 * fine[i]!);
      rough = 0.68 + 0.2 * t;
      return 0.02 * ledge + 0.004 * t + 0.002 * fine[i]!;
    },
    moss(x, y, i) {
      const c = get(pebble.near, x + (((get(mid, x, y) - 0.5) * 34) | 0), y + (((B[i]! - 0.5) * 40) | 0)), tuft = 1 - sat(c * 1.25), f = get(fine, x * 2, y * 2);
      ramp(tuft * 0.22 + f * 0.5 + get(mid, x + 33, y) * 0.25 + (A[i]! - 0.5) * 0.42, RAMPS.moss[0]!);
      blend(0x8a7440, step(0.62, 0.85, B[i]!) * 0.5);
      rough = 0.96;
      return 0.009 * tuft + 0.006 * f + 0.012 * mid[i]!;
    },
    soil(x, y, i) {
      const own = pebble.id[i]!, size = 0.12 + 0.3 * ((own * 37) % 1), stone = own > 0.74 ? step(size, size * 0.72, pebble.near[i]! + (mid[i]! - 0.5) * 0.3) : 0, clod = get(mid, x, y);
      ramp(clod * 0.6 + A[i]! * 0.5 - 0.05, RAMPS.soil[0]!);
      blend(0xa4927a, stone * (0.3 + 0.5 * ((own * 91) % 1)));
      blend(0xb39a68, step(0.86, 0.96, get(grain, x + y, y)) * 0.5);
      dim(0.86 + 0.28 * fine[i]!);
      rough = 0.95;
      return 0.012 * clod + 0.014 * stone + 0.004 * fine[i]!;
    },
    brick(x, y, i) {
      const rows = 24, colsN = 8, v = (y / N) * rows, row = Math.floor(v), u = (x / N) * colsN + (row % 2) * 0.5, col = Math.floor(u) % colsN, fu = u - Math.floor(u), fv = v - row;
      const n = (get(mid, x, y) - 0.5) * 0.09 + (fine[i]! - 0.5) * 0.05, dx = Math.min(fu, 1 - fu) * 3, dy = Math.min(fv, 1 - fv), inside = step(0.06, 0.16, Math.min(dx, dy) + n);
      const id = brickId[row * 8 + col]!, id2 = brickId[192 + row * 8 + col]!;
      ramp(id, RAMPS.brick[0]!);
      if (id2 > 0.9) blend(0x4b342f, 0.65); else if (id2 < 0.08) blend(0xd9b48c, 0.5);
      dim(0.82 + 0.3 * get(mid, x + 40, y) + 0.08 * fine[i]!);
      const brickR = r, brickG = g, brickB = b;
      ramp(fine[i]! * 0.6 + A[i]! * 0.4, RAMPS.brick[1]!);
      r += (brickR - r) * inside; g += (brickG - g) * inside; b += (brickB - b) * inside;
      blend(0xe6dccb, step(0.68, 0.9, C[i]!) * 0.3);
      blend(0x3f3a34, step(0.62, 0.9, get(C, x + 200, y + 90)) * 0.35);
      rough = 0.9;
      return inside * (0.011 + 0.004 * id2) + 0.003 * fine[i]! + 0.004 * mid[i]! * inside;
    },
    plaster(x, y, i) {
      const crack = step(0.028, 0.006, get(big.edge, x + ((A[i]! - 0.5) * 60 | 0), y + ((B[i]! - 0.5) * 60 | 0))) * step(0.42, 0.62, C[i]!), trowel = get(broad, y, x);
      ramp(A[i]! * 0.55 + trowel * 0.35 + 0.05, RAMPS.plaster[0]!);
      blend(0xa98f6c, step(0.6, 0.95, get(broad, x, y)) * 0.4); blend(0xc98f6a, step(0.7, 0.95, B[i]!) * 0.3);
      dim((1 - crack * 0.5) * (0.94 + 0.09 * fine[i]!));
      rough = 0.9;
      return 0.004 * trowel + 0.005 * mid[i]! - crack * 0.008 + 0.0012 * fine[i]!;
    },
    wood: (x, y, i) => wood(x, y, i, false),
    darkwood: (x, y, i) => wood(x, y, i, true),
    bark(x, y, i) {
      const sx = x + (((A[i]! - 0.5) * 60) | 0), e = step(0.02, 0.4, get(barkCell.edge, sx, y)), id = get(barkCell.id, sx, y), f = get(grain, x + 30, y);
      ramp(e * 0.55 + f * 0.35 + id * 0.15, RAMPS.bark[0]!);
      blend(0x8d9468, step(0.66, 0.85, B[i]!) * 0.4);
      rough = 0.93;
      return 0.02 * e + 0.006 * f + 0.003 * fine[i]!;
    },
    paint(x, y, i) {
      const chipped = step(0.76, 0.8, get(mid, x, y) * 0.55 + B[i]! * 0.55), drip = get(broad, x, y);
      ramp(drip * 0.5 + A[i]! * 0.5, RAMPS.paint[0]!);
      dim(0.95 + 0.06 * fine[i]!);
      if (chipped > 0) { blend(0x8d7d6a, chipped * 0.9); dim(1 - chipped * 0.18 * fine[i]!); }
      rough = 0.5 + 0.35 * chipped + 0.12 * A[i]!;
      return 0.0035 * (1 - chipped) + 0.002 * drip + 0.0008 * fine[i]!;
    },
    iron(x, y, i) {
      const rustSpot = step(0.64, 0.84, B[i]! * 0.7 + get(mid, x + 20, y) * 0.4), ham = big.near[i]!;
      ramp(A[i]! * 0.5 + fine[i]! * 0.2 + get(scratch, y, x) * 0.3, RAMPS.iron[0]!);
      blend(0x7e4a2c, rustSpot * 0.75);
      rough = 0.42 + 0.2 * A[i]! + rustSpot * 0.35;
      return 0.0022 * mid[i]! + 0.0025 * ham + rustSpot * 0.0015 * fine[i]!;
    },
    rust(x, y, i) {
      const flake = step(0.5, 0.56, get(mid, x, y) * 0.5 + A[i]! * 0.55);
      ramp(B[i]! * 0.55 + fine[i]! * 0.45, RAMPS.rust[0]!);
      blend(0x4b4a4a, flake * 0.55); blend(0xd79a58, step(0.7, 0.9, C[i]!) * 0.4);
      rough = 0.84 - flake * 0.2;
      return 0.005 * (1 - flake) * fine[i]! + 0.004 * flake + 0.003 * mid[i]!;
    },
    brass(x, y, i) {
      const pat = step(0.58, 0.85, B[i]! * 0.75 + get(mid, x, y) * 0.35);
      ramp(A[i]! * 0.6 + get(scratch, x, y) * 0.35, RAMPS.brass[0]!);
      blend(0x5f8a78, pat * 0.55); blend(0x5b4220, step(0.65, 0.9, C[i]!) * 0.35);
      rough = 0.28 + 0.16 * A[i]! + pat * 0.4;
      return 0.0012 * mid[i]! + 0.0012 * big.near[i]!;
    },
    glass(x, y, i) {
      const smear = step(0.55, 0.9, get(broad, x, y));
      ramp(A[i]!, RAMPS.glass[0]!);
      rough = 0.06 + 0.22 * smear;
      return 0.0014 * C[i]! + 0.0006 * mid[i]!;
    },
    ice(x, y, i) {
      const wx = ((A[i]! - 0.5) * 90) | 0, wy = ((B[i]! - 0.5) * 90) | 0, seam = step(0.05, 0, get(big.edge, x + wx, y + wy)), hair = step(0.05, 0, get(chip.edge, x - wy, y + wx)) * step(0.4, 0.7, C[i]!), cloud = step(0.45, 0.85, get(A, x + 150, y + 40));
      ramp(C[i]! * 0.55 + get(broad, y, x) * 0.4, RAMPS.ice[0]!);
      blend(0xeefaff, Math.max(seam * 0.75, hair * 0.45, cloud * 0.5));
      rough = 0.1 + cloud * 0.35 + 0.08 * fine[i]!;
      return 0.008 * C[i]! + 0.003 * mid[i]! - 0.003 * seam;
    },
    snow(x, y, i) {
      ramp(A[i]! * 0.7 + fine[i]! * 0.3, RAMPS.snow[0]!);
      rough = 0.75 + (small.id[i]! > 0.96 ? -0.5 : 0.1);
      return 0.02 * A[i]! + 0.006 * get(mid, x, y) + 0.002 * fine[i]!;
    },
    cloth(x, y, i) {
      const k = (6.2832 * 48) / N, over = Math.sin(x * k), under = Math.sin(y * k), weave = 0.5 + 0.25 * (over * Math.sign(Math.sin((y * k) / 2)) + under * Math.sign(Math.sin((x * k) / 2)));
      ramp(weave * 0.5 + A[i]! * 0.5, RAMPS.cloth[0]!);
      blend(0xa08a68, step(0.65, 0.95, B[i]!) * 0.3);
      rough = 0.95;
      return 0.0011 * weave + 0.003 * mid[i]!;
    },
    leaf(x, y, i) {
      ramp(A[i]! * 0.7 + fine[i]! * 0.3, RAMPS.leaf[0]!);
      blend(0xc9b45c, step(0.75, 0.95, B[i]!) * 0.5);
      rough = 0.7;
      return 0.0008 * get(mid, x, y);
    },
    ceramic(x, y, i) {
      const craze = step(0.03, 0, get(chip.edge, x + (((A[i]! - 0.5) * 30) | 0), y)), pool = C[i]!;
      ramp(pool * 0.7 + mid[i]! * 0.25, RAMPS.ceramic[0]!);
      blend(0x1b3f44, craze * 0.3); blend(0xd8c9a0, small.id[i]! > 0.93 ? step(0.4, 0.2, small.near[i]!) * 0.6 : 0);
      rough = 0.16 + 0.1 * pool;
      return 0.0025 * pool + 0.0008 * mid[i]!;
    },
    gold(_x, _y, i) {
      ramp(A[i]!, RAMPS.gold[0]!);
      rough = 0.22 + 0.15 * mid[i]!;
      return 0.0016 * pebble.near[i]! + 0.0006 * mid[i]!;
    },
  };

  const H = new Float32Array(N * N);
  layers.forEach((which, l) => {
    const name = LAYERS[which]!, f = paint[name], at = l * N * N * 4, texel = TILE[name] / N;
    let lo = Infinity, hi = -Infinity;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, h = f(x, y, i), o = at + i * 4;
      H[i] = h; lo = Math.min(lo, h); hi = Math.max(hi, h);
      color[o] = sat(r) * 255; color[o + 1] = sat(g) * 255; color[o + 2] = sat(b) * 255; color[o + 3] = sat(rough) * 255;
    }
    for (let y = 0; y < N; y++) {
      const row = y * N, up = ((y - 1) & M) * N, down = ((y + 1) & M) * N, step = 2 * texel, range = hi - lo || 1;
      for (let x = 0; x < N; x++) {
        const o = at + (row + x) * 4;
        let nx = (H[row + ((x - 1) & M)]! - H[row + ((x + 1) & M)]!) / step, ny = (H[up + x]! - H[down + x]!) / step;
        const k = 1 / Math.sqrt(nx * nx + ny * ny + 1);
        nx *= k; ny *= k;
        normal[o] = nx * 127.5 + 127.5; normal[o + 1] = ny * 127.5 + 127.5; normal[o + 2] = ((H[row + x]! - lo) / range) * 255; normal[o + 3] = 255;
      }
    }
  });
  return { size: N, layers, color, normal };
}
