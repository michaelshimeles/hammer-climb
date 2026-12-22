import * as THREE from 'three';
import type { Vec2 } from '../../../shared/types.ts';
import type { ArtKit, LookModule } from '../kit.ts';
import { lift } from './planes.ts';
import { bounds, cyl, dim, group, lathe, num, put, spanX, topEdges, turn } from './04-rooftops.ts';

type P3 = [number, number, number];

const YELLOW = '#ffc23c';
const BLACK = '#4a4744';

/** Straight steel member between two points. */
const rod = (k: ArtKit, a: P3, b: P3, r: number, tint = YELLOW) => k.tube([a, b], r, 'paint', tint);

/** Black and yellow warning stripes across a panel. */
function hazard(k: ArtKit, w: number, h: number) {
  const g = group(k.block(w, h, 0.03, 'paint', '#ffcf4a')), n = Math.max(2, Math.round(w / (h * 1.5)));
  for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * w, q = h * 0.42; g.add(k.extrude([[x - q, -h / 2], [x, -h / 2], [x + q * 0.7, h / 2], [x - q * 0.3, h / 2]].map(([a, b]): Vec2 => [Math.max(-w / 2, Math.min(w / 2, a!)), b!]), 'paint', { depth: 0.045, bevel: 0.003, tint: BLACK })); }
  return g;
}

/** Links alternate face on and edge on. Runs down from the first point. */
function chain(k: ArtKit, a: P3, b: P3, r: number, bright = 1) {
  const g = new THREE.Group(), from = new THREE.Vector3(...a), way = new THREE.Vector3(...b).sub(from), n = Math.max(1, Math.round(way.length() / (r * 2.5)));
  for (let i = 0; i < n; i++) {
    const link = lift(k.mesh(new THREE.TorusGeometry(r, r * 0.34, 5, 10), 'iron', '#c8c4bc'), bright), at = from.clone().addScaledVector(way, (i + 0.5) / n);
    link.scale.set(0.78, 1.5, 0.8);
    link.position.copy(at);
    link.rotation.set(0, i % 2 ? 1.35 : 0.25, Math.atan2(way.y, way.x) + Math.PI / 2);
    g.add(link);
  }
  return g;
}

/** Four-sided steel lattice. `nodes` are x, bottom and top; both side faces are braced. */
function lattice(k: ArtKit, nodes: [number, number, number][], half: number, chord: number, tint: string) {
  const g = new THREE.Group(), front = half * 0.8;
  for (const z of [front, -half]) {
    // The nearer face sits a little inside the outline, or it would hide the edge you hook.
    const inset = z > 0 ? 0.075 : 0.0, lo = (n: [number, number, number]): P3 => [n[0], n[1] + chord + inset, z], hi = (n: [number, number, number]): P3 => [n[0], n[2] - chord - inset, z];
    for (let i = 0; i + 1 < nodes.length; i++) {
      const a = nodes[i]!, b = nodes[i + 1]!;
      g.add(rod(k, lo(a), lo(b), chord, tint), rod(k, hi(a), hi(b), chord, tint), rod(k, i % 2 ? lo(a) : hi(a), i % 2 ? hi(b) : lo(b), chord * 0.55, tint));
    }
    for (const n of nodes) g.add(rod(k, lo(n), hi(n), chord * 0.6, tint));
  }
  for (const n of nodes) g.add(rod(k, [n[0], n[1] + chord, -half], [n[0], n[1] + chord, front], chord * 0.6, tint));
  return g;
}

export const looks: LookModule = {
  pieces: {
    'tc-grating'(p, k) {
      const b = bounds(p.pts), d = p.depth ?? 1.2, g = new THREE.Group(), front = 0.34;
      for (const z of [front, front - d]) g.add(put(k.block(b.w, b.h, 0.05, 'paint', YELLOW), b.cx, b.cy, z));
      for (let i = 0; i <= 16; i++) g.add(put(k.block(0.022, b.h * 0.9, d, 'iron', '#c4c8c8'), b.x0 + 0.02 + (i / 16) * (b.w - 0.04), b.cy, front - d / 2));
      for (let j = 1; j < 5; j++) g.add(put(k.block(b.w, 0.03, 0.02, 'iron', '#c4c8c8'), b.cx, b.y1 - 0.03, front - (j / 5) * d));
      // Brackets back to the mast.
      for (const x of [b.x0 + 0.1, b.x1 - 0.1]) g.add(rod(k, [x, b.y0, front - d], [x + 0.6, b.y0 - 0.9, -2.0], 0.035), rod(k, [x, b.cy, front - d], [x + 0.6, b.cy, -2.0], 0.035));
      return g;
    },
    'tc-rail'(p, k) {
      const b = bounds(p.pts), x = 8.07, g = group(k.tube([[x, b.y0, 0], [x + 0.005, b.y1 - 0.12, 0], [x - 0.03, b.y1 - 0.045, 0], [x - 0.12, b.y1 - 0.035, 0], [b.x0 + 0.02, b.y1 - 0.035, 0]], 0.036, 'paint', YELLOW));
      // The rest of the handrail runs along the back edge.
      g.add(k.tube([[b.x0 + 0.02, b.y1 - 0.035, -0.8], [x, b.y1 - 0.035, -0.8], [x, b.y1 - 0.035, -0.02]], 0.03, 'paint', YELLOW), k.tube([[b.x0 + 0.02, b.y1 - 0.035, -0.8], [6.95, b.y1 - 0.035, -0.8], [6.95, b.y0, -0.8]], 0.03, 'paint', YELLOW));
      for (const q of [7.3, 7.7]) g.add(rod(k, [q, b.y0, -0.8], [q, b.y1 - 0.035, -0.8], 0.022));
      return g;
    },
    'tc-cab'(p, k) {
      const body = k.extrude(p.pts, 'paint', { depth: p.depth ?? 1.5, bevel: 0.06, tint: YELLOW, seed: 6 }), z = k.frontOf(body), g = group(body);
      const pane = (pts: Vec2[], tint = '#5d7f90') => g.add(put(k.extrude(pts, 'paint', { depth: 0.04, bevel: 0.008, tint: '#3f3c3a' }), 0, 0, z + 0.004), put(k.extrude(pts.map((q): Vec2 => { const b = bounds(pts); return [b.cx + (q[0] - b.cx) * 0.9, b.cy + (q[1] - b.cy) * 0.92]; }), 'ceramic', { depth: 0.04, bevel: 0.006, tint }), 0, 0, z + 0.014));
      pane([[9.55, 63.0], [10.36, 63.0], [10.24, 63.8], [9.55, 63.8]], '#d8f0ff');
      pane([[8.88, 63.08], [9.4, 63.08], [9.4, 63.8], [8.88, 63.8]], '#b8dce8');
      // Glint, wiper, door line, handle, number.
      g.add(put(k.block(0.05, 0.62, 0.012, 'paint', '#ffffff'), 9.78, 63.42, z + 0.036, -0.5), put(k.block(0.025, 0.5, 0.012, 'paint', '#ffffff'), 9.92, 63.4, z + 0.036, -0.5), put(k.block(0.02, 0.42, 0.03, 'iron'), 10.12, 63.25, z + 0.045, 0.7));
      g.add(put(k.block(0.014, 1.42, 0.014, 'iron'), 9.47, 63.2, z + 0.006), put(k.block(0.16, 0.035, 0.05, 'iron', '#e0e0e0'), 9.33, 62.94, z + 0.03));
      g.add(put(hazard(k, 1.32, 0.17), 9.42, 62.46, z + 0.004, -0.06));
      for (const [x, w] of [[8.93, 0.05], [9.05, 0.12]] as const) g.add(put(k.block(w, 0.17, 0.012, 'paint', BLACK), x, 62.76, z + 0.004));
      // The seat is still pulled up to the levers. Warm lamp inside.
      g.add(put(k.light('#ffc070', { power: 0.8, reach: 3, halo: 0.9 }), 9.15, 63.45, z + 0.1));
      // Slewing frame that ties it to the mast behind.
      g.add(put(cyl(k, 0.75, 0.75, 0.2, 'paint', '#d99a2c', 18), 9.35, 62.2, -1.5), rod(k, [8.9, 62.36, -0.7], [8.9, 62.1, -2.2], 0.07, '#d99a2c'), rod(k, [9.9, 62.3, -0.7], [9.9, 62.1, -2.2], 0.07, '#d99a2c'));
      return g;
    },
    'tc-cabroof': (p, k) => k.extrude(p.pts, 'paint', { depth: p.depth ?? 1.7, bevel: 0.03, tint: '#fff0c8', seed: 2 }),
    'tc-beacon'(p, k) {
      const b = bounds(p.pts), r = b.w / 2;
      return group(put(lathe(k, [[r, 0], [r, 0.05], [r * 0.9, 0.06], [r * 0.88, 0.14], [r * 0.66, 0.22], [0, b.h]], 'paint', '#ff8a4a', 14), b.cx, b.y0), put(k.light('#ff8a3c', { power: 1.1, reach: 3.2, halo: 1, flicker: true }), b.cx, b.y0 + 0.16, 0.12));
    },
    'tc-mirror'(p, k) {
      const [a, b] = [p.pts.find((q) => q[0] === Math.min(...p.pts.map((v) => v[0])))!, p.pts.find((q) => q[0] === Math.max(...p.pts.map((v) => v[0])))!];
      return group(k.extrude(p.pts, 'iron', { depth: 0.08, bevel: 0.02 }), put(k.block(0.1, 0.34, 0.24, 'iron', '#d0d4d4'), b[0] - 0.09, b[1] - 0.16, -0.24), k.tube([[a[0] + 0.3, a[1] + 0.1, -0.02], [b[0] - 0.09, b[1] - 0.04, -0.2]], 0.02, 'iron'));
    },
    'tc-block'(p, k) {
      const body = k.extrude(p.pts, 'paint', { depth: p.depth ?? 0.7, bevel: 0.05, tint: YELLOW, seed: 9 }), b = bounds(p.pts), z = k.frontOf(body), g = group(body);
      g.add(put(turn(cyl(k, 0.27, 0.27, 0.05, 'iron', '#c8ccce', 20), Math.PI / 2), b.cx, 67.24, z + 0.01), put(turn(cyl(k, 0.09, 0.09, 0.1, 'iron', '#8a8f92', 10), Math.PI / 2), b.cx, 67.24, z + 0.02));
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.add(put(k.mesh(new THREE.SphereGeometry(0.024, 6, 4), 'iron'), b.cx + Math.cos(a) * 0.19, 67.24 + Math.sin(a) * 0.19, z + 0.04)); }
      g.add(put(hazard(k, 0.74, 0.13), b.cx, 66.86, z + 0.004));
      return g;
    },
    'tc-hook'(p, k) {
      const g = group(lift(k.extrude(p.pts, 'paint', { depth: p.depth ?? 0.22, bevel: 0.05, tint: '#ff8f4a', seed: 3 }), 1.1));
      g.add(put(cyl(k, 0.17, 0.17, 0.12, 'iron', '#c8ccce', 8), 12.39, 66.68));
      return g;
    },
    'tc-girder'(p, k) {
      const e = topEdges(p.pts, 1)[0]!, L = e.len, h = 0.34, g = put(new THREE.Group(), e.x, e.y, 0, e.a), d = 0.56, tint = '#ff9a78', front = 0.24;
      g.add(put(k.block(L, h - 0.02, 0.08, 'rust', tint), L / 2, -h / 2, -0.04));
      for (const y of [-0.03, -h + 0.03]) g.add(put(k.block(L, 0.06, d, 'rust', tint), L / 2, y, front - d / 2));
      for (let x = 0.2; x < L; x += 0.5) g.add(put(k.block(0.035, h - 0.1, d * 0.8, 'rust', dim(tint, 0.8)), x, -h / 2, front - d / 2 - 0.03));
      for (let x = 0.1; x < L; x += 0.25) for (const y of [-0.03, -h + 0.03]) g.add(put(k.mesh(new THREE.SphereGeometry(0.018, 6, 4), 'rust', tint), x, y, front));
      g.add(put(k.block(0.5, 0.1, 0.012, 'paint', '#fff4dc'), L * 0.62, -h / 2, 0.012));
      return g;
    },
    'tc-rib': (p, k) => lift(k.extrude(p.pts, 'rust', { depth: p.depth ?? 0.6, bevel: 0.012, tint: '#ffd0a8' }), 1.4),
    'tc-chain'(p, k) { const b = bounds(p.pts); return chain(k, [14.12, b.y1, 0], [14.16, b.y0 + 0.02, 0], 0.045, 1.9); },
    'tc-ring'(p, k) {
      const b = bounds(p.pts), r = b.w / 2;
      return group(put(lift(k.mesh(new THREE.TorusGeometry(r - 0.045, 0.045, 8, 22), 'paint', '#ffc23c'), 1.1), b.cx, b.cy));
    },
    'tc-jib'(p, k) {
      const b = bounds(p.pts), half = 0.5, n = Math.max(3, Math.round(b.w / 0.78)), nodes: [number, number, number][] = [];
      for (let i = 0; i <= n; i++) { const x = b.x0 + 0.002 + (i / n) * (b.w - 0.004), s = spanX(p.pts, x); if (s) nodes.push([x, s[0], s[1]]); }
      const g = lattice(k, nodes, half, 0.045, YELLOW);
      // Walkway along the top: this is what you stand on.
      for (const e of topEdges(p.pts, 0.5)) {
        const deck = put(new THREE.Group(), e.x, e.y, 0, e.a), m = Math.round(e.len / 0.11);
        for (let i = 0; i < m; i++) deck.add(put(k.block(0.05, 0.04, 0.86, 'iron', '#c4c8c8'), ((i + 0.5) / m) * e.len, -0.022, -0.06));
        for (const z of [0.3, -0.44]) deck.add(put(k.block(e.len, 0.06, 0.05, 'paint', YELLOW), e.len / 2, -0.034, z));
        g.add(deck);
      }
      return g;
    },
    'tc-winch'(p, k) {
      const body = k.extrude(p.pts, 'paint', { depth: 0.12, bevel: 0.03, tint: '#5f8f9a' }), b = bounds(p.pts), g = group(put(body, 0, 0, 0.18), put(k.extrude(p.pts, 'paint', { depth: 0.12, bevel: 0.03, tint: '#5f8f9a' }), 0, 0, -0.55));
      const drum = lathe(k, [[0, -0.32], [0.27, -0.32], [0.27, -0.28], ...Array.from({ length: 13 }, (_, i): [number, number] => [i % 2 ? 0.225 : 0.205, -0.26 + i * 0.043]), [0.27, 0.28], [0.27, 0.32], [0, 0.32]], 'iron', '#d8d0c0', 18);
      g.add(put(turn(drum, Math.PI / 2), b.cx, b.y0 + 0.38, -0.18), put(turn(cyl(k, 0.07, 0.07, 0.95, 'iron', '#8a8f92', 10), Math.PI / 2), b.cx, b.y0 + 0.38, -0.15));
      // Fills the gap between the side plates, so the top is one solid shape.
      g.add(put(k.block(b.w * 0.42, 0.05, 0.7, 'paint', '#5f8f9a'), b.cx, b.y1 - 0.035, -0.18));
      return g;
    },
    'tc-spike'(p, k) {
      const b = bounds(p.pts);
      return group(k.tube([[b.x0, 68.7, 0], [b.x1, 68.62, 0]], 0.05, 'paint', YELLOW), put(k.mesh(new THREE.SphereGeometry(0.075, 10, 8), 'paint', '#ff6a50'), b.x1 - 0.1, 68.55, -0.14), put(k.light('#ff5a3c', { power: 0.9, reach: 3, halo: 1.1, flicker: true }), b.x1 - 0.1, 68.55, -0.1));
    },
    'tc-floodlight'(p, k) {
      const b = bounds(p.pts);
      return group(k.extrude(p.pts, 'paint', { depth: b.w, bevel: 0.03, tint: YELLOW }), put(turn(lathe(k, [[0, 0], [0.12, 0.02], [0.2, 0.22], [0.22, 0.24], [0.19, 0.24], [0, 0.18]], 'iron', '#c8ccce', 16), 2.0, 0.5), b.cx, b.y1 - 0.16, -0.2), put(k.light('#ffd9a0', { power: 1, reach: 4.5, halo: 1.5 }), b.cx + 0.05, b.y1 - 0.24, -0.02));
    },
    'tc-landing'(p, k) {
      const body = k.extrude(p.pts, 'granite', { depth: p.depth ?? 2, bevel: 0.06, crag: 0.25, tint: '#fff0dc', seed: 14 }), b = bounds(p.pts), z = k.frontOf(body), g = group(body);
      for (const x of [b.x0 + 0.5, b.x0 + 1.4]) g.add(put(k.block(0.09, 0.3, 0.05, 'iron', '#c8b8a8'), x, b.cy, z));
      return g;
    },
  },

  decor: {
    /** Tower crane mast. Origin is its foot. */
    'tc-mast'(d, k) {
      const h = num(d, 'h', 12), w = 0.72, g = new THREE.Group(), c = '#b08c48', n = Math.round(h / 1.25), step = h / n;
      const legs: [number, number][] = [[-w, w], [w, w], [w, -w], [-w, -w]];
      for (const [x, z] of legs) g.add(rod(k, [x, 0, z], [x, h, z], 0.085, c));
      for (let i = 0; i <= n; i++) legs.forEach(([x, z], j) => {
        const [x2, z2] = legs[(j + 1) % 4]!, y = i * step;
        g.add(rod(k, [x, y, z], [x2, y, z2], 0.045, c));
        if (i < n) g.add(rod(k, (i + j) % 2 ? [x, y, z] : [x2, y, z2], (i + j) % 2 ? [x2, y + step, z2] : [x, y + step, z], 0.04, dim(c, 0.9)));
      });
      // Ladder up the middle, and the concrete it stands in.
      for (const x of [-0.17, 0.17]) g.add(rod(k, [x, 0, 0.2], [x, h, 0.2], 0.022, '#b8bcbc'));
      for (let y = 0.2; y < h; y += 0.3) g.add(rod(k, [-0.17, y, 0.2], [0.17, y, 0.2], 0.014, '#b8bcbc'));
      g.add(put(k.block(2.5, 1.0, 2.2, 'plaster', '#7a746e'), 0, -0.4));
      return g;
    },
    /** A-frame over the mast with the ties that hold the jib up. */
    'tc-head'(_d, k) {
      const g = new THREE.Group(), c = '#c0964a', top: P3 = [0.1, 2.9, 0.3];
      for (const [x, z] of [[-0.7, 0.8], [0.7, 0.8], [0.7, -0.5], [-0.7, -0.5]] as const) g.add(rod(k, [x, -0.2, z], top, 0.075, c));
      for (const t of [0.35, 0.68]) g.add(rod(k, [-0.7 * (1 - t), 2.9 * t, 0.8 - 0.5 * t], [0.7 * (1 - t), 2.9 * t, 0.8 - 0.5 * t], 0.045, c));
      for (const [x, y, z] of [[3.6, 0.0, 1.5], [-3.6, 0.1, 1.5], [6.2, -0.15, 1.5]] as const) g.add(k.tube([top, [x, y, z]], 0.028, 'iron', '#b8b4ac'));
      g.add(put(k.mesh(new THREE.SphereGeometry(0.1, 10, 8), 'paint', '#ff6a50'), 0.1, 3.02, 0.3), put(k.light('#ff5a3c', { power: 0.9, reach: 4, halo: 1.6, flicker: true }), 0.1, 3.02, 0.4));
      return g;
    },
    'tc-counterweight'(_d, k) {
      const g = new THREE.Group();
      for (let i = 0; i < 3; i++) g.add(put(k.block(0.42, 1.45, 0.9, 'plaster', dim('#a8a29a', 0.9 + (i % 2) * 0.12)), -0.5 + i * 0.47, -0.62 - (i % 2) * 0.06, 0, (i - 1) * 0.015));
      g.add(put(hazard(k, 1.34, 0.16), -0.03, -1.05, 0.47), rod(k, [-0.75, 0.05, 0], [0.75, 0.05, 0], 0.05, '#d99a2c'));
      return g;
    },
    /** Rope falls between the hook block and the trolley. */
    'tc-ropes'(d, k) {
      const h = num(d, 'h', 1), g = new THREE.Group();
      for (const [x, z] of [[-0.24, 0.2], [-0.08, -0.2], [0.08, 0.2], [0.24, -0.2]] as const) g.add(k.tube([[x, 0, z], [x, h, z]], 0.018, 'iron', '#b8b4ac'));
      g.add(put(k.block(1.0, 0.16, 0.8, 'paint', '#5f8f9a'), 0, h + 0.05));
      for (const x of [-0.36, 0.36]) g.add(put(turn(cyl(k, 0.09, 0.09, 0.86, 'iron', '#8a8f92', 10), Math.PI / 2), x, h + 0.12));
      return g;
    },
    /** The one sling still holding the girder. Kept behind the climber. */
    'tc-hoist'(d, k) {
      const x = num(d, 'dx', 0), y = num(d, 'dy', 2);
      return group(k.tube([[0, 0, 0], [x * 0.5, y * 0.5, -0.02], [x, y, 0]], 0.02, 'iron', '#8a8688'), k.tube([[-0.24, -0.1, 0.02], [x * 0.35, y * 0.34, -0.03]], 0.02, 'iron', '#8a8688'), put(k.mesh(new THREE.TorusGeometry(0.1, 0.028, 6, 14), 'iron', '#ffb0a0'), x * 0.36, y * 0.36, -0.02));
    },
    /** What the plank hangs by: the sling's ring on the right, the low end of the girder on the left. Origin is the middle of its top. */
    'tc-seatropes'(_d, k) {
      const g = new THREE.Group();
      for (const [x, tx, ty] of [[-0.52, 0.2, 1.42], [0.545, 0.545, 0.2]] as const) {
        g.add(k.tube([[x, -0.12, 0.42], [x + (tx - x) * 0.4, 0.12 + ty * 0.35, 0.16], [tx, ty, 0]], 0.02, 'wood', '#d8c49a'), k.tube([[x, -0.12, -0.3], [x + (tx - x) * 0.4, 0.12 + ty * 0.35, -0.1], [tx, ty, 0]], 0.02, 'wood', '#d8c49a'));
        g.add(k.tube([[x, -0.12, 0.42], [x, -0.12, -0.3]], 0.022, 'wood', '#d8c49a'));
      }
      return g;
    },
    /** Tube and board scaffold up the wall under the clock. Origin is its bottom left. */
    'tc-scaffold'(d, k) {
      const w = num(d, 'w', 3.4), h = num(d, 'h', 10), g = new THREE.Group(), r = k.rand((d.seed ?? 1) + 8), c = '#7a6a70';
      const xs = [0, w * 0.36, w * 0.7, w];
      for (const z of [0.5, -0.6]) for (const x of xs) g.add(k.tube([[x, -0.4 - r() * 0.6, z], [x + (r() - 0.5) * 0.08, h + r() * 0.9, z]], 0.045, 'rust', c));
      for (let y = 1.2; y < h; y += 2.15) {
        for (const z of [0.5, -0.6]) g.add(k.tube([[-0.35, y, z], [w + 0.35, y + (r() - 0.5) * 0.06, z]], 0.04, 'rust', c));
        for (let i = 0; i < 3; i++) if (r() < 0.8) g.add(put(k.block(w * (0.55 + r() * 0.45), 0.055, 0.28, 'wood', dim('#c0a688', 0.75 + r() * 0.2)), w / 2 + (r() - 0.5) * 0.6, y + 0.07, 0.3 - i * 0.32, (r() - 0.5) * 0.03));
        if (y + 2 < h) g.add(k.tube([[r() < 0.5 ? 0 : w, y, 0.56], [w * 0.5, y + 2.15, 0.56]], 0.035, 'rust', c));
      }
      // Torn netting.
      g.add(k.extrude([[0.05, h * 0.2], [w * 0.68, h * 0.24], [w * 0.7, h * 0.5], [w * 0.5, h * 0.44], [w * 0.36, h * 0.56], [w * 0.2, h * 0.5], [0.05, h * 0.62]], 'cloth', { depth: 0.03, bevel: 0.006, crag: 0.3, tint: '#4f6f5e' }));
      // Cross tubes come forward to carry the board you stand on.
      for (const [x, y] of [[0.42, 12.13], [1.4, 12.17]] as const) g.add(k.tube([[x, y, 3.4], [x, y - 0.02, -0.7]], 0.04, 'rust', '#b89880'));
      return g;
    },
    'tc-bucket'(_d, k) {
      return group(lathe(k, [[0.12, -0.5], [0.2, -0.5], [0.62, 0.2], [0.66, 0.9], [0.7, 0.92], [0.66, 0.94], [0.58, 0.88], [0.55, 0.22], [0, 0.1]], 'paint', '#b0683c', 16), k.tube([[-0.64, 0.9, 0], [0, 1.7, 0], [0.64, 0.9, 0]], 0.03, 'iron'));
    },
    'tc-blocks'(d, k) {
      const g = new THREE.Group(), r = k.rand((d.seed ?? 1) + 4);
      for (let i = 0; i < 7; i++) g.add(put(k.block(1.3, 0.6, 1.0, 'plaster', dim('#a09890', 0.55 + r() * 0.2)), (i % 3) * 1.4 - 1.4 + r() * 0.2, Math.floor(i / 3) * 0.64, r() * 0.3, (r() - 0.5) * 0.08));
      return g;
    },
    'tc-sign'(_d, k) {
      return group(put(k.extrude([[-0.24, -0.16], [0.24, -0.16], [0, 0.27]], 'paint', { depth: 0.03, bevel: 0.01, tint: '#ffcf4a' }), 0, 0), put(k.block(0.045, 0.16, 0.02, 'paint', BLACK), 0, 0.03, 0.02), put(k.block(0.045, 0.04, 0.02, 'paint', BLACK), 0, -0.1, 0.02));
    },
  },
};
