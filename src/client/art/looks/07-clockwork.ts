import * as THREE from 'three';
import type { Piece, Vec2 } from '../../../shared/types.ts';
import type { ArtKit, LookModule, MaterialName } from '../kit.ts';
import { lift, slab } from './planes.ts';

const TAU = Math.PI * 2;
const num = (o: Record<string, unknown> | undefined, k: string, d: number) => (typeof o?.[k] === 'number' ? (o[k] as number) : d);
const group = (...o: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...o); return g; };
const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z = 0, rz = 0): T => { o.position.set(x, y, z); o.rotation.z = rz; return o; };
const polar = (r: number, a: number): Vec2 => [Math.cos(a) * r, Math.sin(a) * r];
const shape = (pts: Vec2[]) => new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
const bounds = (p: Piece) => {
  const xs = p.pts.map((q) => q[0]), ys = p.pts.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return { x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
};

/** Flat ring facing the camera, `thick` deep from z upward. */
function ring(k: ArtKit, r0: number, r1: number, thick: number, material: MaterialName, tint?: string, from = 0, to = TAU, steps = 40): THREE.Mesh {
  const n = Math.max(3, Math.round((steps * (to - from)) / TAU)), out: Vec2[] = [], whole = to - from > TAU - 0.01;
  for (let i = 0; i <= n - (whole ? 1 : 0); i++) out.push(polar(r1, from + ((to - from) * i) / n));
  const inner: Vec2[] = [];
  for (let i = 0; i <= n - (whole ? 1 : 0); i++) inner.push(polar(r0, from + ((to - from) * i) / n));
  const s = whole ? shape(out) : shape([...out, ...inner.reverse()]);
  if (whole) s.holes.push(new THREE.Path(inner.map((p) => new THREE.Vector2(p[0], p[1]))));
  return k.mesh(new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false }), material, tint);
}

/** A round thing whose axis points at the camera. */
function knob(k: ArtKit, r0: number, r1: number, thick: number, material: MaterialName, tint?: string, sides = 20): THREE.Mesh {
  const m = k.mesh(new THREE.CylinderGeometry(r0, r1, thick, sides), material, tint);
  m.rotation.x = Math.PI / 2;
  return m;
}

function screw(k: ArtKit, r: number, turn: number): THREE.Object3D {
  const slot = put(k.block(r * 1.7, r * 0.3, 0.012, 'iron', '#30343c'), 0, 0, 0.022, turn);
  return group(knob(k, r * 0.85, r, 0.04, 'iron', '#9fb0d8', 10), slot);
}

function toothPts(teeth: number, r: number): Vec2[] {
  const f: Vec2[] = [], root = r * (1 - 1.75 / teeth);
  for (let i = 0; i < teeth; i++) { const a = (i / teeth) * TAU, w = TAU / teeth; f.push(polar(root, a - w * 0.27), polar(r, a - w * 0.17), polar(r, a + w * 0.17), polar(root, a + w * 0.27)); }
  return f;
}

/** Pierced wheel. `pts` is the toothed outline about its own centre and stays exact at z = 0. */
function wheel(k: ArtKit, pts: Vec2[], o: { front: number; back: number; tint: string; spokes: number; turn?: number }): THREE.Group {
  const rs = pts.map((p) => Math.hypot(p[0], p[1])), out = Math.max(...rs), root = Math.min(...rs), hub = out * 0.27, rim = root - Math.min(0.24, out * 0.15);
  const s = shape(pts), n = o.spokes, turn = o.turn ?? 0;
  for (let i = 0; i < n; i++) {
    const a0 = turn + (i / n) * TAU, a1 = turn + ((i + 1) / n) * TAU, half = out * 0.062, hole: Vec2[] = [];
    for (let j = 0; j <= 7; j++) { const g = half / rim; hole.push(polar(rim, a0 + g + ((a1 - a0 - 2 * g) * j) / 7)); }
    for (let j = 4; j >= 0; j--) { const g = (half * 1.5) / hub; hole.push(polar(hub, a0 + g + ((a1 - a0 - 2 * g) * j) / 4)); }
    s.holes.push(new THREE.Path(hole.map((p) => new THREE.Vector2(p[0], p[1]))));
  }
  const pull = o.front * 0.18, body = new THREE.ExtrudeGeometry(s, { depth: o.back, bevelEnabled: true, bevelThickness: o.front, bevelSize: pull, bevelOffset: -pull, bevelSegments: 1 });
  body.translate(0, 0, -o.back);
  const z = o.front, g = group(k.mesh(body, 'brass', o.tint));
  g.add(put(ring(k, rim + 0.045, root - 0.05, 0.03, 'brass', '#ffe9bd'), 0, 0, z - 0.005));
  g.add(put(ring(k, hub * 0.9, hub * 1.08, 0.03, 'brass', '#ffe9bd', 0, TAU, 24), 0, 0, z - 0.005));
  g.add(put(knob(k, hub * 0.62, hub * 0.7, 0.1, 'brass', o.tint), 0, 0, z + 0.02), put(knob(k, hub * 0.24, hub * 0.28, 0.2, 'iron', '#8ea6e8', 12), 0, 0, z + 0.04));
  for (let i = 0; i < n; i++) { const [x, y] = polar(hub * 0.8, turn + ((i + 0.5) / n) * TAU); g.add(put(screw(k, out * 0.026, i * 1.7), x, y, z + 0.02)); }
  return g;
}

function chain(k: ArtKit, len: number, tint?: string): THREE.Group {
  const g = new THREE.Group();
  for (let y = 0, i = 0; y < len; y += 0.13, i++) {
    const l = k.mesh(new THREE.TorusGeometry(0.055, 0.016, 5, 9), 'iron', tint);
    l.scale.y = 1.45; l.rotation.y = i % 2 ? Math.PI / 2 : 0.15; l.position.y = -y - 0.07;
    g.add(l);
  }
  return g;
}

/** Opal glass, lit from behind. A few shades so the panes do not match. */
const OPAL = ['#ffd9a0', '#ffc987', '#ffe4b8', '#f7b877'].map((c, i) => new THREE.MeshStandardMaterial({ color: '#c9a27a', emissive: c, emissiveIntensity: [0.62, 0.5, 0.7, 0.4][i]!, roughness: 0.55, side: THREE.DoubleSide }));

const ROMAN = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
function numeral(k: ArtKit, text: string, h: number): THREE.Group {
  const g = new THREE.Group(), wide: Record<string, number> = { I: 0.2, V: 0.42, X: 0.42 }, total = [...text].reduce((n, c) => n + wide[c]! * h, 0);
  let x = -total / 2;
  const stroke = (cx: number, lean: number, w: number) => g.add(put(k.block(w * h, h, 0.03, 'iron', '#39405c'), cx, 0, 0, lean));
  for (const c of text) {
    const w = wide[c]! * h, m = x + w / 2;
    if (c === 'I') stroke(m, 0, 0.1);
    else if (c === 'V') { stroke(m - 0.095 * h, 0.19, 0.11); stroke(m + 0.095 * h, -0.19, 0.055); }
    else { stroke(m, 0.33, 0.11); stroke(m, -0.33, 0.055); }
    x += w;
  }
  for (const y of [-h / 2, h / 2]) g.add(put(k.block(total + 0.02, 0.035, 0.032, 'iron', '#39405c'), 0, y));
  return g;
}

function star(points: number, r0: number, r1: number): Vec2[] {
  const p: Vec2[] = [];
  for (let i = 0; i < points * 2; i++) p.push(polar(i % 2 ? r0 : r1, (i / points) * Math.PI + Math.PI / 2));
  return p;
}
const flat = (k: ArtKit, pts: Vec2[], thick: number, m: MaterialName, tint?: string) => k.mesh(new THREE.ExtrudeGeometry(shape(pts), { depth: thick, bevelEnabled: false }), m, tint);

/** Meshes that only this stretch uses. Keys match `look` in its section file. */
export const looks: LookModule = {
  pieces: {
    gear(p, k) {
      const x = num(p.opts, 'x', 0), y = num(p.opts, 'y', 0), big = num(p.opts, 'teeth', 9) > 10;
      const w = wheel(k, p.pts.map((q): Vec2 => [q[0] - x, q[1] - y]), { front: 0.24, back: 0.4, tint: big ? '#fff3cf' : '#ffd2a6', spokes: big ? 6 : 5, turn: num(p.opts, 'phase', 0) });
      return put(w, x, y);
    },

    clockhand(p, k) {
      // Blued steel, with a thread of gold down the middle.
      const x = num(p.opts, 'x', 0), y = num(p.opts, 'y', 0), a = num(p.opts, 'a', 0), len = num(p.opts, 'len', 2);
      const body = k.extrude(p.pts, 'paint', { depth: 0.32, bevel: 0.045, tint: '#4a68c4' }), z = k.frontOf(body);
      const along = new THREE.Group();
      along.add(put(k.block(len - 0.62, 0.028, 0.02, 'gold'), 0.45 + (len - 0.62) / 2, 0, z));
      const c = Math.cos(a), s = Math.sin(a);
      // Mark the wide places, which are the ones worth hooking.
      const wide = p.pts.map((q) => ({ u: (q[0] - x) * c + (q[1] - y) * s, v: (q[1] - y) * c - (q[0] - x) * s })).filter((q) => q.v > 0.24).map((q) => q.u).sort((m, n) => m - n);
      for (let i = 0; i + 1 < wide.length; i += 2) {
        const m = (wide[i]! + wide[i + 1]!) / 2;
        along.add(put(flat(k, star(4, 0.05, 0.14), 0.025, 'gold'), m, 0, z - 0.004), put(knob(k, 0.03, 0.035, 0.04, 'iron', '#8ea6e8', 8), m, 0, z + 0.03));
      }
      return group(body, put(along, x, y, 0, a));
    },

    boss(p, k) {
      const b = bounds(p), body = k.extrude(p.pts, 'brass', { depth: p.depth ?? 0.6, bevel: 0.05, tint: '#ffe2ad' }), z = k.frontOf(body), r = b.w / 2;
      const g = group(put(ring(k, r * 0.72, r * 0.84, 0.03, 'gold'), 0, 0, z), put(knob(k, r * 0.34, r * 0.52, 0.12, 'paint', '#4a68c4'), 0, 0, z + 0.05), put(knob(k, r * 0.12, r * 0.16, 0.12, 'gold', undefined, 10), 0, 0, z + 0.14));
      for (let i = 0; i < 6; i++) { const [x, y] = polar(r * 0.62, (i / 6) * TAU + 0.3); g.add(put(screw(k, 0.035, i), x, y, z + 0.02)); }
      return group(body, put(g, b.cx, b.cy));
    },

    bezel(p, k) {
      const body = k.extrude(p.pts, 'brass', { depth: p.depth ?? 0.7, bevel: 0.06, tint: '#f2c890' }), z = k.frontOf(body), n = p.pts.length / 2, g = group(body);
      const mid = (i: number, t: number): [number, number, number] => { const o = p.pts[i]!, q = p.pts[p.pts.length - 1 - i]!; return [o[0] + (q[0] - o[0]) * t, o[1] + (q[1] - o[1]) * t, z]; };
      for (const t of [0.3, 0.7]) g.add(k.tube(Array.from({ length: n }, (_, i) => mid(i, t)), 0.018, 'gold'));
      for (let i = 1; i < n - 1; i++) { const [x, y] = mid(i, 0.5); g.add(put(screw(k, 0.032, i), x, y, z)); }
      return g;
    },

    clockcase(p, k) {
      const b = bounds(p), tall = b.h > b.w, body = lift(slab(k, p.pts, tall ? 0.24 : Math.min(0.7, b.h * 0.4), (p.depth ?? 1.8) * 0.6, 'darkwood', '#ffd0a8'), 1.3), z = k.frontOf(body), g = group(body);
      if (tall) for (let y = b.y0 + 0.7; y < b.y1 - 1.6; y += 1.9) g.add(put(k.block(b.w * 0.86, 0.13, 0.04, 'brass', '#e8c890'), b.cx, y, z), put(screw(k, 0.03, y), b.cx - 0.12, y, z + 0.02), put(screw(k, 0.03, y + 1), b.cx + 0.12, y, z + 0.02));
      return g;
    },

    bracket(p, k) {
      const b = bounds(p), body = lift(slab(k, p.pts, 0.35, 0.6, 'iron', '#cfd6ee'), 1.7), z = k.frontOf(body);
      return group(body,
        k.tube([[b.x0 + 0.12, b.y1 - 0.13, z], [b.cx + 0.1, b.y1 - 0.2, z], [b.x1 - 0.18, b.y1 - 0.42, z], [b.x1 - 0.12, b.y0 + 0.35, z]], 0.02, 'brass'),
        put(screw(k, 0.05, 0.4), b.x1 - 0.16, b.y1 - 0.2, z), put(screw(k, 0.05, 1.4), b.x0 + 0.68, b.y1 - 0.12, z));
    },
    rod(p, k) {
      const b = bounds(p), a = p.pts[0]!, c = p.pts[1]!, g = group(k.tube([[(a[0] + p.pts[3]![0]) / 2, a[1], 0], [(c[0] + p.pts[2]![0]) / 2, c[1], 0]], 0.065, 'brass', '#ffe0a8'));
      for (const y of [b.y0 + 0.2, b.y0 + 1.3, b.y1 - 0.3]) g.add(put(k.mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.09, 12), 'gold'), b.cx + (y - b.cy) * -0.017, y));
      return g;
    },
    bob(p, k) {
      const b = bounds(p), r = b.w / 2;
      // Two shallow bowls edge to edge, which is what a pendulum bob is.
      const lens = k.mesh(new THREE.LatheGeometry([[0.001, 0.2], [r * 0.5, 0.17], [r * 0.82, 0.1], [r * 0.985, 0.03], [r, 0], [r * 0.985, -0.03], [r * 0.7, -0.14], [0.001, -0.2]].reverse().map(([x, y]) => new THREE.Vector2(x, y)), 36), 'brass', '#ffd590');
      lens.rotation.x = Math.PI / 2;
      const g = group(lens, put(ring(k, r * 0.6, r * 0.65, 0.02, 'gold'), 0, 0, 0.15), put(flat(k, star(8, r * 0.2, r * 0.52), 0.03, 'gold', '#fff0cc'), 0, 0, 0.165), put(knob(k, r * 0.1, r * 0.13, 0.08, 'paint', '#4a68c4', 12), 0, 0, 0.21));
      return put(g, b.cx, b.cy);
    },

    scissor(p, k) {
      // Lazy tongs: thin rails where the solid's edges are, with crossed slats between.
      const [a, b, c, d] = p.pts as [Vec2, Vec2, Vec2, Vec2], g = new THREE.Group(), ang = Math.atan2(b[1] - a[1], b[0] - a[0]), len = Math.hypot(b[0] - a[0], b[1] - a[1]), h = Math.hypot(d[0] - a[0], d[1] - a[1]);
      const mid = (t: number): Vec2 => [(a[0] + d[0]) / 2 + ((b[0] + c[0]) / 2 - (a[0] + d[0]) / 2) * t, (a[1] + d[1]) / 2 + ((b[1] + c[1]) / 2 - (a[1] + d[1]) / 2) * t];
      for (const [m, q] of [[a, b], [d, c]] as const) { const s = m === a ? 1 : -1; g.add(put(k.block(len, 0.055, 0.22, 'wood', '#f2d2a0'), (m[0] + q[0]) / 2 - Math.sin(ang) * 0.0275 * s, (m[1] + q[1]) / 2 + 0.0275 * s, 0, ang)); }
      const n = Math.round(len / 0.36);
      for (let i = 0; i < n; i++) {
        const [x, y] = mid((i + 0.5) / n), lean = Math.atan2(h - 0.05, len / n);
        g.add(put(k.block(0.4, 0.05, 0.03, 'wood', '#ffdca8'), x, y, 0.1, ang + lean), put(k.block(0.4, 0.05, 0.03, 'wood', '#cfa878'), x, y, 0.06, ang - lean), put(knob(k, 0.022, 0.022, 0.05, 'brass', undefined, 8), x, y, 0.13));
      }
      return g;
    },

    cuckoo(p, k) {
      const b = bounds(p), body = k.extrude(p.pts, 'paint', { depth: p.depth ?? 0.6, bevel: 0.09, tint: '#5fa39a' }), z = k.frontOf(body), g = group(body);
      const at = (u: number, v: number): Vec2 => [b.x0 + u * b.w, b.y0 + v * b.h];
      const patch = (uv: number[], m: MaterialName, tint: string, zz: number, d = 0.05) => { const q: Vec2[] = []; for (let i = 0; i < uv.length; i += 2) q.push(at(uv[i]!, uv[i + 1]!)); return put(k.extrude(q, m, { depth: d, bevel: 0.015, tint }), 0, 0, zz); };
      g.add(patch([0.3, 0.1, 0.52, 0.06, 0.66, 0.22, 0.62, 0.4, 0.44, 0.34], 'paint', '#f6e3bf', z), patch([0.06, 0.5, 0.2, 0.38, 0.44, 0.3, 0.56, 0.46, 0.46, 0.6, 0.3, 0.56], 'paint', '#2f6f78', z + 0.03, 0.08), patch([0.1, 0.5, 0.24, 0.44, 0.4, 0.42, 0.3, 0.5], 'gold', '#ffe0a0', z + 0.08, 0.02));
      // Open beak, mid call.
      g.add(patch([0.84, 0.62, 0.99, 0.72, 0.985, 0.82, 0.82, 0.8], 'paint', '#ffa23c', 0.05, 0.3));
      const [ex, ey] = at(0.7, 0.78);
      g.add(put(knob(k, 0.05, 0.055, 0.03, 'paint', '#fff4dc', 12), ex, ey, z), put(knob(k, 0.028, 0.03, 0.03, 'iron', '#20242c', 10), ex + 0.008, ey, z + 0.02));
      return g;
    },

    cuckoohouse(p, k) {
      const b = bounds(p), body = k.extrude(p.pts, 'darkwood', { depth: p.depth ?? 1.6, bevel: 0.05, tint: '#ffc890' }), z = k.frontOf(body), g = group(body);
      for (const x of [b.x0 + 0.1, b.x1 - 0.1]) g.add(put(k.block(0.14, b.h - 0.08, 0.06, 'darkwood', '#e8b888'), x, b.cy, z + 0.01));
      for (const y of [b.y0 + 0.09, b.cy + 0.02]) g.add(put(k.block(b.w - 0.06, 0.13, 0.07, 'darkwood', '#e8b888'), b.cx, y, z + 0.015));
      // Lit window with a cross, shutters open.
      const wy = b.y0 + 0.66, win = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.62), OPAL[2]);
      g.add(put(win, b.cx, wy, z + 0.006), put(k.block(0.03, 0.62, 0.03, 'wood'), b.cx, wy, z + 0.02), put(k.block(0.5, 0.03, 0.03, 'wood'), b.cx, wy, z + 0.02));
      for (const s of [-1, 1]) { g.add(put(k.block(0.2, 0.66, 0.035, 'paint', '#b8504a'), b.cx + s * 0.37, wy, z + 0.02)); for (let i = 0; i < 4; i++) g.add(put(k.block(0.15, 0.025, 0.02, 'paint', '#8c3a38'), b.cx + s * 0.37, wy - 0.22 + i * 0.145, z + 0.045)); }
      g.add(put(k.light('#ffb060', { power: 0.9, reach: 3, halo: 1.4 }), b.cx, wy, z + 0.1));
      // Little dial between two carved leaves.
      const dy = b.cy + 0.6;
      g.add(put(knob(k, 0.3, 0.3, 0.04, 'plaster', '#fff2d4', 24), b.cx, dy, z), put(ring(k, 0.28, 0.34, 0.05, 'gold', undefined, 0, TAU, 24), b.cx, dy, z), put(k.block(0.03, 0.2, 0.02, 'iron'), b.cx, dy + 0.08, z + 0.035), put(k.block(0.03, 0.15, 0.02, 'iron'), b.cx - 0.06, dy + 0.02, z + 0.035, 1.2));
      const leaf: Vec2[] = [[0, 0], [0.12, 0.06], [0.2, 0.2], [0.17, 0.36], [0.08, 0.28], [0.02, 0.42], [-0.05, 0.27], [-0.1, 0.16]];
      for (const s of [-1, 1]) g.add(put(flat(k, leaf.map(([x, y]): Vec2 => [x * s, y]), 0.05, 'wood', '#b8c878'), b.cx + s * 0.46, dy - 0.42, z, s * -0.35));
      return g;
    },
    cuckooroof(p, k) {
      const b = bounds(p), body = k.extrude(p.pts, 'darkwood', { depth: p.depth ?? 2, bevel: 0.05, tint: '#ffb98c' }), z = k.frontOf(body), g = group(body);
      // Scalloped fascia, kept inside the outline.
      for (let x = b.x0 + 0.17, i = 0; x < b.x1 - 0.1; x += 0.225, i++) g.add(put(knob(k, 0.1, 0.1, 0.03, 'paint', i % 2 ? '#f0dcb4' : '#c9574c', 14), x, b.y1 - 0.13, z + 0.01));
      g.add(put(k.block(b.w - 0.04, 0.07, 0.06, 'wood', '#ffd9a4'), b.cx, b.y1 - 0.045, z + 0.02));
      return g;
    },

    spring(p, k) {
      const b = bounds(p), g = group(put(k.mesh(new THREE.CylinderGeometry(0.33, 0.33, b.h - 0.1, 14), 'iron', '#8a90a8'), b.cx, b.cy - 0.03));
      for (const y of [74.6, 75.05, 75.5]) {
        const coil = k.mesh(new THREE.TorusGeometry(b.w / 2 - 0.115, 0.115, 8, 26), 'iron', '#c8d2f0');
        lift(coil, 1.8);
        g.add(put(coil, b.cx, y));
        coil.rotation.set(Math.PI / 2 - 0.16, 0.1, 0);
      }
      const top = k.mesh(new THREE.CylinderGeometry(b.w / 2 - 0.03, b.w / 2 - 0.12, 0.2, 20), 'brass', '#ffd9a0');
      g.add(put(top, b.cx, b.y1 - 0.1), put(k.mesh(new THREE.CylinderGeometry(b.w / 2 - 0.02, b.w / 2 - 0.02, 0.05, 20), 'gold'), b.cx, b.y1 - 0.025));
      return g;
    },
    pinecone(p, k) {
      const b = bounds(p), g = group(lift(k.extrude(p.pts, 'iron', { depth: 0.6, bevel: 0.12, crag: 0.2, tint: '#e8b080' }), 1.6));
      for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) {
        const c = lift(k.mesh(new THREE.SphereGeometry(0.11, 6, 4), 'iron', j % 2 ? '#e8b080' : '#c89068'), 1.7);
        c.scale.set(1, 0.8, 0.5);
        g.add(put(c, b.x0 + 0.24 + i * 0.2 + (j % 2) * 0.08, b.y0 + 0.24 + j * 0.17 - i * 0.02, 0.2));
      }
      return g;
    },
    coathook: (p, k) => lift(k.extrude(p.pts, 'brass', { depth: Math.min(0.3, p.depth ?? 0.12), bevel: 0.03 }), 1.4),
  },

  decor: {
    /** The great dial, seen as leaded opal panes with some knocked out. Origin is its centre. */
    dial(_d, k) {
      const g = new THREE.Group(), broken = new Set(['1-10', '0-10', '1-11', '1-4', '0-3']);
      const bands: [number, number][] = [[1.7, 3.12], [0.55, 1.7]], n = 12;
      bands.forEach(([r0, r1], band) => {
        for (let i = 0; i < n; i++) {
          if (broken.has(`${band}-${i}`)) {
            // A shard or two still in the frame.
            const a = (i / n) * TAU, s: Vec2[] = [polar(r1, a + 0.02), polar(r1, a + 0.3), polar(r1 - 0.35, a + 0.12)];
            g.add(put(new THREE.Mesh(new THREE.ShapeGeometry(shape(s)), OPAL[3]), 0, 0));
            continue;
          }
          const pts: Vec2[] = [], a0 = (i / n) * TAU + 0.012, a1 = ((i + 1) / n) * TAU - 0.012;
          for (let j = 0; j <= 5; j++) pts.push(polar(r1 - 0.015, a0 + ((a1 - a0) * j) / 5));
          for (let j = 5; j >= 0; j--) pts.push(polar(r0 + 0.015, a0 + ((a1 - a0) * j) / 5));
          g.add(put(new THREE.Mesh(new THREE.ShapeGeometry(shape(pts)), OPAL[(i * 5 + band * 3) % 7 % 4]), 0, 0));
        }
      });
      for (const [a, b] of [[3.1, 3.3], [1.67, 1.74], [0.5, 0.58]] as const) g.add(put(ring(k, a, b, 0.09, 'iron', '#5a6280', 0, TAU, 60), 0, 0, -0.02));
      g.add(put(ring(k, 3.18, 3.24, 0.06, 'gold', undefined, 0, TAU, 60), 0, 0, 0.05));
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU, [x, y] = polar(1.84, a); g.add(put(k.block(2.6, 0.05, 0.07, 'iron', '#5a6280'), x, y, 0.01, a)); }
      for (let i = 0; i < 60; i++) { const a = (i / 60) * TAU, big = i % 5 === 0, [x, y] = polar(2.98, a); g.add(put(k.block(big ? 0.17 : 0.1, big ? 0.05 : 0.022, 0.03, 'iron', '#39405c'), x, y, 0.03, a)); }
      ROMAN.forEach((t, i) => { const a = Math.PI / 2 - (i / 12) * TAU, [x, y] = polar(2.42, a); g.add(put(numeral(k, t, 0.62), x, y, 0.03, a - Math.PI / 2)); });
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + TAU / 24, [x, y] = polar(1.14, a); g.add(put(flat(k, star(4, 0.05, 0.2), 0.03, 'gold'), x, y, 0.02, a)); }
      g.add(put(k.light('#ffa552', { power: 1.5, reach: 6, halo: 0 }), -1.4, -0.6, 0.7), put(k.light('#ffa552', { power: 1.3, reach: 6, halo: 0 }), 1.5, 1.2, 0.7));
      return g;
    },

    /** Painted boards behind the dial, with stars in the corners. Origin is the dial's centre. */
    spandrel(d, k) {
      const g = new THREE.Group(), r = k.rand((d.seed ?? 1) + 5);
      for (let i = 0; i < 13; i++) {
        const x = -4.2 + i * 0.7, top = 3.9 - r() * 0.5 - (i > 10 ? 1.2 * r() : 0), low = -3.7 + r() * 0.9 + (i < 2 ? 0.8 : 0), v = 0.75 + r() * 0.35, c = new THREE.Color('#3b4a86').multiplyScalar(v);
        if (i === 11) continue;
        g.add(put(k.block(0.68, top - low, 0.12, 'paint', `#${c.getHexString()}`), x, (top + low) / 2, 0, (r() - 0.5) * 0.02));
      }
      for (let i = 0; i < 26; i++) {
        const x = -4.2 + r() * 8, y = -3.4 + r() * 7;
        if (Math.hypot(x, y) < 3.45) continue;
        g.add(put(flat(k, star(r() < 0.3 ? 8 : 5, 0.05, 0.1 + r() * 0.12), 0.02, 'gold'), x, y, 0.065, r() * 2));
      }
      return g;
    },

    /** Loose wheel for the background. opts: teeth, r, tint, spokes. */
    cog(d, k) {
      const r = num(d.opts, 'r', 1), t = num(d.opts, 'teeth', 14);
      return wheel(k, toothPts(t, r), { front: 0.06, back: 0.12, tint: typeof d.opts?.tint === 'string' ? d.opts.tint : '#6f5a52', spokes: num(d.opts, 'spokes', 5), turn: (d.seed ?? 0) * 0.37 });
    },
    /** The wheel that still tries: it leans into the next tooth, fails, and drops back. */
    stuckcog(d, k) {
      const w = group(wheel(k, toothPts(14, 1), { front: 0.09, back: 0.12, tint: '#9a8068', spokes: 5, turn: 0.4 }));
      w.scale.setScalar(num(d.opts, 'r', 0.8));
      return k.animate(w, (t) => { const c = t % 2.4; w.rotation.z = c < 0.12 ? c * 0.9 : 0.108 * Math.exp(-(c - 0.12) * 7) * Math.cos((c - 0.12) * 30); });
    },

    clockchain: (d, k) => chain(k, num(d.opts, 'length', 3)),
    /** Cone weight on a chain. Hangs from the origin. */
    clockweight(d, k) {
      const len = num(d.opts, 'length', 3), g = chain(k, len), body = new THREE.Group();
      body.add(k.mesh(new THREE.LatheGeometry([[0.001, -0.95], [0.1, -0.9], [0.22, -0.6], [0.24, -0.3], [0.17, -0.06], [0.04, 0], [0.001, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 12), 'iron', '#c89068'));
      for (let j = 0; j < 5; j++) for (let i = 0; i < 7; i++) {
        const a = ((i + (j % 2) * 0.5) / 7) * TAU, y = -0.16 - j * 0.16, r = 0.235 - Math.abs(j - 1.4) * 0.03, s = k.mesh(new THREE.ConeGeometry(0.075, 0.14, 4), 'iron', '#e0a878');
        body.add(put(s, Math.sin(a) * r, y, Math.cos(a) * r));
        s.rotation.set(Math.PI - 0.5, a, 0, 'YXZ');
      }
      g.add(put(body, 0, -len));
      return g;
    },

    /** Moulded post of the clock's case. Origin is the foot. */
    casepost(d, k) {
      const h = num(d.opts, 'height', 10), g = group(put(k.block(0.62, h, 0.5, 'darkwood', '#e8b088'), 0, h / 2));
      for (const x of [-0.17, 0, 0.17]) g.add(put(k.mesh(new THREE.CylinderGeometry(0.055, 0.055, h - 1.2, 8), 'darkwood', '#ffd0a0'), x, h / 2, 0.25));
      for (const y of [0.25, h - 0.25]) g.add(put(k.block(0.86, 0.32, 0.7, 'darkwood', '#ffc898'), 0, y), put(k.block(0.98, 0.1, 0.8, 'gold', '#e8b878'), 0, y + 0.18));
      return g;
    },
    /** Broken arch of the hood. Origin is the middle of its springing line. */
    casehood(d, k) {
      const w = num(d.opts, 'width', 10) / 2, g = new THREE.Group();
      for (const [s, end] of [[-1, 1.05], [1, 0.62]] as const) {
        const pts: [number, number, number][] = [];
        for (let i = 0; i <= 8; i++) { const t = (i / 8) * end; pts.push([s * w * Math.cos(t * 1.25), Math.sin(t * 1.25) * 2.1, 0]); }
        g.add(k.tube(pts, 0.24, 'darkwood', '#ffc898'), k.tube(pts.map(([x, y]) => [x * 0.965, y * 0.94 - 0.04, 0.2]), 0.05, 'gold', '#e8b878'));
      }
      return g;
    },
    /** Moon phase disc. */
    moondial(_d, k) {
      const g = group(knob(k, 1.25, 1.25, 0.08, 'paint', '#2c3a78', 40), put(ring(k, 1.2, 1.32, 0.1, 'gold', undefined, 0, TAU, 40), 0, 0, -0.03), put(new THREE.Mesh(new THREE.CircleGeometry(0.46, 28), OPAL[2]), -0.5, 0.25, 0.06), put(ring(k, 0.45, 0.5, 0.03, 'gold', undefined, 0, TAU, 28), -0.5, 0.25, 0.05));
      for (const [x, y, s] of [[0.5, 0.6, 0.13], [0.85, 0.1, 0.09], [0.3, 0.1, 0.07], [0.2, 0.85, 0.08], [-0.2, 0.95, 0.06]] as const) g.add(put(flat(k, star(5, s * 0.45, s), 0.02, 'gold'), x, y, 0.045));
      return g;
    },
    /** Giant winding key, leaning. Origin is the foot of its stem. */
    windingkey(_d, k) {
      const g = group(put(k.mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.5, 12), 'brass', '#ffd9a0'), 0, 0.75), put(k.mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.12, 12), 'gold'), 0, 1.4));
      for (const s of [-1, 1]) { const loop = k.mesh(new THREE.TorusGeometry(0.33, 0.08, 8, 18), 'brass', '#ffd9a0'); loop.scale.set(1, 1.15, 0.7); g.add(put(loop, s * 0.36, 1.8)); }
      return g;
    },
    /** Pocket watch on a chain, someone's good intentions. Hangs from the origin. */
    pocketwatch(d, k) {
      const len = num(d.opts, 'length', 0.8), g = chain(k, len, '#ffe0a0'), w = new THREE.Group();
      w.add(knob(k, 0.27, 0.27, 0.1, 'gold', undefined, 24), put(knob(k, 0.225, 0.225, 0.02, 'plaster', '#fff2d8', 24), 0, 0, 0.055), put(k.block(0.02, 0.16, 0.01, 'iron'), 0.03, 0.05, 0.07, -0.6), put(k.block(0.02, 0.12, 0.01, 'iron'), -0.04, 0.02, 0.07, 1.1), put(k.mesh(new THREE.TorusGeometry(0.07, 0.018, 6, 12), 'gold'), 0, 0.33));
      for (let i = 0; i < 12; i++) { const [x, y] = polar(0.185, (i / 12) * TAU); w.add(put(k.block(0.03, 0.01, 0.01, 'iron'), x, y, 0.068, (i / 12) * TAU)); }
      g.add(put(w, 0, -len - 0.38));
      return g;
    },
  },
};
