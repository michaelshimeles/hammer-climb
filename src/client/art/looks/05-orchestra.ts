import * as THREE from 'three';
import type { Vec2 } from '../../../shared/types.ts';
import type { ArtKit, LookModule, MaterialName } from '../kit.ts';
import { lift } from './planes.ts';
import { bounds, cyl, dim, fuse, group, lathe, num, put, recolor, span, spanX, str, turn } from './04-rooftops.ts';

type P3 = [number, number, number];

/** Worn lacquer. Lighter than a real piano, or it sinks into the dark behind it. */
const LACQUER = '#9a8078';
const CHROME = '#d9dfe2';
const INK = '#3a3430';

/** Disc facing the viewer. */
const face = (k: ArtKit, r: number, t: number, m: MaterialName, tint?: string, seg = 28) => turn(cyl(k, r, r, t, m, tint, seg), Math.PI / 2);

/** Coiled brass tubing that follows a rounded rectangle. */
function coil(k: ArtKit, cx: number, cy: number, w: number, h: number, r: number, z: number, tilt: number, tint: string) {
  const pts: P3[] = [], c = Math.cos(tilt), s = Math.sin(tilt);
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * Math.PI * 2, q = 1 / Math.pow(Math.abs(Math.cos(a)) ** 3.2 + Math.abs(Math.sin(a)) ** 3.2, 1 / 3.2), x = Math.cos(a) * q * w / 2, y = Math.sin(a) * q * h / 2;
    pts.push([cx + x * c - y * s, cy + x * s + y * c, z]);
  }
  return k.tube(pts, r, 'brass', tint);
}

/** A few bars of printed music. */
function sheet(k: ArtKit, w: number, h: number, seed: number, tint = '#fff6e0') {
  const g = group(k.block(w, h, 0.012, 'paint', tint)), r = k.rand(seed + 9);
  for (let i = 0; i < 4; i++) {
    const y = h * (0.36 - i * 0.22);
    for (let j = 0; j < 4; j++) g.add(put(k.block(w * 0.84, 0.006, 0.004, 'paint', INK), 0, y - j * h * 0.028, 0.009));
    for (let j = 0; j < 6; j++) { const x = (j / 5 - 0.5) * w * 0.72, ny = y - r() * h * 0.09; g.add(put(k.block(0.022, 0.016, 0.004, 'paint', INK), x, ny, 0.011, 0.4), put(k.block(0.005, h * 0.09, 0.004, 'paint', INK), x + 0.01, ny + h * 0.045, 0.011)); }
  }
  return g;
}

/** One organ pipe with its mouth, standing on the origin. */
function pipe(k: ArtKit, r: number, h: number, tint: string) {
  const foot = Math.min(0.5, h * 0.18), g = group(lathe(k, [[0, 0], [r * 0.3, 0], [r, foot], [r, h - 0.05], [r * 1.05, h - 0.045], [r * 1.05, h], [r * 0.86, h], [r * 0.84, h - 0.2], [0, h - 0.2]], 'paint', tint, 16));
  g.add(put(k.block(r * 0.95, r * 0.5, 0.03, 'iron', '#3a3f45'), 0, foot + r * 0.55, r * 0.92), put(k.extrude([[-r * 0.5, 0], [r * 0.5, 0], [0, r * 1.1]], 'gold', { depth: 0.02, bevel: 0.004 }), 0, foot + r * 0.85, r * 0.96));
  return g;
}

export const looks: LookModule = {
  pieces: {
    'op-piano'(p, k) {
      const body = k.extrude(p.pts, 'darkwood', { depth: p.depth ?? 1.8, bevel: 0.05, tint: LACQUER, seed: 2 }), g = group(body), z = k.frontOf(body), b = bounds(p.pts);
      // It lies on its side, so the keys run up it.
      const lean = Math.atan2(0.545, 6.15), up = (y: number, x: number): [number, number] => [b.x0 + 0.02 + (y - b.y0) * Math.tan(lean) * 1.0 + x, y];
      const at = (u: number, v: number) => up(b.y0 + 0.5 + u * 5.1, v);
      const [kx, ky] = at(0.5, 0.4);
      g.add(put(k.block(0.5, 5.3, 0.05, 'darkwood', '#2c2628'), kx, ky, z, -lean), put(k.block(0.42, 5.12, 0.07, 'paint', '#fff8e8'), kx, ky, z + 0.02, -lean));
      const keys = 36;
      for (let i = 0; i <= keys; i++) {
        const [x, y] = at(i / keys, 0.4);
        g.add(put(k.block(0.42, 0.012, 0.01, 'iron', '#5a5a5a'), x, y, z + 0.056, -lean));
        // Two and three, two and three.
        if (i < keys && [0, 1, 3, 4, 5].includes(i % 7)) { const [bx, by] = at((i + 1) / keys, 0.31); g.add(put(k.block(0.25, 0.075, 0.05, 'darkwood', '#241f22'), bx, by, z + 0.075, -lean)); }
      }
      // A few keys have been pushed in for good, and one is missing.
      for (const i of [8, 21, 22]) { const [x, y] = at((i + 0.5) / keys, 0.47); g.add(put(k.block(0.24, 0.11, 0.03, 'paint', i === 8 ? '#5a4a3a' : '#d8ccb0'), x, y, z + 0.052, -lean)); }
      const [rx, ry] = at(0.5, 0.72), [cx, cy] = at(0.5, 0.13);
      g.add(put(k.block(0.05, 5.3, 0.1, 'cloth', '#c8584c'), rx, ry, z + 0.02, -lean), put(k.block(0.14, 5.35, 0.1, 'darkwood', LACQUER), cx, cy, z + 0.03, -lean));
      // Gold name on the fallboard, and hinges.
      const [nx, ny] = at(0.5, 0.86);
      g.add(put(k.block(0.05, 0.9, 0.012, 'gold'), nx, ny, z + 0.012, -lean));
      for (const u of [0.1, 0.9]) { const [x, y] = at(u, 0.93); g.add(put(k.block(0.1, 0.26, 0.04, 'brass'), x, y, z + 0.01, -lean)); }
      return g;
    },
    'op-leg'(p, k) {
      const body = lift(k.extrude(p.pts, 'darkwood', { depth: p.depth ?? 0.34, bevel: 0.05, tint: LACQUER }), 1.6), b = bounds(p.pts), g = group(body);
      for (const x of [b.x0 + 0.16, b.x0 + 0.26, b.x1 - 0.42]) { const y = spanX(p.pts, x)!; g.add(put(k.block(0.045, y[1] - y[0] - 0.02, 0.36, 'gold'), x, (y[0] + y[1]) / 2, 0)); }
      return g;
    },
    'op-castor'(p, k) {
      const b = bounds(p.pts), r = b.w / 2;
      return group(put(face(k, r, 0.1, 'brass', '#ffe2a0', 18), b.cx, b.cy, 0), put(face(k, r * 0.62, 0.13, 'brass', '#c79a4a', 14), b.cx, b.cy, 0), put(face(k, r * 0.2, 0.2, 'iron', undefined, 8), b.cx, b.cy, 0), put(k.block(0.12, 0.07, 0.24, 'brass'), b.cx + r, b.cy, 0));
    },
    'op-lid'(p, k) {
      const body = lift(k.extrude(p.pts, 'darkwood', { depth: p.depth ?? 1.7, bevel: 0.03, tint: LACQUER, seed: 5 }), 1.7), g = group(body);
      // Gilded edge and the prop that still holds it.
      g.add(k.tube([[4.45, 48.6, -1.0], [6.9, 48.75, -1.0]], 0.05, 'darkwood', '#6a5a58'));
      return g;
    },
    'op-tuba'(p, k) {
      const g = new THREE.Group(), tint = '#ffe9b0', cut = 20;
      // Solid outline first, then the round parts over it.
      const body = k.extrude(p.pts, 'brass', { depth: 0.5, bevel: 0.1, tint: '#e0b45e' });
      g.add(body);
      // The back half of the bell, so you can see into it. The front is cut away.
      const inner: [number, number][] = [[0, 51.12], [0.56, 51.2], [0.74, 51.5], [0.88, 51.9], [1.03, 52.4], [1.2, 52.8], [1.38, 53.06], [1.42, 53.05], [1.26, 52.7], [1.1, 52.2], [1.0, 51.7]];
      const shell = new THREE.LatheGeometry(inner.map(([r, y]) => new THREE.Vector2(r, y - 52)).reverse(), cut, Math.PI / 2, Math.PI);
      const bell = k.mesh(shell, 'brass', tint);
      bell.rotation.z = 0.115;
      g.add(put(bell, 6.12, 52.02, -0.1, 0.115));
      g.add(k.tube([[4.76, 52.92, 0.02], [4.98, 52.72, 0.0], [5.48, 51.82, 0]], 0.03, 'brass', tint), k.tube([[7.42, 53.24, 0.02], [7.24, 53.08, 0], [6.74, 51.84, 0]], 0.03, 'brass', tint));
      const rim: P3[] = [];
      for (let i = 0; i <= 16; i++) { const a = Math.PI + (i / 16) * Math.PI; rim.push([6.09 + Math.cos(a) * 1.34, 53.08 + Math.cos(a) * 0.155 - Math.sin(a) * 0.02, Math.sin(a) * 1.34]); }
      g.add(k.tube(rim, 0.055, 'brass', '#fff0c4'));
      // Tubing.
      g.add(coil(k, 5.9, 49.55, 2.0, 2.9, 0.17, 0.2, -0.12, tint), coil(k, 5.98, 49.5, 1.35, 2.2, 0.12, 0.42, -0.12, '#f7cf80'), coil(k, 6.0, 49.6, 0.72, 1.5, 0.085, 0.56, -0.12, tint));
      g.add(k.tube([[5.15, 50.6, 0.45], [5.05, 51.4, 0.5], [5.12, 52.0, 0.5]], 0.06, 'brass', tint), k.tube([[6.75, 48.9, 0.3], [7.0, 50.2, 0.36], [6.88, 51.4, 0.3], [6.95, 52.1, 0.2]], 0.1, 'brass', '#f7cf80'));
      for (let i = 0; i < 4; i++) {
        const x = 5.42 + i * 0.26, y = 49.1 + i * 0.04;
        g.add(put(cyl(k, 0.095, 0.095, 0.85, 'brass', '#fff0c4', 14), x, y, 0.62, -0.1), put(cyl(k, 0.105, 0.105, 0.05, 'brass', '#c79a4a', 14), x + 0.04, y + 0.44, 0.62, -0.1), put(cyl(k, 0.022, 0.022, 0.2, 'iron', CHROME, 8), x + 0.055, y + 0.55, 0.62, -0.1), put(cyl(k, 0.06, 0.06, 0.03, 'ceramic', '#ffffff', 12), x + 0.065, y + 0.66, 0.62, -0.1));
      }
      g.add(put(k.mesh(new THREE.SphereGeometry(0.05, 8, 6), 'brass'), 6.55, 47.95 + 0.9, 0.5));
      return g;
    },
    'op-cello'(p, k) {
      const x = num(p, 'x', 0), y = num(p, 'y', 0), a = num(p, 'a', 0) - Math.PI / 2, wood = '#e08a48';
      const body = k.extrude(p.pts, 'wood', { depth: p.depth ?? 0.7, bevel: 0.08, tint: wood, seed: 4 }), z = k.frontOf(body), f = new THREE.Group(), g = group(body, put(f, x, y, z, a));
      // Purfling: a dark line just inside the edge.
      const local = p.pts.map((q): Vec2 => { const dx = q[0] - x, dy = q[1] - y, c = Math.cos(-a), s = Math.sin(-a); return [(dx * c - dy * s) * 0.885, (dx * s + dy * c) * 0.93]; });
      const ring = local.map((q): P3 => [q[0], q[1], 0.0]);
      f.add(k.tube([...ring, ring[0]!], 0.012, 'darkwood', '#6a4a38'));
      for (const s of [-1, 1]) {
        // F-holes.
        f.add(k.tube([[s * 0.3, -0.42, 0.006], [s * 0.36, -0.36, 0.006], [s * 0.4, -0.1, 0.006], [s * 0.3, 0.14, 0.006], [s * 0.33, 0.36, 0.006], [s * 0.4, 0.32, 0.006]], 0.026, 'iron', '#2a2422'));
        f.add(put(face(k, 0.045, 0.02, 'iron', '#2a2422', 10), s * 0.3, -0.42, 0.004), put(face(k, 0.036, 0.02, 'iron', '#2a2422', 10), s * 0.4, 0.31, 0.004));
      }
      f.add(put(k.extrude([[-0.13, 0], [0.13, 0], [0.09, 0.78], [-0.09, 0.78]], 'darkwood', { depth: 0.1, bevel: 0.02, tint: LACQUER }), 0, -1.45, 0.05));
      f.add(put(k.extrude([[-0.34, 0], [-0.2, 0.03], [-0.12, 0.12], [0.12, 0.12], [0.2, 0.03], [0.34, 0], [0.26, 0.24], [-0.26, 0.24]], 'wood', { depth: 0.07, bevel: 0.01, tint: '#ffe0b0' }), 0, -0.26, 0.08));
      f.add(put(k.extrude([[-0.12, 0], [0.12, 0], [0.1, 1.5], [-0.1, 1.5]], 'darkwood', { depth: 0.12, bevel: 0.02, tint: LACQUER }), 0, 0.62, 0.06));
      for (let i = 0; i < 4; i++) f.add(k.tube([[(i - 1.5) * 0.045, -0.7, 0.13], [(i - 1.5) * 0.09, -0.02, 0.2], [(i - 1.5) * 0.05, 1.6, 0.17]], 0.007, 'iron', CHROME));
      // Endpin rests on the piano lid, behind the play line.
      f.add(k.tube([[0, -1.66, -0.35], [-0.35, -2.5, -0.5]], 0.03, 'iron', CHROME));
      return g;
    },
    'op-neck'(p, k) {
      const g = group(k.extrude(p.pts, 'wood', { depth: p.depth ?? 0.3, bevel: 0.05, tint: '#e08a48', seed: 6 })), z = 0.17;
      const [a, b, c, d] = [p.pts[0]!, p.pts[1]!, p.pts[2]!, p.pts[3]!], mid = (u: Vec2, v: Vec2): Vec2 => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2];
      const ends = Math.hypot(a[0] - b[0], a[1] - b[1]) < 1 ? [mid(a, b), mid(c, d)] : [mid(b, c), mid(d, a)], [lo, hi] = ends[0]![1] < ends[1]![1] ? ends : [ends[1]!, ends[0]!];
      const L = Math.hypot(hi![0] - lo![0], hi![1] - lo![1]), t = Math.atan2(hi![1] - lo![1], hi![0] - lo![0]) - Math.PI / 2;
      const f = put(new THREE.Group(), lo![0], lo![1], z, t);
      f.add(put(k.extrude([[-0.11, 0], [0.11, 0], [0.08, L - 0.35], [-0.08, L - 0.35]], 'darkwood', { depth: 0.07, bevel: 0.015, tint: LACQUER }), 0, 0, 0));
      for (let i = 0; i < 4; i++) f.add(k.tube([[(i - 1.5) * 0.045, 0, 0.055], [(i - 1.5) * 0.032, L - 0.2, 0.05]], 0.007, 'iron', CHROME));
      g.add(f);
      return g;
    },
    'op-scroll'(p, k) {
      const b = bounds(p.pts), r = b.w / 2, g = group(put(face(k, r * 0.93, 0.3, 'wood', '#d07c40', 20), b.cx, b.cy));
      const pts: P3[] = [];
      for (let i = 0; i <= 40; i++) { const t = i / 40, a = -1.9 + t * Math.PI * 4.6, q = r * (0.93 - 0.78 * t); pts.push([b.cx + Math.cos(a) * q, b.cy + Math.sin(a) * q, 0.06 + t * 0.16]); }
      g.add(k.tube(pts, 0.06, 'wood', '#f0a868'), put(face(k, 0.07, 0.44, 'wood', '#ffd0a0', 12), b.cx, b.cy));
      return g;
    },
    'op-peg'(p, k) {
      return lift(k.extrude(p.pts, 'darkwood', { depth: p.depth ?? 0.12, bevel: 0.03, tint: LACQUER }), 1.8);
    },
    'op-bow'(p, k) {
      const b = bounds(p.pts), L = b.x0, R = b.x1, g = group(k.extrude(p.pts, 'wood', { depth: p.depth ?? 0.16, bevel: 0.035, tint: '#c87848', seed: 8 }));
      g.add(put(k.block(0.3, 0.15, 0.2, 'darkwood', LACQUER), R - 0.42, 55.33, 0), put(k.block(0.09, 0.16, 0.19, 'gold'), R - 0.2, 55.32, 0), put(k.block(0.07, 0.15, 0.18, 'ceramic', '#ffffff'), L + 0.05, 55.51, 0));
      g.add(k.tube([[L + 0.08, 55.42, 0.09], [R - 0.5, 55.24, 0.09]], 0.012, 'cloth', '#fff6de'));
      return g;
    },
    'op-bassdrum'(p, k) {
      const b = bounds(p.pts), r = b.w / 2, d = p.depth ?? 0.95, g = put(new THREE.Group(), b.cx, b.cy);
      // Seen from the front, so its hoop is the outline.
      const drum = lathe(k, [[0, -d * 0.7], [r * 0.97, -d * 0.7], [r, -d * 0.68], [r, -d * 0.55], [r * 0.95, -d * 0.55], [r * 0.95, 0.0], [r, 0], [r, 0.08], [r * 0.93, 0.13]], 'paint', '#d9604f', 30);
      g.add(turn(drum, Math.PI / 2));
      g.add(put(face(k, r * 0.9, 0.05, 'paint', '#fff4dc', 30), 0, 0, 0.09), put(k.mesh(new THREE.TorusGeometry(r * 0.94, 0.045, 7, 34), 'wood', '#f0c890'), 0, 0, 0.1));
      // Painted head: a star that has been kicked through at one side.
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.2; g.add(put(k.extrude([[0, -0.09], [0.5, 0], [0, 0.09]], 'paint', { depth: 0.012, bevel: 0.003, tint: i % 2 ? '#5f9fa8' : '#e6b04a' }), Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0.122, a)); }
      g.add(put(k.extrude([[-0.2, -0.05], [-0.06, -0.14], [0.05, -0.1], [0.19, -0.13], [0.12, 0.02], [0.2, 0.14], [0.02, 0.09], [-0.12, 0.17], [-0.1, 0.03]], 'iron', { depth: 0.01, bevel: 0.002, tint: '#4a3a34' }), 0.42, -0.36, 0.122));
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2 + 0.13; g.add(put(k.block(0.13, 0.055, 0.07, 'brass', '#ffe2a0'), Math.cos(a) * r * 0.93, Math.sin(a) * r * 0.93, 0.14, a)); }
      // Ropes hold it up out of the way at the back.
      g.add(k.tube([[-0.5, 0.75, -0.6], [-0.9, 3.4, -1.3]], 0.03, 'cloth', '#d9c08c'), k.tube([[0.5, 0.75, -0.6], [0.7, 3.4, -1.3]], 0.03, 'cloth', '#d9c08c'));
      return g;
    },
    'op-triangle'(p, k) {
      const body = lift(k.extrude(p.pts, 'paint', { depth: p.depth ?? 0.11, bevel: 0.035, tint: '#f0f6fa' }), 1.35);
      return group(body, k.tube([[3.15, 59.05, 0], [3.1, 59.2, -0.05], [3.15, 59.4, -0.1]], 0.012, 'cloth', '#e0c890'));
    },
    'op-tom'(p, k) {
      const b = bounds(p.pts), rot = 0.1, w = 1.36, h = 0.84, r = w / 2, g = put(new THREE.Group(), b.cx, b.cy, -0.02, rot);
      const shell = recolor(cyl(k, r * 0.975, r * 0.975, h * 0.8, 'paint', undefined, 24), (x, _y, z) => (Math.floor((Math.atan2(z, x) / Math.PI + 1) * 12) % 2 ? '#4f97a3' : '#5aa9b4'));
      g.add(shell);
      for (const s of [-1, 1]) g.add(put(cyl(k, r, r, 0.09, 'wood', '#f0c890', 26), 0, s * (h / 2 - 0.05)));
      g.add(put(cyl(k, r * 0.93, r * 0.93, 0.03, 'plaster', '#fff4dc', 26), 0, h / 2 - 0.016));
      // Zigzag rope.
      const z: P3[] = [];
      for (let i = 0; i <= 14; i++) { const a = Math.PI * (0.02 + (i / 14) * 0.96); z.push([Math.cos(a) * r, i % 2 ? -h * 0.36 : h * 0.36, Math.sin(a) * r]); }
      for (let i = 0; i < 14; i++) g.add(k.tube([z[i]!, z[i + 1]!], 0.016, 'cloth', '#fff0c8'));
      g.add(lift(k.tube([[0.2, -h / 2, -0.5], [0.4, -1.4, -1.0], [0.5, -2.6, -1.8]], 0.035, 'paint', '#8fa3ad'), 1.1));
      return g;
    },
    'op-desk'(p, k) {
      const body = lift(k.extrude(p.pts, 'paint', { depth: p.depth ?? 0.9, bevel: 0.015, tint: '#9fb8c4' }), 1.35), g = group(body);
      // The desk's back stands up behind, with the page still on it.
      const back = put(new THREE.Group(), -0.42, 57.52, -1.0, -0.383);
      back.add(turn(k.extrude([[-0.68, 0], [0.68, 0], [0.62, 0.72], [0.3, 0.82], [-0.3, 0.82], [-0.62, 0.72]], 'paint', { depth: 0.03, bevel: 0.01, tint: '#6f8793' }), -0.12));
      back.add(turn(put(sheet(k, 0.5, 0.66, 3), -0.27, 0.36, 0.05), -0.12), turn(put(sheet(k, 0.5, 0.66, 5, '#f6e6c4'), 0.26, 0.35, 0.05), -0.12));
      g.add(back);
      return g;
    },
    'op-pole'(p, k) {
      const b = bounds(p.pts), g = group(k.tube([[b.cx, b.y0, 0], [b.cx, b.y1 - 0.02, 0]], b.w / 2, 'paint', '#7f97a3'));
      g.add(put(cyl(k, 0.075, 0.075, 0.16, 'brass', undefined, 10), b.cx, b.cy + 0.4), put(cyl(k, 0.075, 0.075, 0.12, 'brass', undefined, 10), b.cx, b.y0 + 0.3));
      // Tripod feet fold back onto the heap.
      for (const [x, z] of [[0.55, -1.3], [-0.6, -1.2], [0.1, -1.7]] as const) g.add(lift(k.tube([[b.cx, b.y0 + 0.28, -0.03], [b.cx + x * 0.5, b.y0 - 0.1, z * 0.6], [b.cx + x, b.y0 - 0.75, z]], 0.024, 'paint', '#7f97a3'), 1.1));
      return g;
    },
    'op-loft'(p, k) {
      const body = k.extrude(p.pts, 'wood', { depth: p.depth ?? 1.8, bevel: 0.05, tint: '#d9a070', seed: 9 }), g = group(body), z = k.frontOf(body), b = bounds(p.pts);
      g.add(put(k.block(b.w - 2.3, 0.1, 0.09, 'gold'), b.cx + 1.0, 59.86, z), put(k.block(b.w - 2.6, 0.06, 0.07, 'gold'), b.cx + 0.95, 59.36, z));
      // Carved panels and stop knobs.
      for (let i = 0; i < 4; i++) g.add(put(k.block(0.62, 0.32, 0.05, 'darkwood', '#b08a70'), 3.2 + i * 0.75, 59.6, z), put(k.mesh(new THREE.TorusGeometry(0.1, 0.018, 5, 14), 'gold'), 3.2 + i * 0.75, 59.6, z + 0.03));
      for (let i = 0; i < 5; i++) g.add(put(face(k, 0.035, 0.09, 'ceramic', '#fff8ea', 10), 5.72, 59.5 + i * 0.085, z + 0.03));
      for (const x of [1.4, 3.3, 5.3]) g.add(put(k.extrude([[-0.12, 0], [0.12, 0], [0.12, -0.2], [0, -0.5], [-0.12, -0.3]], 'gold', { depth: 0.16, bevel: 0.03 }), x, 59.02, -0.85));
      return g;
    },
    'op-pipe'(p, k) {
      const b = bounds(p.pts), r = b.w / 2;
      return put(pipe(k, r, b.h, ['#dfe9ee', '#cfdce4', '#eef4f6', '#d6e2e8', '#e6e6dc'][(p.seed ?? 0) % 5]!), b.cx, b.y0);
    },
    'op-metronome'(p, k) {
      const body = k.extrude(p.pts, 'wood', { depth: p.depth ?? 0.7, bevel: 0.05, tint: '#b8683c', seed: 3 }), b = bounds(p.pts), z = k.frontOf(body), g = group(body);
      g.add(put(k.extrude([[-0.23, 0], [0.23, 0], [0.09, 0.72], [-0.09, 0.72]], 'plaster', { depth: 0.03, bevel: 0.01, tint: '#fff0d0' }), b.cx, b.y0 + 0.24, z));
      for (let i = 0; i < 7; i++) g.add(put(k.block(0.22 - i * 0.02, 0.01, 0.01, 'iron'), b.cx, b.y0 + 0.34 + i * 0.08, z + 0.02));
      g.add(put(k.block(b.w - 0.16, 0.08, 0.06, 'gold'), b.cx, b.y0 + 0.12, z));
      // Still beating.
      const arm = group(k.tube([[0, 0, 0], [0, 0.62, 0]], 0.012, 'iron', CHROME), put(k.block(0.1, 0.07, 0.04, 'brass'), 0, 0.44));
      g.add(k.animate(put(arm, b.cx, b.y0 + 0.26, z + 0.05), (t) => { arm.rotation.z = 0.3 * Math.sin(t * 2.6); }));
      return g;
    },
  },

  decor: {
    /** A swag of stage curtain. Hangs from the origin. */
    'op-curtain'(d, k) {
      const w = num(d, 'w', 3), h = num(d, 'h', 8), n = Math.round(w / 0.3), r = k.rand((d.seed ?? 1) + 5), g = new THREE.Group(), pull = num(d, 'pull', 0.4), c = str(d, 'tint', '#8c3a3c');
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5) * (w / n), q = x - pull * w * 0.5 * (i / n), pts: P3[] = [];
        for (let j = 0; j <= 6; j++) { const t = j / 6, tie = Math.sin(Math.min(1, t * 1.35) * Math.PI) ** 1.4; pts.push([x + (q * 0.45 - x) * tie * pull + (r() - 0.5) * 0.05, -h * t, Math.sin(i * 1.7) * 0.12]); }
        g.add(k.tube(pts, 0.2, 'cloth', dim(c, 0.75 + (i % 2) * 0.22 + r() * 0.12)));
      }
      g.add(put(k.block(w + 0.4, 0.28, 0.5, 'gold', '#c9a45c'), w / 2, 0.05));
      for (let i = 0; i < n * 2; i++) g.add(put(k.block(0.05, 0.24, 0.04, 'gold', '#c9a45c'), (i + 0.5) * (w / n / 2), -0.2, 0.24));
      return g;
    },
    /** Instrument cases, the way a van would tip them out. */
    'op-case'(d, k) {
      const kind = num(d, 'kind', 0), c = str(d, 'tint', '#6a5a54');
      const shape: Vec2[] = kind === 0
        ? [[-0.9, 0], [0.9, 0], [1.05, 0.6], [0.95, 1.2], [0.62, 1.6], [0.72, 2.2], [0.55, 2.7], [0.2, 2.95], [0.16, 4.2], [-0.16, 4.2], [-0.2, 2.95], [-0.55, 2.7], [-0.72, 2.2], [-0.62, 1.6], [-0.95, 1.2], [-1.05, 0.6]]
        : [[-1.1, 0], [1.1, 0], [1.1, 0.9], [-1.1, 0.9]];
      const body = k.extrude(shape, 'cloth', { depth: 0.7, bevel: 0.1, tint: c, seed: d.seed }), g = group(body), z = k.frontOf(body);
      for (const y of kind === 0 ? [0.7, 1.9, 3.2] : [0.28, 0.62]) { const s = span(shape, y)!; g.add(put(k.block((s[1] - s[0]) * 0.86, 0.05, 0.03, 'brass', '#c9a86a'), 0, y, z)); }
      return g;
    },
    /** A rank of tall pipes for the back wall. */
    'op-rank'(d, k) {
      const n = num(d, 'n', 9), h = num(d, 'h', 6), g = new THREE.Group(), r = k.rand((d.seed ?? 1) + 3);
      let x = 0;
      for (let i = 0; i < n; i++) { const t = Math.abs(i / (n - 1) - 0.5) * 2, R = 0.15 + 0.13 * t, H = h * (0.55 + 0.45 * t * t) * (0.96 + r() * 0.06); g.add(put(pipe(k, R, H, dim('#8f9aa6', 0.72 + r() * 0.16)), x + R, 0, 0, (r() - 0.5) * 0.03)); x += R * 2 + 0.03; }
      g.add(put(k.block(x + 0.5, 0.5, 0.9, 'wood', '#a87a5a'), x / 2, -0.1, -0.05), put(k.block(x + 0.6, 0.12, 1, 'gold', '#c9a45c'), x / 2, 0.16, -0.05));
      return g;
    },
    'op-horn'(d, k) {
      const g = new THREE.Group(), c = str(d, 'tint', '#8f7a58');
      for (const [r, z] of [[0.62, 0], [0.5, 0.08], [0.4, 0.15]] as const) g.add(put(k.mesh(new THREE.TorusGeometry(r, 0.05, 8, 26), 'brass', c), 0, 0, z));
      const bell = lathe(k, [[0.06, 0], [0.09, 0.4], [0.16, 0.68], [0.36, 0.92], [0.52, 1.0], [0.5, 1.02], [0.3, 0.94], [0.1, 0.62], [0, 0.4]], 'brass', c, 20);
      g.add(put(bell, 0.5, -0.4, 0.1, -2.3));
      return g;
    },
    'op-cymbal'(d, k) {
      const g = group(k.tube([[0, 0, 0], [0, 2.4, 0]], 0.03, 'iron', CHROME), put(lathe(k, [[0, 0.09], [0.1, 0.07], [0.16, 0.0], [0.75, -0.08], [0.76, -0.09], [0.15, -0.03], [0, 0.03]], 'brass', '#a08a5c', 26), 0, 2.4, 0, num(d, 'tilt', 0.35)));
      for (const a of [0, 2.1, 4.2]) g.add(k.tube([[0, 0.7, 0], [Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5]], 0.02, 'iron', CHROME));
      return g;
    },
    /** Harp, half strung. Origin is its foot. */
    'op-harp'(d, k) {
      const c = str(d, 'tint', '#8f7a50'), g = new THREE.Group();
      g.add(k.tube([[0, 0.1, 0], [0.05, 3.2, 0], [0.15, 3.6, 0]], 0.09, 'gold', c), k.tube([[0.1, 3.5, 0], [0.6, 3.75, 0], [1.1, 3.3, 0], [1.6, 2.9, 0], [2.0, 3.0, 0]], 0.1, 'gold', c), k.tube([[1.95, 3.0, 0], [1.3, 1.6, 0], [0.2, 0.12, 0]], 0.16, 'wood', '#8a6448'));
      g.add(put(k.block(0.9, 0.2, 0.6, 'gold', c), 0.2, 0.08));
      for (let i = 0; i < 15; i++) if (![4, 9, 10].includes(i)) { const t = (i + 1) / 16, x = 0.14 + t * 1.75; g.add(k.tube([[x, 0.16 + t * 2.7, 0], [x, 3.62 - Math.max(0, t - 0.25) * 0.9 + (t < 0.25 ? 0.08 : 0), 0]], 0.007, 'cloth', '#fff2d4')); }
      return g;
    },
    /** Loose pages, caught mid-flutter. */
    'op-pages'(d, k) {
      const g = new THREE.Group(), r = k.rand((d.seed ?? 1) + 77), n = num(d, 'n', 6), s = num(d, 'spread', 2);
      for (let i = 0; i < n; i++) {
        const page = fuse(sheet(k, 0.3, 0.42, i + (d.seed ?? 1) * 7)), x = (r() - 0.5) * s, y = (r() - 0.5) * s, sp = 0.4 + r() * 0.5, ph = r() * 6;
        page.position.set(x, y, (r() - 0.5) * 0.6);
        g.add(k.animate(page, (t) => { page.rotation.set(0.5 * Math.sin(t * sp + ph), 0.7 * Math.sin(t * sp * 0.8 + ph * 2), ph + 0.25 * Math.sin(t * sp * 1.3)); page.position.y = y + 0.12 * Math.sin(t * sp + ph); }));
      }
      return g;
    },
    'op-baton'(_d, k) { return group(k.tube([[0, 0, 0], [0.75, 0.5, 0]], 0.012, 'paint', '#ffffff'), put(k.boulder(0.06, 0.04, 0.04, 'wood', { seed: 2 }), 0, 0, 0, 0.6)); },
    /** Footlight with a warm bulb. */
    'op-footlight'(_d, k) {
      return group(put(lathe(k, [[0, 0], [0.16, 0], [0.2, 0.1], [0.24, 0.26], [0.21, 0.26], [0.14, 0.08], [0, 0.06]], 'brass', '#c9a45c', 14), 0, 0), put(k.mesh(new THREE.SphereGeometry(0.09, 10, 8), 'paint', '#ffe6a8'), 0, 0.2), put(k.light('#ffc46a', { power: 0.9, reach: 3.4, halo: 1.2 }), 0, 0.26, 0.05));
    },
  },
};
