import * as THREE from 'three';
import type { Piece, Vec2 } from '../../../shared/types.ts';
import type { ArtKit, LookModule, MaterialName } from '../kit.ts';
import { leaves } from './01-allotment.ts';

const TAU = Math.PI * 2;
const num = (o: Record<string, unknown> | undefined, k: string, d: number) => (typeof o?.[k] === 'number' ? (o[k] as number) : d);
const group = (...o: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...o); return g; };
const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z = 0, rz = 0): T => { o.position.set(x, y, z); o.rotation.z = rz; return o; };
const bounds = (p: Piece) => {
  const xs = p.pts.map((q) => q[0]), ys = p.pts.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return { x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
};
/** Stained glass with a lamp somewhere behind it. */
const PANES = ['#ff9a34', '#d8382c', '#2f9c98', '#ffc850', '#5450b8'].map((c) => new THREE.MeshStandardMaterial({ color: '#7a6a60', emissive: c, emissiveIntensity: 0.62, roughness: 0.4 }));
const grey = (v: number, warm = 0) => `#${new THREE.Color(v + warm, v, v - warm).getHexString()}`;

/** The part of `pts` inside a rectangle. */
function clip(pts: readonly Vec2[], x0: number, y0: number, x1: number, y1: number): Vec2[] {
  let out: Vec2[] = [...pts];
  for (const [axis, at, keep] of [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]] as const) {
    const from = out; out = [];
    for (let i = 0; i < from.length; i++) {
      const a = from[i]!, b = from[(i + 1) % from.length]!, da = (a[axis] - at) * keep, db = (b[axis] - at) * keep;
      if (da >= 0) out.push(a);
      if (da >= 0 !== db >= 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
  }
  return out;
}
const areaOf = (p: Vec2[]) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]!; a += p[i]![0] * q[1] - q[0] * p[i]![1]; } return a / 2; };

/** Slab whose outline is exact at z = 0, with its own reach forward and back. The front edge pulls in so it never hides the outline. */
function slab(k: ArtKit, pts: readonly Vec2[], front: number, back: number, material: MaterialName, tint: string): THREE.Mesh {
  const pull = Math.min(front * 0.19, 0.05), g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map((q) => new THREE.Vector2(q[0], q[1]))), { depth: back, bevelEnabled: true, bevelThickness: front, bevelSize: pull, bevelOffset: -pull, bevelSegments: 1 });
  g.translate(0, 0, -back);
  return k.mesh(g, material, tint);
}

/** Coursed stone. Every block is cut to the solid's outline, so the edge you hit is the edge you see. */
function ashlar(p: Piece, k: ArtKit, row = 0.36, long = 0.62): THREE.Group {
  const b = bounds(p), r = k.rand((p.seed ?? 1) + 17), back = (p.depth ?? 2) * 0.5;
  // Mortar sits a little behind the blocks.
  const g = group(slab(k, p.pts, 0.1, back - 0.05, 'plaster', '#8f7c6c')), joint = 0.012;
  for (let y = Math.floor(b.y0 / row) * row; y < b.y1; y += row) {
    for (let x = b.x0 - r() * long; x < b.x1; ) {
      const w = long * (0.65 + r() * 0.75), cut = clip(p.pts, x + joint, y + joint, x + w - joint, y + row - joint).filter((q, i, all) => { const n = all[(i + 1) % all.length]!; return Math.hypot(q[0] - n[0], q[1] - n[1]) > 0.004; });
      x += w;
      const v = 0.8 + r() * 0.32, warm = 0.02 + (r() - 0.5) * 0.06, proud = r();
      if (cut.length < 3 || areaOf(cut) < 0.012 || proud < 0.03) continue;
      g.add(slab(k, cut, 0.17 + proud * 0.05 + (proud > 0.93 ? 0.05 : 0), back, r() < 0.2 ? 'granite' : 'plaster', grey(v * 0.92, warm + 0.05)));
    }
  }
  return g;
}

/** Cut stone with a moulded line along its top. */
function dressed(p: Piece, k: ArtKit): THREE.Object3D {
  const b = bounds(p), body = k.extrude(p.pts, 'plaster', { depth: p.depth ?? 1.8, bevel: 0.045, crag: 0.12, seed: p.seed, tint: '#f3dcc4' });
  return group(body, ...(b.w > 1.5 && b.h < 0.8 ? [put(k.block(b.w - 0.3 - k.frontOf(body) * 0.45, 0.035, 0.03, 'gold', '#ffe6b8'), b.cx, b.y1 - 0.14 - k.frontOf(body) * 0.1, k.frontOf(body))] : []));
}

/** Meshes that only this stretch uses. Keys match `look` in its section file. */
export const looks: LookModule = {
  pieces: {
    masonry: (p, k) => ashlar(p, k),
    dressed,
    rubble: (p, k) => k.extrude(p.pts, 'sandstone', { depth: p.depth ?? 1.4, crag: 0.7, seed: p.seed, tint: '#e8d8c8' }),

    gargoyle(p, k) {
      const b = bounds(p), body = k.extrude(p.pts, 'granite', { depth: p.depth ?? 0.7, bevel: 0.11, crag: 0.35, seed: p.seed, tint: '#e6dfe0' }), z = k.frontOf(body), g = group(body);
      const at = (u: number, v: number): Vec2 => [b.x0 + u * b.w, b.y0 + v * b.h];
      const plate = (uv: number[], zz: number, depth: number, tint = '#d2c9cc') => { const q: Vec2[] = []; for (let i = 0; i < uv.length; i += 2) q.push(at(uv[i]!, uv[i + 1]!)); return put(k.extrude(q, 'granite', { depth, bevel: 0.03, crag: 0.2, seed: (p.seed ?? 1) + Math.round(zz * 100), tint }), 0, 0, zz); };
      // Folded wings, near and far, kept inside the back.
      g.add(plate([0.42, 0.5, 0.58, 0.3, 0.96, 0.3, 0.98, 0.58, 0.72, 0.6], z - 0.02, 0.12), plate([0.52, 0.42, 0.66, 0.2, 0.9, 0.18, 0.96, 0.36, 0.72, 0.44], z + 0.05, 0.08, '#beb4ba'));
      // Brow, eye, jaw and the lead spout in its mouth.
      const [ex, ey] = at(0.17, 0.66), [mx, my] = at(0.05, 0.55), eye = k.mesh(new THREE.SphereGeometry(0.045, 10, 8), 'gold', '#ffd890');
      g.add(put(eye, ex, ey, z * 0.8), put(k.block(0.2, 0.05, 0.1, 'granite', '#b8aeb4'), ex + 0.02, ey + 0.06, z * 0.8 + 0.02, 0.35));
      const spout = k.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 10), 'iron', '#a0b4c0');
      spout.rotation.z = Math.PI / 2 + 0.2; g.add(put(spout, mx, my - 0.01, 0.02, Math.PI / 2 + 0.2));
      for (let i = 0; i < 3; i++) { const [tx, ty] = at(0.08 + i * 0.05, 0.52); const t = k.mesh(new THREE.ConeGeometry(0.018, 0.07, 5), 'plaster'); t.rotation.z = Math.PI; g.add(put(t, tx, ty - 0.02, 0.16, Math.PI)); }
      // Claws gripping the wall.
      const [cx, cy] = at(0.88, 0.1);
      for (let i = 0; i < 3; i++) g.add(put(k.boulder(0.07, 0.05, 0.12, 'granite', { seed: i + 3, tint: '#cfc6ca' }), cx - i * 0.09, cy + 0.03, z * 0.7));
      return g;
    },

    bell(p, k) {
      const b = bounds(p), g = new THREE.Group();
      // Turned from the outline itself: the left-hand edge, crown to lip.
      const left = p.pts.filter((q) => q[0] <= b.cx + 1e-6).sort((m, n) => n[1] - m[1]).map((q) => [b.cx - q[0], q[1] - b.y0] as Vec2);
      const at = (y: number) => { for (let i = 0; i + 1 < left.length; i++) { const u = left[i]!, v = left[i + 1]!; if (y <= u[1] && y >= v[1]) return v[0] + ((u[0] - v[0]) * (y - v[1])) / (u[1] - v[1] || 1); } return 0; };
      const curve = [...left].reverse().map(([x, y]) => new THREE.Vector2(Math.max(0.001, x), y));
      const inner = [[0.42, b.h * 0.8], [0.52, 0.7], [b.w / 2 - 0.16, 0.05]].map(([x, y]) => new THREE.Vector2(x!, y!));
      const body = k.mesh(new THREE.LatheGeometry([new THREE.Vector2(0.001, b.h * 0.86), ...inner, ...curve], 44), 'brass', '#ffd19a');
      body.geometry.computeVertexNormals();
      g.add(body);
      for (const [y, fat, tint] of [[0.07, 0.035, '#fff0c8'], [0.3, 0.02, '#fff0c8'], [0.36, 0.012, '#fff0c8'], [b.h * 0.63, 0.018, '#fff0c8'], [b.h * 0.7, 0.012, '#fff0c8'], [b.h * 0.86, 0.02, '#fff0c8']] as const) {
        const band = k.mesh(new THREE.TorusGeometry(at(y) + 0.004, fat, 6, 44), 'gold', tint);
        band.rotation.x = Math.PI / 2; g.add(put(band, 0, y));
      }
      // A mended crack, in gold, like the pot's.
      const crack: [number, number, number][] = [];
      for (let i = 0; i <= 9; i++) { const y = 0.04 + i * 0.125, a = 1.15 + Math.sin(i * 2.4) * 0.09 - i * 0.02, r = at(y) + 0.006; crack.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
      g.add(k.tube(crack, 0.014, 'gold', '#fff3cf'));
      // Leaves in relief round the waist.
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU, r = at(b.h * 0.5), leaf = k.mesh(new THREE.SphereGeometry(0.07, 6, 5), 'gold', '#f4cf90');
        leaf.scale.set(0.55, 1.5, 0.3); leaf.position.set(Math.sin(a) * r, b.h * 0.5, Math.cos(a) * r); leaf.rotation.set(0, a, i % 2 ? 0.5 : -0.5, 'YXZ'); g.add(leaf);
      }
      const clapper = group(put(k.mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 8), 'iron'), 0, 0.72), put(k.mesh(new THREE.SphereGeometry(0.13, 12, 10), 'iron', '#aab4c8'), 0, 0.14));
      g.add(clapper);
      return put(g, b.cx, b.y0);
    },
  },

  decor: {
    /** Inside back wall of the ruin, broken along the top. opts: width, height. Origin is its foot, middle. */
    backwall(d, k) {
      const w = num(d.opts, 'width', 5), h = num(d.opts, 'height', 7), r = k.rand((d.seed ?? 1) + 9), g = new THREE.Group();
      const wide = 0.72, spring = num(d.opts, 'spring', 5), sill = num(d.opts, 'sill', 2.9);
      const hole = (x: number, y: number) => y > sill && (y < spring ? Math.abs(x) < wide : Math.abs(x) < wide * Math.sqrt(Math.max(0, 1 - ((y - spring) / 0.95) ** 2)));
      for (let y = 0; y < h; y += 0.4) for (let x = -w / 2; x < w / 2 - 0.12; ) {
        const l = Math.min(0.5 + r() * 0.5, w / 2 - x), v = 0.42 + r() * 0.18, gone = [0.1, 0.5, 0.9].some((t) => hole(x + l * t, y + 0.2));
        x += l;
        if (gone || (y > h - 1.3 && r() < 0.35)) continue;
        g.add(put(k.block(l - 0.025, 0.375, 0.3 + r() * 0.06, r() < 0.2 ? 'granite' : 'plaster', grey(v, 0.05)), x - l / 2, y + 0.2, r() * 0.04));
      }
      return g;
    },
    /** Slim column with a capital. Origin is the foot. */
    column(d, k) {
      const h = num(d.opts, 'height', 2.6), g = group(put(k.mesh(new THREE.CylinderGeometry(0.15, 0.17, h - 0.5, 14), 'plaster', '#f3dcc4'), 0, h / 2));
      for (const [y, w, t] of [[0.08, 0.5, 0.16], [0.22, 0.4, 0.12], [h - 0.09, 0.52, 0.18], [h - 0.24, 0.38, 0.12]] as const) g.add(put(k.block(w, t, w, 'plaster', '#e8ccb0'), 0, y));
      return g;
    },
    /** Pointed arch of cut stones. Origin is the middle of the springing line. opts: width, broken 0 to 1. */
    pointedarch(d, k) {
      const w = num(d.opts, 'width', 2.4) / 2, keep = 1 - num(d.opts, 'broken', 0), g = new THREE.Group(), n = 7;
      for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
        if (s > 0 && i / n > keep) continue;
        const a = ((i + 0.5) / n) * 1.02, x = -s * w * 0.35 + s * w * 1.35 * Math.cos(a), y = w * 1.35 * Math.sin(a);
        g.add(put(k.block(0.24, (w * 1.35 * 1.06) / n, 0.42, 'plaster', i % 2 ? '#f3dcc4' : '#e2c4a8'), x, y, 0, s * a));
      }
      return g;
    },
    /** Scaffold pole with a rope lashing. Origin is the foot. */
    pole(d, k) {
      const h = num(d.opts, 'height', 4), g = group(put(k.mesh(new THREE.CylinderGeometry(0.045, 0.055, h, 8), 'wood', '#d8b890'), 0, h / 2));
      for (const y of [num(d.opts, 'lash', h * 0.5), h - 0.15]) for (let i = 0; i < 3; i++) { const t = k.mesh(new THREE.TorusGeometry(0.06, 0.016, 5, 10), 'cloth', '#d8b884'); t.rotation.x = Math.PI / 2 + 0.2; g.add(put(t, 0, y + i * 0.03)); }
      return g;
    },
    /** Strip of cloth that moves in the wind. Hangs from the origin. opts: length, width, tint. */
    streamer(d, k) {
      const n = 7, len = num(d.opts, 'length', 1.8) / n, w = num(d.opts, 'width', 0.22), tint = typeof d.opts?.tint === 'string' ? d.opts.tint : '#ff9a6a', ph = (d.seed ?? 1) * 1.7, links: THREE.Group[] = [], root = new THREE.Group();
      for (let i = 0; i < n; i++) {
        const wa = (w / 2) * (1 - (i / n) * 0.35), wb = (w / 2) * (1 - ((i + 1) / n) * 0.35), last = i === n - 1;
        const strip = new THREE.ShapeGeometry(new THREE.Shape((last ? [[-wa, 0], [-wb, -len], [0, -len * 0.55], [wb, -len], [wa, 0]] : [[-wa, 0], [-wb, -len], [wb, -len], [wa, 0]]).map(([x, y]) => new THREE.Vector2(x, y))));
        const link = group(k.mesh(strip, 'cloth', tint));
        if (i) { link.position.y = -len; links[i - 1]!.add(link); } else root.add(link);
        links.push(link);
      }
      return k.animate(root, (t) => links.forEach((l, i) => { l.rotation.z = i ? 0.24 * Math.sin(t * 2.3 + ph - i * 0.85) + 0.05 : 0.45 + 0.18 * Math.sin(t * 0.8 + ph); l.rotation.y = 0.16 * Math.sin(t * 1.6 + ph - i * 0.6); }));
    },
    /** Line of little flags. From the origin to opts.dx, opts.dy, sagging by opts.sag. */
    bunting(d, k) {
      const dx = num(d.opts, 'dx', 3), dy = num(d.opts, 'dy', 0), sag = num(d.opts, 'sag', 0.5), g = new THREE.Group(), at = (t: number): [number, number, number] => [dx * t, dy * t - sag * 4 * t * (1 - t), 0];
      g.add(k.tube(Array.from({ length: 11 }, (_, i) => at(i / 10)), 0.012, 'cloth', '#fff0dc'));
      const n = Math.round(Math.hypot(dx, dy) / 0.3), tints = ['#ff8a5c', '#ffd27a', '#7ad0c8', '#fff0dc', '#c49ae0'];
      for (let i = 1; i < n; i++) {
        const [x, y] = at(i / n), f = k.mesh(new THREE.ShapeGeometry(new THREE.Shape([[-0.1, 0], [0, -0.26], [0.1, 0]].map(([u, v]) => new THREE.Vector2(u, v)))), 'cloth', tints[i % 5]);
        f.rotation.y = Math.sin(i * 2.1) * 0.4; g.add(put(f, x, y, 0, Math.sin(i * 1.3) * 0.16));
      }
      return g;
    },
    /** Round window let into the big wall, lit from inside. Sits on the wall's face. */
    rosewindow(d, k) {
      const R = num(d.opts, 'r', 1.1), g = new THREE.Group(), n = 10;
      const wedge = (r0: number, r1: number, a0: number, a1: number): Vec2[] => { const p: Vec2[] = []; for (let j = 0; j <= 4; j++) { const a = a0 + ((a1 - a0) * j) / 4; p.push([Math.cos(a) * r1, Math.sin(a) * r1]); } for (let j = 4; j >= 0; j--) { const a = a0 + ((a1 - a0) * j) / 4; p.push([Math.cos(a) * r0, Math.sin(a) * r0]); } return p; };
      const pane = (pts: Vec2[], i: number) => { const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts.map((q) => new THREE.Vector2(q[0], q[1])))), PANES[i % PANES.length]); m.position.z = 0.012; g.add(m); };
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * TAU + 0.03, a1 = ((i + 1) / n) * TAU - 0.03;
        pane(wedge(R * 0.3, R * 0.62, a0 + 0.04, a1 - 0.04), i); pane(wedge(R * 0.68, R * 0.95, a0, a1), i + 2);
        g.add(put(k.block(R * 0.68, 0.055, 0.07, 'plaster', '#f0d8c0'), Math.cos(a1 + 0.03) * R * 0.62, Math.sin(a1 + 0.03) * R * 0.62, 0.02, a1 + 0.03));
      }
      pane(wedge(0.001, R * 0.24, 0, TAU - 0.001), 1);
      for (const [r, t] of [[1.02, 0.075], [0.65, 0.035], [0.27, 0.04]] as const) g.add(put(k.mesh(new THREE.TorusGeometry(R * r, t, 6, 40), 'plaster', '#f0d8c0'), 0, 0, 0.02));
      g.add(put(k.light('#ffb070', { power: 1, reach: 4, halo: 0 }), 0, 0, 0.4));
      return g;
    },
    /** Moulding that runs across the wall. opts.width. */
    course: (d, k) => group(put(k.block(num(d.opts, 'width', 5), 0.13, 0.12, 'plaster', '#f0d8c0'), 0, 0), put(k.block(num(d.opts, 'width', 5) - 0.08, 0.06, 0.08, 'plaster', '#d8bca0'), 0, -0.09)),
    /** Dove. Sits, or with opts.fly circles the origin. */
    dove(d, k) {
      const body = group(put(k.boulder(0.13, 0.08, 0.07, 'plaster', { seed: 4, tint: '#fffaf0' }), 0, 0.1), put(k.mesh(new THREE.SphereGeometry(0.05, 8, 6), 'plaster', '#fffaf0'), 0.12, 0.18), put(k.mesh(new THREE.ConeGeometry(0.014, 0.05, 5), 'gold'), 0.185, 0.175, 0, -Math.PI / 2), put(k.block(0.16, 0.02, 0.08, 'plaster', '#f0e4e0'), -0.18, 0.09, 0, 0.15));
      if (d.opts?.fly !== true) return body;
      const wings = [1, -1].map((s) => { const w = k.mesh(new THREE.ConeGeometry(0.08, 0.34, 3), 'plaster', '#fffdf6'); w.rotation.x = s * Math.PI / 2; w.position.set(0, 0, s * 0.17); const j = group(w); j.position.y = 0.13; body.add(j); return [j, s] as const; });
      const out = group(body), ph = (d.seed ?? 1) * 2.1, rad = num(d.opts, 'radius', 2.5);
      return k.animate(out, (t) => {
        const a = t * 0.45 + ph;
        body.position.set(Math.cos(a) * rad, Math.sin(a * 2) * 0.35, Math.sin(a) * rad * 0.7);
        body.rotation.y = -a - Math.PI / 2;
        for (const [j, s] of wings) j.rotation.x = s * (0.25 + 0.75 * Math.sin(t * 11 + ph));
      });
    },
    /** Someone's potted seedling, carried this far. opts.tint is the bloom. */
    pottedplant(d, k) {
      const r = k.rand((d.seed ?? 1) + 2), g = group(k.mesh(new THREE.LatheGeometry([[0.001, 0], [0.11, 0], [0.16, 0.24], [0.185, 0.24], [0.185, 0.3], [0.15, 0.3], [0.14, 0.26], [0.001, 0.26]].map(([x, y]) => new THREE.Vector2(x, y)), 14), 'ceramic', typeof d.opts?.pot === 'string' ? d.opts.pot : '#ff9a6a'));
      const tint = typeof d.opts?.tint === 'string' ? d.opts.tint : '#ffd06a';
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + r(), h = 0.3 + r() * 0.35, x = Math.cos(a) * 0.16, z = Math.sin(a) * 0.12;
        g.add(k.tube([[0, 0.26, 0], [x * 0.4, 0.26 + h * 0.6, z * 0.4], [x, 0.26 + h, z]], 0.011, 'leaf', '#b8d878'));
        for (let j = 0; j < 5; j++) { const b = (j / 5) * TAU, q = k.mesh(new THREE.SphereGeometry(0.036, 6, 4), 'cloth', tint); q.scale.z = 0.5; g.add(put(q, x + Math.cos(b) * 0.045, 0.27 + h + Math.sin(b) * 0.045, z + 0.02)); }
        g.add(put(k.mesh(new THREE.SphereGeometry(0.026, 6, 4), 'gold'), x, 0.27 + h, z + 0.04));
        const l = k.mesh(new THREE.SphereGeometry(0.07, 6, 4), 'leaf', '#9cc868'); l.scale.set(1, 0.35, 0.6); g.add(put(l, x * 0.8, 0.3 + h * 0.4, z, a));
      }
      return g;
    },
    /** Blossom tree rooted in the stones. Origin is the foot. */
    blossom(d, k) {
      const r = k.rand((d.seed ?? 1) + 31), g = new THREE.Group(), h = num(d.opts, 'height', 2.6), petals: number[][] = [];
      g.add(k.tube([[0, -0.1, 0], [0.12, h * 0.25, 0], [-0.05, h * 0.5, 0.05], [0.16, h * 0.78, 0]], 0.085, 'bark', '#c8b0a4'));
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + r(), y = h * (0.45 + 0.4 * r()), len = 0.55 + r() * 0.65, x = Math.cos(a) * len, z = Math.sin(a) * len * 0.55, up = 0.2 + r() * 0.5;
        g.add(k.tube([[0.03, y * 0.9, 0], [x * 0.5, y + up * 0.4, z * 0.5], [x, y + up, z]], 0.03, 'bark', '#c8b0a4'));
        for (let j = 0; j < 4; j++) {
          // A loose ball of petals round a darker heart.
          const cx = x + (r() - 0.5) * 0.5, cy = y + up + (r() - 0.3) * 0.32, cz = z + (r() - 0.5) * 0.35, w = 0.2 + r() * 0.1;
          g.add(put(k.boulder(w * 0.7, w * 0.55, w * 0.6, 'cloth', { seed: i * 7 + j, tint: '#e88a9c' }), cx, cy, cz));
          for (let q = 0; q < 34; q++) { const t = r() * TAU, e = Math.sqrt(r()); petals.push([cx + Math.cos(t) * w * e, cy + Math.sin(t) * w * 0.8 * e, cz + w * 0.7 * Math.sqrt(1 - e * e) + 0.02, t + (r() - 0.5) * 1.6, 0.08 + r() * 0.05, 0.075, 0.03]); }
        }
      }
      for (let i = 0; i < 26; i++) petals.push([(r() - 0.5) * 2, 0.02, (r() - 0.5) * 0.7 + 0.2, r() * TAU, 0.07, 0.05, 0.02]);
      g.add(leaves(k, petals, '#ffb4c6', '#fff2ee', 'cloth'));
      return g;
    },
    /** Rays that fan out behind the bell. Origin is their centre. */
    glory(d, k) {
      const g = new THREE.Group(), n = 18;
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU, long = i % 2 ? 0.55 : 0.95; g.add(put(k.mesh(new THREE.ConeGeometry(0.075, long, 4), 'gold', '#ffe6b0'), Math.cos(a) * (0.75 + long / 2), Math.sin(a) * (0.75 + long / 2), 0, a - Math.PI / 2)); }
      const hoop = k.mesh(new THREE.TorusGeometry(0.72, 0.06, 8, 36), 'gold', '#ffe6b0');
      g.add(hoop, k.light(typeof d.opts?.tint === 'string' ? d.opts.tint : '#ffc070', { power: 1.6, reach: 6, halo: num(d.opts, 'halo', 5) }));
      return g;
    },
    glowstone: (d, k) => k.light(typeof d.opts?.tint === 'string' ? d.opts.tint : '#ffb060', { power: num(d.opts, 'power', 1), reach: num(d.opts, 'reach', 4), halo: num(d.opts, 'halo', 1.4) }),
    /** Bell rope with a woven grip. Hangs from the origin. */
    bellrope(d, k) {
      const len = num(d.opts, 'length', 4), pts: [number, number, number][] = [];
      for (let i = 0; i <= 6; i++) pts.push([Math.sin(i * 0.8) * 0.05, (-i / 6) * len, 0]);
      const g = group(k.tube(pts, 0.022, 'cloth', '#e0c090'));
      g.add(put(k.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 8), 'cloth', '#d8564a'), pts[5]![0], -len * 0.86));
      for (let i = 0; i < 4; i++) g.add(put(k.mesh(new THREE.CylinderGeometry(0.053, 0.053, 0.06, 8), 'cloth', '#fff0dc'), pts[5]![0], -len * 0.86 - 0.27 + i * 0.18));
      return g;
    },
  },
};
