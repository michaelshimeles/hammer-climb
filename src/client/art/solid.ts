import { ShapeUtils, Vector2 } from 'three';
import type { Vec2 } from '../../shared/types.ts';

/**
 * How far a front face must pull in from the outline per metre it sticks out
 * toward the camera. The camera is about 15.6 m away and a hammer can land
 * about 2.6 m from its centre, so anything steeper would hide the real edge.
 */
export const PULL_IN = 0.17;

export interface SolidOptions {
  depth: number;
  bevel?: number;
  crag: number;
  seed: number;
  /** Direction of the grain in radians. Null keeps textures level with the world. */
  grain?: number;
  /** Shift the texture so neighbouring solids differ. */
  scatter: boolean;
}

/** Unindexed triangles. `uv` is in metres and `shade` is a brightness per corner. */
export interface SolidData {
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  shade: Float32Array;
  /** Where the front face ended up, and how much the brow drops for each metre toward the camera. */
  front: number;
  slope: number;
}

export function random(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth value noise in 2D, 0 to 1. */
export function noise2(x: number, y: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const h = (a: number, b: number) => {
    let n = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(seed | 0, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1103515245);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v;
}

export function insidePolygon(pts: readonly Vec2[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!, b = pts[j]!;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

export function edgeDistance(pts: readonly Vec2[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l));
    best = Math.min(best, (a[0] + dx * t - x) ** 2 + (a[1] + dy * t - y) ** 2);
  }
  return Math.sqrt(best);
}

/** Drops repeated and collinear points and makes the outline counter-clockwise. */
function clean(input: readonly Vec2[]): Vec2[] {
  let pts = input.filter((p, i) => { const q = input[(i + 1) % input.length]!; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4; });
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i]!, b = pts[(i + 1) % pts.length]!; area += a[0] * b[1] - b[0] * a[1]; }
  if (area < 0) pts = [...pts].reverse();
  for (let i = 0; i < pts.length && pts.length > 3;) {
    const a = pts[(i + pts.length - 1) % pts.length]!, b = pts[i]!, c = pts[(i + 1) % pts.length]!;
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / l < 5e-4) pts.splice(i, 1); else i++;
  }
  return pts;
}

/** Radius of roughly the largest circle that fits inside. */
function inradius(pts: Vec2[]): number {
  let area = 0, per = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    area += (a[0] * b[1] - b[0] * a[1]) / 2;
    per += Math.hypot(b[0] - a[0], b[1] - a[1]);
    x0 = Math.min(x0, a[0]); x1 = Math.max(x1, a[0]); y0 = Math.min(y0, a[1]); y1 = Math.max(y1, a[1]);
  }
  let r = area / per;
  for (let i = 1; i < 14; i++) for (let j = 1; j < 14; j++) {
    const x = x0 + ((x1 - x0) * i) / 14, y = y0 + ((y1 - y0) * j) / 14;
    if (insidePolygon(pts, x, y)) r = Math.max(r, edgeDistance(pts, x, y));
  }
  return r;
}

/** Direction of the longest edge. */
export function longAxis(pts: readonly Vec2[]): number {
  let best = 0, a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!, q = pts[(i + 1) % pts.length]!, l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l > best + 1e-3) { best = l; a = Math.atan2(q[1] - p[1], q[0] - p[0]); }
  }
  return a;
}

/** Triangulation that keeps every outline edge while points are dropped in. */
class Mesh2 {
  readonly x: number[] = [];
  readonly y: number[] = [];
  readonly tris: [number, number, number][] = [];
  /** Directed edge to the triangle on its left. */
  private readonly edges = new Map<number, number>();

  constructor(pts: Vec2[]) {
    for (const p of pts) { this.x.push(p[0]); this.y.push(p[1]); }
    for (const f of ShapeUtils.triangulateShape(pts.map((p) => new Vector2(p[0], p[1])), [])) {
      const [a, b, c] = f as [number, number, number];
      this.set(this.tris.length, this.area(a, b, c) > 0 ? [a, b, c] : [a, c, b]);
    }
  }

  private key(a: number, b: number) { return a * 65536 + b; }
  private area(a: number, b: number, c: number) { return (this.x[b]! - this.x[a]!) * (this.y[c]! - this.y[a]!) - (this.y[b]! - this.y[a]!) * (this.x[c]! - this.x[a]!); }
  private set(i: number, t: [number, number, number]) {
    this.tris[i] = t;
    this.edges.set(this.key(t[0], t[1]), i); this.edges.set(this.key(t[1], t[2]), i); this.edges.set(this.key(t[2], t[0]), i);
  }

  /** Splits outline edge a to b at a point on it. */
  splitEdge(a: number, b: number, x: number, y: number): number {
    const i = this.edges.get(this.key(a, b));
    const m = this.x.push(x) - 1; this.y.push(y);
    if (i === undefined) return m;
    const c = this.tris[i]!.find((v) => v !== a && v !== b)!;
    this.edges.delete(this.key(a, b));
    this.set(i, [a, m, c]);
    this.set(this.tris.length, [m, b, c]);
    this.legal(c, a, m); this.legal(b, c, m);
    return m;
  }

  insert(x: number, y: number, minGap: number): number {
    for (let i = 0; i < this.x.length; i++) if ((this.x[i]! - x) ** 2 + (this.y[i]! - y) ** 2 < minGap * minGap) return -1;
    const p = this.x.push(x) - 1; this.y.push(y);
    for (let i = 0; i < this.tris.length; i++) {
      const [a, b, c] = this.tris[i]!, all = this.area(a, b, c);
      const u = this.area(a, b, p), v = this.area(b, c, p), w = this.area(c, a, p);
      if (Math.min(u, v, w) < all * 1e-3) continue;
      this.set(i, [a, b, p]);
      this.set(this.tris.length, [b, c, p]);
      this.set(this.tris.length, [c, a, p]);
      this.legal(a, b, p); this.legal(b, c, p); this.legal(c, a, p);
      return p;
    }
    this.x.pop(); this.y.pop();
    return -1;
  }

  /** Flips edge a to b, opposite p, when the far corner is inside the circle. */
  private legal(a: number, b: number, p: number) {
    const j = this.edges.get(this.key(b, a)), i = this.edges.get(this.key(a, b));
    if (j === undefined || i === undefined) return;
    const q = this.tris[j]!.find((v) => v !== a && v !== b)!;
    const ax = this.x[a]! - this.x[q]!, ay = this.y[a]! - this.y[q]!, bx = this.x[b]! - this.x[q]!, by = this.y[b]! - this.y[q]!, cx = this.x[p]! - this.x[q]!, cy = this.y[p]! - this.y[q]!;
    const det = (ax * ax + ay * ay) * (bx * cy - cx * by) - (bx * bx + by * by) * (ax * cy - cx * ay) + (cx * cx + cy * cy) * (ax * by - bx * ay);
    if (det <= 1e-10 || this.area(a, q, p) <= 1e-9 || this.area(q, b, p) <= 1e-9) return;
    this.edges.delete(this.key(a, b)); this.edges.delete(this.key(b, a));
    this.set(i, [a, q, p]);
    this.set(j, [q, b, p]);
    this.legal(a, q, p); this.legal(q, b, p);
  }
}

/** Builds a faceted solid whose outline at z = 0 is exactly `input`. */
export function buildSolid(input: readonly Vec2[], o: SolidOptions): SolidData {
  const pts = clean(input), n = pts.length, rnd = random(o.seed * 7 + 13), crag = Math.max(0, Math.min(1, o.crag));
  const rad = inradius(pts);
  let y0 = Infinity, y1 = -Infinity;
  for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }

  const want = o.depth / 2;
  const bevel = Math.min(Math.max(o.bevel ?? (crag > 0 ? 0.1 + 0.2 * want : Math.min(0.05, want * 0.5)), want * PULL_IN * 1.1), rad * 0.72);
  const front = Math.min(want, bevel / PULL_IN), back = o.depth - front;

  const mesh = new Mesh2(pts);
  // Outline points in order, with extra ones along each edge so the rim can chip.
  const ring: number[] = [], step = crag > 0 ? Math.max(0.34, Math.min(0.8, rad * 0.7)) : 1.1;
  for (let i = 0; i < n; i++) {
    const a = pts[i]!, b = pts[(i + 1) % n]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    ring.push(i);
    const k = Math.max(1, Math.round(len / step));
    let prev = i;
    for (let j = 1; j < k; j++) {
      const t = (j + (rnd() - 0.5) * 0.5 * crag) / k;
      prev = mesh.splitEdge(prev, (i + 1) % n, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
      ring.push(prev);
    }
  }
  const m = ring.length, z: number[] = new Array(mesh.x.length).fill(0), shade: number[] = new Array(mesh.x.length).fill(1.06);
  // Inward direction at each outline point.
  const inX: number[] = [], inY: number[] = [];
  for (let i = 0; i < m; i++) {
    const p = ring[(i + m - 1) % m]!, c = ring[i]!, q = ring[(i + 1) % m]!;
    const e = (a: number, b: number) => { const dx = mesh.x[b]! - mesh.x[a]!, dy = mesh.y[b]! - mesh.y[a]!, l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l] as const; };
    const u = e(p, c), v = e(c, q), sx = u[0] + v[0], sy = u[1] + v[1], l2 = Math.max(0.5, (sx * sx + sy * sy) / 2);
    inX.push(sx / l2); inY.push(sy / l2);
  }

  const H = Math.max(0.4, y1 - y0);
  const put = (x: number, y: number, zed: number, gap: number, s: number) => {
    if (!insidePolygon(pts, x, y)) return;
    const d = edgeDistance(pts, x, y);
    if (d < rad * 0.05 + 0.004) return;
    const id = mesh.insert(x, y, gap);
    if (id < 0) return;
    z[id] = Math.min(zed, d / PULL_IN);
    shade[id] = s;
  };
  /** Front depth of the face itself. Rough faces belly out and tuck under at the foot. */
  const face = (x: number, y: number) => {
    if (!crag) return front;
    const low = (y1 - y) / H, f = 0.7 / Math.max(0.7, Math.min(1.6, rad)), swell = Math.min(front, 1.1);
    return front - crag * swell * (0.42 * noise2(x * f + 9, y * f + 4, o.seed) + 0.26 * low * low + 0.1 * rnd());
  };
  const gap = crag > 0 ? Math.max(0.05, bevel * 0.45) : 0.004, deep = crag > 0 && bevel > 0.4;
  // Deep solids get a clean brow first, or stray triangles cut across it and leave fins.
  if (deep) for (let i = 0; i < m; i++) {
    const j = (i + 1) % m, x = mesh.x[ring[i]!]! + inX[i]! * bevel, y = mesh.y[ring[i]!]! + inY[i]! * bevel, x2 = mesh.x[ring[j]!]! + inX[j]! * bevel, y2 = mesh.y[ring[j]!]! + inY[j]! * bevel;
    put(x, y, front, step * 0.2, 1.02);
    put((x + x2) / 2, (y + y2) / 2, front, step * 0.2, 1.02);
  }
  for (let i = 0; i < m; i++) {
    const x = mesh.x[ring[i]!]!, y = mesh.y[ring[i]!]!;
    if (deep) {
      for (let k = 0; k < 2; k++) {
        const t = (k + 0.4 + 0.5 * rnd()) / 3.4, slip = (rnd() - 0.5) * step * 0.8, d = bevel * t;
        put(x + inX[i]! * d - inY[i]! * slip, y + inY[i]! * d + inX[i]! * slip, front * t * (0.97 + 0.03 * rnd()), step * 0.3, 1.04 - t * 0.02);
      }
      const under = bevel * (1.25 + 0.3 * rnd());
      put(x + inX[i]! * under, y + inY[i]! * under, face(x, y), step * 0.4, 1);
    } else if (crag > 0) {
      const wide = bevel * (0.65 + 0.8 * noise2(i * 0.63, o.seed * 3.1, o.seed)), lip = wide * (0.4 + 0.2 * rnd());
      const slip = (rnd() - 0.5) * step * 0.5;
      put(x + inX[i]! * lip - inY[i]! * slip, y + inY[i]! * lip + inX[i]! * slip, face(x, y) * (0.5 + 0.28 * rnd()), gap, 1.04);
      put(x + inX[i]! * wide * 1.25, y + inY[i]! * wide * 1.25, face(x, y) * (0.88 + 0.12 * rnd()), gap, 1);
    } else put(x + inX[i]! * bevel, y + inY[i]! * bevel, front, gap, 1);
  }
  // Scattered points across the face give the big carved planes.
  const cell = crag > 0 ? Math.max(0.42, Math.min(1.15, rad * 0.62)) : 1.6;
  let bx0 = Infinity, bx1 = -Infinity;
  for (const p of pts) { bx0 = Math.min(bx0, p[0]); bx1 = Math.max(bx1, p[0]); }
  for (let y = y0 + cell * 0.5; y < y1; y += cell) for (let x = bx0 + cell * 0.5; x < bx1; x += cell) {
    const px = x + (rnd() - 0.5) * cell * 0.9, py = y + (rnd() - 0.5) * cell * 0.9;
    if (edgeDistance(pts, px, py) > bevel * 1.5) put(px, py, face(px, py), cell * 0.45, 0.98);
  }

  const P: number[] = [], S: number[] = [];
  const tri = (a: number[], b: number[], c: number[], sa: number, sb: number, sc: number) => { P.push(...a, ...b, ...c); S.push(sa, sb, sc); };
  for (const [a, b, c] of mesh.tris) {
    const v = crag > 0 ? 0.93 + 0.14 * rnd() : 1;
    tri([mesh.x[a]!, mesh.y[a]!, z[a]!], [mesh.x[b]!, mesh.y[b]!, z[b]!], [mesh.x[c]!, mesh.y[c]!, z[c]!], shade[a]! * v, shade[b]! * v, shade[c]! * v);
  }
  // Walls run straight back from the outline. Tops stay level because people stand on them.
  const rows = crag > 0 ? [0.45, 1] : [1];
  let last = ring.map((id) => [mesh.x[id]!, mesh.y[id]!, 0]);
  let lastShade = 1.04;
  for (const r of rows) {
    const next = ring.map((id, i) => {
      const up = Math.min(1, Math.max(0, -inY[i]!));
      const inset = Math.min(rad * 0.3, crag * (0.02 + 0.14 * rnd() * r) * (1 - 0.75 * up));
      return [mesh.x[id]! + inX[i]! * inset, mesh.y[id]! + inY[i]! * inset, -back * r * (1 - crag * 0.3 * rnd())];
    });
    const s = 1.04 - 0.3 * r;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m, v = crag > 0 ? 0.94 + 0.12 * rnd() : 1;
      const a = last[i]!, b = last[j]!, c = next[j]!, d = next[i]!;
      if (rnd() < 0.5 && crag > 0) { tri(a, d, b, lastShade * v, s * v, lastShade * v); tri(b, d, c, lastShade * v, s * v, s * v); }
      else { tri(a, d, c, lastShade * v, s * v, s * v); tri(a, c, b, lastShade * v, s * v, lastShade * v); }
    }
    last = next; lastShade = s;
  }

  const position = new Float32Array(P), normal = new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 9) {
    const ux = P[i + 3]! - P[i]!, uy = P[i + 4]! - P[i + 1]!, uz = P[i + 5]! - P[i + 2]!, vx = P[i + 6]! - P[i]!, vy = P[i + 7]! - P[i + 1]!, vz = P[i + 8]! - P[i + 2]!;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (let k = 0; k < 9; k += 3) { normal[i + k] = nx; normal[i + k + 1] = ny; normal[i + k + 2] = nz; }
  }
  const off: [number, number] = o.scatter ? [rnd() * 40, rnd() * 40] : [0, 0];
  return { position, normal, uv: planarUv(position, normal, o.grain ?? Math.PI / 2, off), shade: new Float32Array(S), front, slope: bevel / front };
}

/**
 * Lays textures on in metres from the axis each triangle faces most. `grain` is
 * the in-plane direction that the texture's v axis follows.
 */
export function planarUv(pos: ArrayLike<number>, nor: ArrayLike<number>, grain: number, off: readonly [number, number] = [0, 0]): Float32Array {
  const uv = new Float32Array((pos.length / 3) * 2), c = Math.cos(grain), s = Math.sin(grain);
  for (let i = 0, t = 0; i < pos.length; i += 9, t += 6) {
    // Rotate into the grain frame: `g` runs along the grain, `h` across it.
    const nx = nor[i]! + nor[i + 3]! + nor[i + 6]!, ny = nor[i + 1]! + nor[i + 4]! + nor[i + 7]!, nz = Math.abs(nor[i + 2]! + nor[i + 5]! + nor[i + 8]!);
    const ng = Math.abs(nx * c + ny * s), nh = Math.abs(ny * c - nx * s);
    for (let k = 0; k < 3; k++) {
      const x = pos[i + k * 3]!, y = pos[i + k * 3 + 1]!, zed = pos[i + k * 3 + 2]!;
      const g = x * c + y * s, h = x * s - y * c;
      let u: number, v: number;
      if (nz >= ng && nz >= nh) { u = h; v = g; } else if (nh >= ng) { u = zed + 0.37; v = g; } else { u = h; v = zed + 0.71; }
      uv[t + k * 2] = u + off[0]; uv[t + k * 2 + 1] = v + off[1];
    }
  }
  return uv;
}
