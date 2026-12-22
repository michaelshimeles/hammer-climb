import * as THREE from 'three';
import { POT_OUTLINE } from '../../shared/sim.ts';
import { Sculpt, TINT, add, clamp, cross, curve, lerp, norm, rand, rgb, shade, sub, type RGB, type V3 } from './sculpt.ts';

const CLAY = rgb('#9a5f3c');
const CLAY_DARK = rgb('#4a2c1e');
const SOIL = rgb('#3d2a1f');
/** Height of the soil the gardener is planted in. */
export const SOIL_Y = 0.335;

/** Right-hand edge of the collision outline, bottom to top, rounded a little between its corners. */
const WALL: V3[] = (() => {
  const side = POT_OUTLINE.filter((p) => p[0] > 0);
  const at = curve(side.map((p, i) => [i, p[0], p[1]]));
  const out: V3[] = [];
  const steps = [3, 4, 4, 3, 3];
  steps.forEach((n, i) => { for (let k = 0; k < n; k++) { const [r, y] = at(i + k / n) as [number, number]; out.push([r, y, 0]); } });
  // Over the lip and down inside.
  out.push([0.31, 0.366, 0], [0.306, 0.38, 0], [0.292, 0.384, 0], [0.275, 0.378, 0], [0.266, 0.362, 0]);
  return out;
})();
const GIRTH = Math.PI * 2 * 0.34;

interface Vert { u: number; v: number; p: V3; n: V3 }
interface Shard { rank: number; glaze: Vert[][]; vein: { v: Vert; d: number }[][]; }

const mix3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
type Side = { nx: number; ny: number; c: number; w: number };
const away = (h: Side, v: Vert) => h.c - h.nx * v.u - h.ny * v.v;

/** Splits a polygon by a line. `keep` is the part with away(h) >= inset. */
function split(poly: Vert[], h: Side, inset: number): { keep: Vert[]; rest: Vert[] } {
  if (poly.every((v) => away(h, v) >= inset)) return { keep: poly, rest: [] };
  if (poly.every((v) => away(h, v) < inset)) return { keep: [], rest: poly };
  const keep: Vert[] = [], rest: Vert[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
    const da = away(h, a) - inset, db = away(h, b) - inset;
    (da >= 0 ? keep : rest).push(a);
    if ((da >= 0) !== (db >= 0)) {
      const t = da / (da - db);
      const m: Vert = { u: lerp(a.u, b.u, t), v: lerp(a.v, b.v, t), p: mix3(a.p, b.p, t), n: mix3(a.n, b.n, t) };
      keep.push(m);
      rest.push(m);
    }
  }
  return { keep: keep.length > 2 ? keep : [], rest: rest.length > 2 ? rest : [] };
}

/**
 * The pot surface cut into shards along its cracks. Seeds bunch up where the pot
 * was once struck, so the pieces there are small and the ones far away are large.
 */
function cutShards(): Shard[] {
  const len = [0];
  for (let i = 1; i < WALL.length; i++) len.push(len[i - 1]! + Math.hypot(WALL[i]![0] - WALL[i - 1]![0], WALL[i]![1] - WALL[i - 1]![1]));
  const top = len.at(-1)!;
  // [angle from the front toward screen right, height share, gilding order]
  const seeds: [number, number, number][] = [
    [0.42, 0.44, 0], [0.8, 0.34, 9], [0.16, 0.3, 14], [0.62, 0.62, 5], [0.05, 0.6, 11], [1.25, 0.56, 2],
    [-0.5, 0.42, 7], [-0.42, 0.78, 3], [0.36, 0.86, 16], [-1.15, 0.6, 13], [-0.95, 0.24, 1], [1.05, 0.88, 12],
    [0.5, 0.1, 6], [-1.35, 0.92, 10],
    [2.1, 0.35, 4], [2.3, 0.8, 15], [3.1, 0.55, 8], [-2.5, 0.25, 17], [-2.2, 0.75, 18], [-1.75, 0.4, 19],
  ];
  const at = seeds.map((s) => [s[0] / (Math.PI * 2) * GIRTH, s[1] * top] as const);
  const rnd = rand(11), widths = seeds.map(() => seeds.map(() => 0.0066 + rnd() * 0.0052));
  const warp = (u: number, v: number): [number, number] => {
    const a = (u / GIRTH) * Math.PI * 2;
    return [u + 0.022 * Math.sin(v * 17 + a * 2) + 0.012 * Math.sin(v * 41 + a * 3), v + 0.022 * Math.sin(a * 5 + v * 6) + 0.011 * Math.sin(a * 13 + 1)];
  };
  const NU = 40;
  const verts = WALL.map((w, j) => Array.from({ length: NU + 1 }, (_, i): Vert => {
    const a = (i / NU) * Math.PI * 2, prev = WALL[Math.max(0, j - 1)]!, next = WALL[Math.min(WALL.length - 1, j + 1)]!;
    const t = norm(sub(next, prev)), n: V3 = [t[1], -t[0], 0];
    const [u, v] = warp((i / NU) * GIRTH, len[j]!);
    return { u, v, p: [w[0] * Math.sin(a), w[1], w[0] * Math.cos(a)], n: [n[0] * Math.sin(a), n[1], n[0] * Math.cos(a)] };
  }));
  return seeds.map((s, i) => {
    const me = at[i]!, sides: Side[] = [];
    at.forEach((o, j) => {
      for (const k of [-1, 0, 1]) {
        if (i === j) continue;
        const dx = o[0] + k * GIRTH - me[0], dy = o[1] - me[1], l = Math.hypot(dx, dy);
        const nx = dx / l, ny = dy / l;
        sides.push({ nx, ny, c: nx * (me[0] + dx / 2) + ny * (me[1] + dy / 2), w: widths[Math.min(i, j)]![Math.max(i, j)]! });
      }
    });
    const shard: Shard = { rank: (s[2] + 0.5) / seeds.length, glaze: [], vein: [] };
    for (let j = 0; j < WALL.length - 1; j++) for (let q = 0; q < NU; q++) {
      const quad = [verts[j]![q]!, verts[j]![q + 1]!, verts[j + 1]![q + 1]!, verts[j + 1]![q]!];
      const off = Math.round((me[0] - quad[0]!.u) / GIRTH) * GIRTH;
      let poly = quad.map((v) => ({ ...v, u: v.u + off }));
      for (const h of sides) { poly = split(poly, h, 0).keep; if (!poly.length) break; }
      if (!poly.length) continue;
      for (const h of sides) {
        if (!poly.length) break;
        const r = split(poly, h, h.w);
        if (r.rest.length) shard.vein.push(r.rest.map((v) => ({ v, d: Math.min(...sides.map((x) => clamp(away(x, v) / x.w))) })));
        poly = r.keep;
      }
      if (poly.length) shard.glaze.push(poly);
    }
    return shard;
  });
}

let shards: Shard[] | undefined;
const cut = () => (shards ??= cutShards());

const fan = (n: number, base: number) => Array.from({ length: n - 2 }, (_, i) => [base, base + i + 1, base + i + 2]).flat();

function skin(s: Sculpt, shard: Shard) {
  // Small differences in tone keep the mended pieces from reading as one casting.
  const tone = 0.93 + 0.14 * ((shard.rank * 7.3) % 1);
  const put = (polys: { p: V3; n: V3 }[][], tint: number, facet: number) => {
    for (const poly of polys) {
      const mid = norm(poly.reduce<V3>((a, v) => add(a, v.n), [0, 0, 0]));
      s.add(poly.map((v) => v.p), poly.map(() => [0, 0]), fan(poly.length, 0), { color: [tone, tone, tone], rough: 0.2, tint, aux: shard.rank, facet }, mid);
    }
  };
  put(shard.glaze, TINT.glaze, 0);
  put(shard.vein.map((poly) => poly.map(({ v, d }) => ({ p: add(v.p, v.n, 0.0045 * (1 - d)), n: v.n }))), TINT.vein, 1);
}

/** Smooth the glaze by reusing the lathe normals instead of the per-polygon ones. */
function relight(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), f = g.getAttribute('aSurf');
  const slope = (r: number, y: number): [number, number] => {
    let best = 1e9, out: [number, number] = [1, 0];
    for (let i = 0; i < WALL.length - 1; i++) {
      const a = WALL[i]!, b = WALL[i + 1]!, dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      const t = clamp(((r - a[0]) * dx + (y - a[1]) * dy) / l2), d = Math.hypot(a[0] + dx * t - r, a[1] + dy * t - y);
      if (d >= best) continue;
      best = d;
      const at = (k: number) => { const c = WALL[Math.max(0, k - 1)]!, e = WALL[Math.min(WALL.length - 1, k + 1)]!, m = norm(sub(e, c)); return [m[1], -m[0]] as const; };
      const na = at(i), nb = at(i + 1);
      out = [lerp(na[0], nb[0], t), lerp(na[1], nb[1], t)];
    }
    return out;
  };
  for (let i = 0; i < p.count; i++) {
    const vein = Math.round(f.getZ(i)) === TINT.vein, x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, z);
    const [nr, ny] = slope(r, y), smoothN: V3 = [(nr * x) / r, ny, (nr * z) / r];
    const m = vein ? norm(add(smoothN, [n.getX(i), n.getY(i), n.getZ(i)], 0.9)) : norm(smoothN);
    n.setXYZ(i, m[0], m[1], m[2]);
  }
}

let whole: THREE.BufferGeometry | undefined;
/** The mended pot in one piece, soil included. Shared by everyone. */
export function potGeometry(): THREE.BufferGeometry {
  if (whole) return whole;
  const s = new Sculpt();
  for (const shard of cut()) skin(s, shard);
  const g0 = s.build(false);
  relight(g0);
  const rest = new Sculpt();
  const dark = (_u: number, v: number): RGB => shade(CLAY_DARK, lerp(1, 0.35, v));
  rest.grid(40, 2, (u, v) => { const a = u * Math.PI * 2, r = lerp(0.266, 0.262, v), y = lerp(0.364, SOIL_Y - 0.02, v); return [r * Math.sin(a), y, r * Math.cos(a)]; }, { color: dark, facet: 0 }, 'in');
  soil(rest);
  rest.grid(40, 1, (u, v) => { const a = u * Math.PI * 2, r = 0.17 * v; return [r * Math.sin(a), -0.42, r * Math.cos(a)]; }, { color: CLAY, facet: 0 }, [0, -1, 0]);
  whole = join([g0, rest.build(false)]);
  return whole;
}

function soil(s: Sculpt) {
  const rnd = rand(5);
  s.grid(30, 3, (u, v) => { const a = u * Math.PI * 2, r = 0.264 * v; return [r * Math.sin(a), SOIL_Y + (v > 0.4 && v < 0.99 ? (rnd() - 0.3) * 0.02 : 0), r * Math.cos(a)]; }, { color: () => shade(SOIL, 0.8 + rnd() * 0.5), rough: 1, facet: 1 }, [0, 1, 0]);
  for (let i = 0; i < 9; i++) {
    const a = rnd() * 7, r = 0.243 + rnd() * 0.01, k = 0.007 + rnd() * 0.008;
    s.blob([r * Math.sin(a), SOIL_Y + 0.006, r * Math.cos(a)], [k, k * 0.8, k], 0, { color: shade(i % 3 ? SOIL : CLAY, 1.4), rough: 1, facet: 1 });
  }
}

function join(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(list[0]!.attributes)) {
    const parts = list.map((g) => g.getAttribute(name)), size = parts[0]!.itemSize;
    const all = new Float32Array(parts.reduce((n, a) => n + a.array.length, 0));
    let at = 0;
    for (const a of parts) { all.set(a.array, at); at += a.array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(all, size));
  }
  for (const g of list) g.dispose();
  return out;
}

export interface ShardMesh { geometry: THREE.BufferGeometry; centre: THREE.Vector3; radius: number }

/** Loose pieces with real thickness and raw clay edges, for the ending. The caller disposes them. */
export function shardMeshes(): ShardMesh[] {
  const T = 0.02;
  const pieces = cut().map((shard) => {
    const outer = new Sculpt();
    skin(outer, shard);
    const g0 = outer.build(false);
    relight(g0);
    const s = new Sculpt();
    const polys: { p: V3; n: V3 }[][] = [...shard.glaze, ...shard.vein.map((q) => q.map((x) => x.v))];
    const edges = new Map<string, { a: V3; b: V3; n: V3; m: V3; hits: number }>();
    const id = (p: V3) => p.map((x) => Math.round(x * 2e4)).join();
    for (const poly of polys) {
      const back = poly.map((v) => add(v.p, v.n, -T));
      s.add(back, back.map(() => [0, 0]), fan(back.length, 0), { color: CLAY, rough: 0.95, facet: 1 }, norm(poly.reduce<V3>((a, v) => add(a, v.n, -1), [0, 0, 0])));
      poly.forEach((v, i) => {
        const w = poly[(i + 1) % poly.length]!, a = id(v.p), b = id(w.p);
        if (a === b) return;
        const k = a < b ? `${a}|${b}` : `${b}|${a}`, e = edges.get(k);
        if (e) e.hits++; else edges.set(k, { a: v.p, b: w.p, n: v.n, m: w.n, hits: 1 });
      });
    }
    const c = new THREE.Vector3();
    let count = 0;
    for (const poly of polys) for (const v of poly) { c.add(new THREE.Vector3(...v.p)); count++; }
    c.divideScalar(count || 1);
    for (const e of edges.values()) {
      if (e.hits > 1) continue;
      const pts = [e.a, e.b, add(e.b, e.m, -T), add(e.a, e.n, -T)];
      const n = norm(cross(sub(pts[1]!, pts[0]!), sub(pts[3]!, pts[0]!)));
      const out: V3 = n[0] * (e.a[0] - c.x) + n[1] * (e.a[1] - c.y) + n[2] * (e.a[2] - c.z) > 0 ? n : [-n[0], -n[1], -n[2]];
      s.add(pts, pts.map(() => [0, 0]), [0, 1, 2, 0, 2, 3], { color: shade(CLAY, 1.25), rough: 0.95, facet: 1 }, out);
    }
    const geometry = join([g0, s.build(false)]);
    let radius = 0;
    for (const poly of polys) for (const v of poly) radius = Math.max(radius, c.distanceTo(new THREE.Vector3(...v.p)));
    return { geometry, centre: c, radius };
  });
  return pieces;
}

/** Clods of soil that spill out when the pot goes. */
export function clodGeometry(seed: number): THREE.BufferGeometry {
  const s = new Sculpt(), rnd = rand(seed);
  s.ball(1, (d) => { const k = 0.8 + rnd() * 0.35; return [d[0] * k, d[1] * k * 0.8, d[2] * k]; }, { color: () => shade(SOIL, 0.8 + rnd() * 0.6), rough: 1, facet: 1 });
  return s.build(false);
}
