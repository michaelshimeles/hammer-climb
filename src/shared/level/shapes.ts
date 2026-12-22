import type { Decor, Piece, SurfaceId, Vec2, Waypoint } from '../types.ts';

type Opts = Partial<Omit<Piece, 'id' | 'pts'>>;

const round = (v: number) => Math.round(v * 1000) / 1000;

function noise(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Reverses clockwise outlines so every piece is wound counter-clockwise. */
export function ccw(pts: Vec2[]): Vec2[] {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!, q = pts[(i + 1) % pts.length]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a < 0 ? [...pts].reverse() : pts;
}

/** A solid with an explicit outline: `poly('id', [x, y, x, y, ...])`. */
export function poly(id: string, flat: number[], o: Opts = {}): Piece {
  const pts: Vec2[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) pts.push([round(flat[i]!), round(flat[i + 1]!)]);
  return { id, look: 'rock', surface: 'stone', ...o, pts: ccw(pts) };
}

/** An irregular boulder that fits inside a `w` by `h` box centred on (cx, cy). */
export function rock(id: string, cx: number, cy: number, w: number, h: number, seed: number, o: Opts & { sides?: number; rough?: number; rot?: number } = {}): Piece {
  const { sides = 9, rough = 0.16, rot = 0, ...rest } = o;
  const r = noise(seed + 1);
  const flat: number[] = [];
  const c = Math.cos(rot), s = Math.sin(rot);
  for (let i = 0; i < sides; i++) {
    const a = ((i + (r() - 0.5) * 0.55) / sides) * Math.PI * 2;
    // Squared-off ellipse, so tops are flat enough to land on.
    const k = 1 / Math.pow(Math.abs(Math.cos(a)) ** 3 + Math.abs(Math.sin(a)) ** 3, 1 / 3);
    const m = k * (1 - r() * rough);
    const x = (Math.cos(a) * m * w) / 2, y = (Math.sin(a) * m * h) / 2;
    flat.push(cx + x * c - y * s, cy + x * s + y * c);
  }
  return poly(id, flat, { seed, ...rest });
}

/** An axis-aligned or rotated box centred on (cx, cy). */
export function box(id: string, cx: number, cy: number, w: number, h: number, o: Opts & { rot?: number } = {}): Piece {
  const { rot = 0, ...rest } = o;
  const c = Math.cos(rot), s = Math.sin(rot), f: number[] = [];
  for (const [x, y] of [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]] as const) f.push(cx + x * c - y * s, cy + x * s + y * c);
  return poly(id, f, rest);
}

/** A bar from one point to another: planks, pipes, branches, ropes. `t2` tapers the far end. */
export function bar(id: string, x1: number, y1: number, x2: number, y2: number, t: number, o: Opts & { t2?: number } = {}): Piece {
  const { t2 = t, ...rest } = o;
  const len = Math.hypot(x2 - x1, y2 - y1), nx = -(y2 - y1) / len, ny = (x2 - x1) / len;
  return poly(id, [x1 - (nx * t) / 2, y1 - (ny * t) / 2, x2 - (nx * t2) / 2, y2 - (ny * t2) / 2, x2 + (nx * t2) / 2, y2 + (ny * t2) / 2, x1 + (nx * t) / 2, y1 + (ny * t) / 2], { look: 'plank', surface: 'wood' as SurfaceId, ...rest });
}

/** Regular polygon approximating a disc. */
export function disc(id: string, cx: number, cy: number, r: number, o: Opts & { sides?: number } = {}): Piece {
  const { sides = 14, ...rest } = o;
  const f: number[] = [];
  for (let i = 0; i < sides; i++) f.push(cx + Math.cos((i / sides) * Math.PI * 2) * r, cy + Math.sin((i / sides) * Math.PI * 2) * r);
  return poly(id, f, rest);
}

export const decor = (look: string, x: number, y: number, o: Partial<Decor> = {}): Decor => ({ look, x, y, ...o });

/** `at(x, y)` is a point to pass near; `rest(x, y)` is somewhere the pot can sit. */
export const at = (x: number, y: number, r?: number): Waypoint => (r === undefined ? { x, y } : { x, y, r });
export const rest = (x: number, y: number, r = 0.6): Waypoint => ({ x, y, r, rest: true });
