import * as THREE from 'three';

export type V3 = readonly [number, number, number];
export type RGB = readonly [number, number, number];
/** First bone, second bone, weight of the second. */
export type Weights = readonly [number, number, number];

/** What the shared material does with a vertex. See material.ts. */
export const TINT = { none: 0, glaze: 1, hat: 2, vein: 3 } as const;

export interface Finish {
  color: RGB | ((u: number, v: number, p: V3) => RGB);
  rough?: number;
  metal?: number;
  tint?: number;
  /** Shard rank for glaze and veins, self glow for everything else. */
  aux?: number;
  /** 0 is smooth shaded, 1 is flat faced. */
  facet?: number;
  bone?: number | ((p: V3, u: number, v: number) => Weights);
  /** Per-face changes, chosen from the middle of the face. Gives hard colour edges without breaking the shading. */
  pick?: (u: number, v: number) => Pick<Finish, 'color' | 'tint'> | undefined;
  /** Stitch coordinates, one unit per stitch. */
  knit?: (u: number, v: number, p: V3) => readonly [number, number];
}
/** Which way faces point: away from the middle of the shape, or along a given direction. */
export type Facing = 'out' | 'in' | V3;

export const rgb = (hex: string): RGB => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
export const mixRgb = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const shade = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (lo: number, hi: number, v: number) => {
  const t = clamp((v - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export function rand(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth curve through a table of [x, value, value...] rows. */
export function curve(rows: number[][]): (x: number) => number[] {
  return (x) => {
    let i = 0;
    while (i < rows.length - 2 && x > rows[i + 1]![0]!) i++;
    const a = rows[Math.max(0, i - 1)]!, b = rows[i]!, c = rows[i + 1]!, d = rows[Math.min(rows.length - 1, i + 2)]!;
    const t = clamp((x - b[0]!) / (c[0]! - b[0]!)), span = c[0]! - b[0]!;
    return b.slice(1).map((_, k) => {
      const p0 = b[k + 1]!, p1 = c[k + 1]!;
      const m0 = ((p1 - a[k + 1]!) / (c[0]! - a[0]! || 1)) * span, m1 = ((d[k + 1]! - p0) / (d[0]! - b[0]! || 1)) * span;
      const t2 = t * t, t3 = t2 * t;
      return p0 * (2 * t3 - 3 * t2 + 1) + m0 * (t3 - 2 * t2 + t) + p1 * (3 * t2 - 2 * t3) + m1 * (t3 - t2);
    });
  };
}

/** Collects triangles for one mesh: position, normal, colour, surface, stitches and skinning. */
export class Sculpt {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly surf: number[] = [];
  private readonly knit: number[] = [];
  private readonly bones: number[] = [];
  private readonly weights: number[] = [];

  /** Any indexed mesh. `uv` is handed back to the finish callbacks. */
  add(pts: V3[], uv: (readonly [number, number])[], tris: number[], f: Finish, facing: Facing = 'out') {
    const key = new Map<number, number>();
    const weld = pts.map((p, i) => {
      const k = (Math.imul(Math.round(p[0] * 5e4), 73856093) + Math.imul(Math.round(p[1] * 5e4), 19349663) + Math.imul(Math.round(p[2] * 5e4), 83492791)) | 0;
      const j = key.get(k);
      if (j !== undefined) return j;
      key.set(k, i);
      return i;
    });
    const mid: [number, number, number] = [0, 0, 0];
    for (const p of pts) for (let k = 0; k < 3; k++) mid[k]! += p[k]! / pts.length;
    const faces: { a: number; b: number; c: number; n: V3 }[] = [];
    let sign = 0;
    for (let i = 0; i < tris.length; i += 3) {
      const a = tris[i]!, b = tris[i + 1]!, c = tris[i + 2]!;
      const n = cross(sub(pts[b]!, pts[a]!), sub(pts[c]!, pts[a]!));
      if (Math.hypot(...n) < 1e-10) continue;
      faces.push({ a, b, c, n });
      sign += typeof facing === 'string' ? dot(n, sub(pts[a]!, mid)) : dot(n, facing);
    }
    const flip = (sign < 0) !== (facing === 'in');
    const sm: [number, number, number][] = pts.map(() => [0, 0, 0]);
    for (const t of faces) {
      if (flip) { [t.b, t.c] = [t.c, t.b]; t.n = [-t.n[0], -t.n[1], -t.n[2]]; }
      for (const i of [t.a, t.b, t.c]) for (let k = 0; k < 3; k++) sm[weld[i]!]![k]! += t.n[k]!;
    }
    const facet = f.facet ?? 0.4;
    for (const t of faces) {
      const fn = norm(t.n), q = [uv[t.a]!, uv[t.b]!, uv[t.c]!];
      const own = f.pick?.((q[0]![0] + q[1]![0] + q[2]![0]) / 3, (q[0]![1] + q[1]![1] + q[2]![1]) / 3), color = own?.color ?? f.color, tint = own?.tint ?? f.tint ?? 0;
      for (const i of [t.a, t.b, t.c]) {
        const p = pts[i]!, [u, v] = uv[i]!, s = norm(sm[weld[i]!]!);
        const n = norm([lerp(s[0], fn[0], facet), lerp(s[1], fn[1], facet), lerp(s[2], fn[2], facet)]);
        const c = typeof color === 'function' ? color(u, v, p) : color;
        const w: Weights = typeof f.bone === 'function' ? f.bone(p, u, v) : [f.bone ?? 0, 0, 0];
        const k = f.knit?.(u, v, p) ?? [0, 0];
        this.pos.push(...p);
        this.nor.push(...n);
        this.col.push(...c);
        this.surf.push(f.rough ?? 0.85, f.metal ?? 0, tint, f.aux ?? 0);
        this.knit.push(k[0], k[1]);
        this.bones.push(w[0], w[1], 0, 0);
        this.weights.push(1 - w[2], w[2], 0, 0);
      }
    }
  }

  /** Surface sampled on a grid. `closed` joins u = 1 back to u = 0. */
  grid(nu: number, nv: number, at: (u: number, v: number) => V3, f: Finish, facing: Facing = 'out', closed = true) {
    const pts: V3[] = [], uv: [number, number][] = [], tris: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv;
      pts.push(closed && i === nu ? pts[j * (nu + 1)]! : at(u, v));
      uv.push([u, v]);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      // Alternate the diagonal so facets do not all lean the same way.
      if ((i + j) % 2) tris.push(a, b, d, a, d, c); else tris.push(a, b, c, b, d, c);
    }
    this.add(pts, uv, tris, f, facing);
  }

  /** Tube along points. `radius` gives the half size along `up` and across it; ends taper shut when it reaches 0. */
  tube(path: V3[], radius: (t: number) => readonly [number, number], sides: number, f: Finish, up: V3 | ((t: number) => V3) = [0, 1, 0], caps = true) {
    const n = path.length - 1;
    const frames = path.map((p, i) => {
      const t = norm(sub(path[Math.min(n, i + 1)]!, path[Math.max(0, i - 1)]!));
      const want = typeof up === 'function' ? up(i / n) : up;
      const a = norm(add(want, t, -dot(want, t)));
      return { p, a, b: cross(t, a) };
    });
    const extra = caps ? 1 : 0;
    this.grid(sides, n + extra * 2, (u, v) => {
      const j = Math.round(v * (n + extra * 2)) - extra, i = clamp(j, 0, n), q = frames[i]!;
      if (j !== i) return q.p;
      const [ra, rb] = radius(i / n), ang = u * Math.PI * 2;
      return add(add(q.p, q.a, Math.cos(ang) * ra), q.b, Math.sin(ang) * rb);
    }, f);
  }

  /** Deformed ball. `shape` receives a unit direction and returns the point. */
  ball(detail: number, shape: (d: V3) => V3, f: Finish) {
    const g = new THREE.IcosahedronGeometry(1, detail).getAttribute('position');
    const pts: V3[] = [], uv: [number, number][] = [], tris: number[] = [];
    for (let i = 0; i < g.count; i++) {
      const d: V3 = [g.getX(i), g.getY(i), g.getZ(i)];
      pts.push(shape(d));
      uv.push([d[0], d[1]]);
      tris.push(i);
    }
    this.add(pts, uv, tris, f);
  }

  blob(c: V3, r: V3, detail: number, f: Finish) {
    this.ball(detail, (d) => [c[0] + d[0] * r[0], c[1] + d[1] * r[1], c[2] + d[2] * r[2]], f);
  }

  get triangles() { return this.pos.length / 9; }

  build(skinned: boolean): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const set = (name: string, a: number[], n: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
    set('position', this.pos, 3);
    set('normal', this.nor, 3);
    set('color', this.col, 3);
    set('aSurf', this.surf, 4);
    set('aKnit', this.knit, 2);
    if (skinned) {
      g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(this.bones, 4));
      set('skinWeight', this.weights, 4);
    }
    return g;
  }
}
