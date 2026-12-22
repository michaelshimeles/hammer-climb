import * as THREE from 'three';
import type { Piece, Vec2 } from '../../../shared/types.ts';
import type { ArtKit, LookModule, MaterialName } from '../kit.ts';

// Small helpers shared by the first three stretches.

export type P3 = [number, number, number];
export const group = (...o: THREE.Object3D[]) => { const g = new THREE.Group(); if (o.length) g.add(...o); return g; };
export const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, rz = 0, ry = 0, rx = 0): T => { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o; };
const mid = (a: Vec2, b: Vec2): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export const box2 = (pts: readonly Vec2[]) => {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
};

/** Left and right edge of an outline at a height. */
export function spanAt(pts: readonly Vec2[], y: number): [number, number] {
  let a = Infinity, b = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!, q = pts[(i + 1) % pts.length]!;
    if ((p[1] - y) * (q[1] - y) > 0) continue;
    for (const x of Math.abs(p[1] - q[1]) < 1e-6 ? [p[0], q[0]] : [p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0])]) { a = Math.min(a, x); b = Math.max(b, x); }
  }
  return [a, b];
}

/** Multiplies vertex colour by a function of position. */
export function shade<T extends THREE.Mesh>(m: T, f: (x: number, y: number, z: number) => number | THREE.Color): T {
  const p = m.geometry.getAttribute('position'), c = m.geometry.getAttribute('color');
  for (let i = 0; i < p.count; i++) {
    const k = f(p.getX(i), p.getY(i), p.getZ(i));
    if (typeof k === 'number') c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
    else c.setXYZ(i, c.getX(i) * k.r, c.getY(i) * k.g, c.getZ(i) * k.b);
  }
  return m;
}

/**
 * Turns an outline into something round, like a pot or a can. At z = 0 its
 * silhouette is the outline exactly, as long as each height has one span.
 */
export function revolve(k: ArtKit, pts: readonly Vec2[], material: MaterialName, o: { tint?: string; squash?: number; seg?: number } = {}): THREE.Mesh {
  const { squash = 1, seg = 22 } = o, { y0, y1 } = box2(pts);
  const ys = [...new Set(pts.map((p) => p[1]))].sort((a, b) => a - b).filter((y, i, all) => i === 0 || y - all[i - 1]! > 0.012);
  if (ys.at(-1)! < y1) ys.push(y1);
  const pos: number[] = [], rings = ys.map((y) => {
    const [a, b] = spanAt(pts, Math.min(y1 - 1e-4, Math.max(y0 + 1e-4, y))), c = (a + b) / 2, r = (b - a) / 2;
    return Array.from({ length: seg }, (_, i): P3 => { const t = (i / seg) * Math.PI * 2; return [c + Math.cos(t) * r, y, Math.sin(t) * r * squash]; });
  });
  const tri = (a: P3, b: P3, c: P3) => pos.push(...a, ...b, ...c);
  for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < seg; i++) {
    const n = (i + 1) % seg, a = rings[j]![i]!, b = rings[j]![n]!, c = rings[j + 1]![n]!, d = rings[j + 1]![i]!;
    tri(a, d, c); tri(a, c, b);
  }
  for (const [ring, up] of [[rings[0]!, false], [rings.at(-1)!, true]] as const) {
    const c: P3 = [(ring[0]![0] + ring[seg / 2]![0]) / 2, ring[0]![1], 0];
    for (let i = 0; i < seg; i++) { const a = ring[i]!, b = ring[(i + 1) % seg]!; if (up) tri(c, b, a); else tri(c, a, b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  smooth(g, 0.75);
  return k.mesh(g, material, o.tint);
}

/** Averages normals across edges flatter than the limit, so round things look round and rims stay crisp. */
export function smooth(g: THREE.BufferGeometry, limit: number) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), at = new Map<string, number[]>(), out = new Float32Array(p.count * 3);
  const key = (i: number) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
  for (let i = 0; i < p.count; i++) { const s = key(i), l = at.get(s); if (l) l.push(i); else at.set(s, [i]); }
  for (let i = 0; i < p.count; i++) {
    let x = 0, y = 0, z = 0;
    for (const j of at.get(key(i))!) if (n.getX(i) * n.getX(j) + n.getY(i) * n.getY(j) + n.getZ(i) * n.getZ(j) > limit) { x += n.getX(j); y += n.getY(j); z += n.getZ(j); }
    const l = Math.hypot(x, y, z) || 1;
    out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
}

/** Round bar that can taper. */
export function rod(k: ArtKit, a: P3, b: P3, ra: number, rb: number, material: MaterialName, tint?: string, seg = 10): THREE.Mesh {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
  const m = k.mesh(new THREE.CylinderGeometry(rb, ra, len, seg, 1), material, tint);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return m;
}

/** Ends and end widths of a piece made with `bar`. */
export function barOf(p: Piece) {
  const [a, b, c, d] = p.pts as [Vec2, Vec2, Vec2, Vec2], s = mid(a, d), e = mid(b, c);
  return { s, e, t1: Math.hypot(a[0] - d[0], a[1] - d[1]), t2: Math.hypot(b[0] - c[0], b[1] - c[1]), len: Math.hypot(e[0] - s[0], e[1] - s[1]), a: Math.atan2(e[1] - s[1], e[0] - s[0]) };
}
/** A hoop that faces the camera. */
export const hoop = (k: ArtKit, r: number, tube: number, material: MaterialName, tint?: string, seg = 26) => k.mesh(new THREE.TorusGeometry(r, tube, 7, seg), material, tint);
/** Thin plate that sits just in front of or behind the play plane. */
export const plate = (k: ArtKit, pts: Vec2[], z: number, depth: number, material: MaterialName, tint?: string) => put(k.extrude(pts, material, { depth, bevel: 0.008, tint }), 0, 0, z);

const WOOD = ['#d8c3a0', '#c9b18c', '#e2cfae', '#bfa57f', '#d0b490'];
export const woodTint = (r: () => number) => WOOD[Math.floor(r() * WOOD.length)]!;
const CAN = '#d9553a';

/** Loose leaves facing the light, as one mesh. Each entry is x, y, z, angle, length, width. */
export function leaves(k: ArtKit, list: number[][], tint: string, dark = tint, material: MaterialName = 'leaf'): THREE.Mesh {
  const pos: number[] = [], nor: number[] = [];
  for (const [x = 0, y = 0, z = 0, a = 0, len = 0.1, w = 0.05, tip = 0] of list) {
    const c = Math.cos(a), s = Math.sin(a), hx = x + c * len * 0.45, hy = y + s * len * 0.45, ex = x + c * len, ey = y + s * len;
    const l: P3 = [hx - s * w * 0.5, hy + c * w * 0.5, z + tip * 0.45 + 0.015], r: P3 = [hx + s * w * 0.5, hy - c * w * 0.5, z + tip * 0.45 + 0.015];
    pos.push(x, y, z, ...r, ex, ey, z + tip, x, y, z, ex, ey, z + tip, ...l);
    for (let i = 0; i < 6; i++) nor.push(i < 3 ? 0.15 : -0.15, 0.62, 0.77);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const m = k.mesh(g, material, tint), a = new THREE.Color(1, 1, 1), b = new THREE.Color(dark), t = new THREE.Color(tint);
  b.setRGB(b.r / Math.max(0.02, t.r), b.g / Math.max(0.02, t.g), b.b / Math.max(0.02, t.b));
  const n = list.length;
  let i = 0;
  const col = m.geometry.getAttribute('color');
  for (let j = 0; j < n; j++) { const f = ((j * 7919) % 97) / 97, c = a.clone().lerp(b, f); for (let q = 0; q < 6 && i < col.count; q++, i++) col.setXYZ(i, col.getX(i) * c.r, col.getY(i) * c.g, col.getZ(i) * c.b); }
  return m;
}

/** Terracotta pot from its outline, with a rim line and dry soil on top. */
function terracotta(p: Piece, k: ArtKit) {
  const r = k.rand((p.seed ?? 1) + 5), b = box2(p.pts), tint = ['#d9825a', '#c9714b', '#e09268', '#c47a58'][Math.floor(r() * 4)]!;
  const body = revolve(k, p.pts, 'plaster', { tint, squash: Math.min(1, (p.depth ?? b.w) / b.w), seg: 24 });
  // Lime bloom and damp, heavier toward the foot.
  shade(body, (x, y, z) => 0.8 + 0.24 * Math.min(1, (y - b.y0) / b.h) + 0.07 * Math.sin(x * 9 + z * 7 + y * 3));
  const [x0, x1] = spanAt(p.pts, b.y1 - 0.01), w = (x1 - x0) / 2 - 0.035;
  const soil = put(k.mesh(new THREE.CylinderGeometry(w, w, 0.02, 18), 'soil', '#a08a78'), (x0 + x1) / 2, b.y1 - 0.004, 0);
  soil.scale.z = Math.min(1, (p.depth ?? b.w) / b.w);
  return group(body, soil);
}

/** Dark layered cliff. */
function quarry(p: Piece, k: ArtKit) {
  return k.extrude(p.pts, 'slate', { depth: p.depth ?? 5, crag: 1, seed: p.seed, tint: '#d9c4b0', cover: 'moss', coverAmount: 0.45 });
}

export const looks: LookModule = {
  pieces: {
    terracotta,
    quarry,
    'garden-bed': (p, k) => k.extrude(p.pts, 'soil', { depth: 6.4, bevel: 0.5, crag: 0.22, seed: p.seed, tint: '#c7ab90', cover: 'moss', coverAmount: 0.62 }),
    terrace: (p, k) => k.extrude(p.pts, 'sandstone', { depth: p.depth ?? 5, crag: 0.85, seed: p.seed, tint: '#f0e2cf', cover: 'moss', coverAmount: 0.4 }),

    compost(p, k) {
      const r = k.rand(p.seed ?? 1), b = box2(p.pts), out = group(k.extrude(p.pts, 'soil', { depth: p.depth ?? 2.4, crag: 0.7, bevel: 0.32, seed: p.seed, tint: '#b99a78', cover: 'moss', coverAmount: 0.35 }));
      const scraps: number[][] = [], straw: number[][] = [];
      for (let i = 0; i < 110; i++) {
        const x = b.x0 + 0.25 + r() * (b.w - 0.5), top = spanTop(p.pts, x), z = 0.12 + r() * 0.55, y = top - z * (0.5 + r() * 0.9) - r() * 0.12;
        (i % 3 ? straw : scraps).push(i % 3 ? [x, y, z, (r() - 0.5) * 2.6, 0.12 + r() * 0.16, 0.014, 0.03] : [x, y, z, r() * 6.3, 0.07 + r() * 0.07, 0.05, 0.05]);
      }
      out.add(leaves(k, scraps, '#b9803c', '#6c7d34'), leaves(k, straw, '#f0d490', '#c09858'));
      // Rotten boards that once held it in, set back from the play plane.
      for (let i = 0; i < 3; i++) out.add(put(k.block(b.w * (0.92 - i * 0.05), 0.2, 0.05, 'wood', woodTint(r)), b.cx + (r() - 0.5) * 0.1, 0.12 + i * 0.24, -1.15, (r() - 0.5) * 0.05));
      for (const x of [b.x0 + 0.12, b.x1 - 0.1]) out.add(put(k.block(0.11, 0.98 + r() * 0.2, 0.11, 'darkwood', '#c4ab8c'), x, 0.42, -1.05, (r() - 0.5) * 0.12));
      // The handle of a fork left standing in it, well behind the player.
      out.add(rod(k, [b.cx + 0.5, 0.5, -0.9], [b.cx + 0.85, 1.72, -1.0], 0.022, 0.02, 'wood', '#e6cfa6'), rod(k, [b.cx + 0.77, 1.74, -1.0], [b.cx + 0.95, 1.69, -1.0], 0.022, 0.022, 'wood', '#e6cfa6'));
      return out;
    },

    'garden-stump'(p, k) {
      const b = box2(p.pts), body = revolve(k, p.pts, 'bark', { tint: '#e6d2ba', squash: 0.9, seg: 14 }), [x0, x1] = spanAt(p.pts, b.y1 - 0.06), r = (x1 - x0) / 2;
      const out = group(body);
      for (const f of [0.9, 0.62, 0.34]) { const t = put(k.mesh(new THREE.CylinderGeometry(r * f, r * f, 0.012, 14), 'wood', f > 0.7 ? '#f0dcb4' : f > 0.5 ? '#d9b988' : '#f2e0bc'), (x0 + x1) / 2, b.y1 - 0.045 + (1 - f) * 0.02, 0); out.add(t); }
      return out;
    },

    'fruit-trunk'(p, k) {
      const b = box2(p.pts), r = k.rand(p.seed ?? 1), out = group(k.extrude(p.pts, 'bark', { depth: 0.62, crag: 0.55, bevel: 0.17, seed: p.seed, tint: '#e4d3c0' }));
      // Roots splay behind and in front, below the bed's surface at the play plane.
      for (const [dx, z] of [[-0.55, 0.35], [0.5, 0.42], [-0.45, -0.5], [0.62, -0.45], [0.05, 0.62]] as const) out.add(k.tube([[b.cx + dx * 0.25, 0.22, z * 0.3], [b.cx + dx * 0.65, 0.05, z * 0.7], [b.cx + dx * 1.15, -0.08, z * 1.1]], 0.06, 'bark', '#d9c6b0'));
      // The rest of the crown, dead, all behind the solid limbs.
      const limb = (from: P3, to: P3, rad: number, deep: number) => {
        const m: P3 = [(from[0] + to[0]) / 2 + (r() - 0.5) * 0.2, (from[1] + to[1]) / 2 + 0.1, (from[2] + to[2]) / 2];
        out.add(k.tube([from, m, to], rad, 'bark', '#cdb9a4'));
        if (deep) for (let i = 0; i < 3; i++) { const s = i === 0 ? m : to; limb(s, [s[0] + (r() - 0.4) * 0.8 * Math.sign(to[0] - from[0] || 1), s[1] + 0.2 + r() * 0.45, s[2] - 0.1 - r() * 0.35], rad * 0.55, deep - 1); }
      };
      limb([b.cx, 1.5, -0.18], [b.cx - 0.75, 2.75, -0.95], 0.075, 2);
      limb([b.cx, 1.75, -0.18], [b.cx + 0.6, 2.95, -1.05], 0.08, 2);
      limb([b.cx, 1.9, -0.2], [b.cx - 0.05, 3.2, -1.3], 0.075, 2);
      return out;
    },

    'fruit-branch'(p, k) {
      const { s, e, t1, t2, a } = barOf(p), r = k.rand((p.seed ?? 1) + 9), out = group(rod(k, [s[0], s[1], 0], [e[0], e[1], 0], t1 / 2, t2 / 2, 'bark', '#eadac6', 9));
      const at = (t: number): P3 => [s[0] + (e[0] - s[0]) * t, s[1] + (e[1] - s[1]) * t, 0];
      out.add(put(k.mesh(new THREE.SphereGeometry(t1 * 0.62, 7, 5), 'bark', '#d6c2ac'), ...at(0.06)), put(k.mesh(new THREE.SphereGeometry(t2 * 0.5, 7, 5), 'wood', '#f0dcb8'), ...at(0.995)));
      for (let i = 0; i < 3; i++) {
        const q = at(0.35 + i * 0.22), way = a + (r() - 0.5) * 1.6;
        out.add(k.tube([[q[0], q[1], -0.03], [q[0] + Math.cos(way) * 0.16, q[1] + Math.sin(way) * 0.16 + 0.05, -0.2], [q[0] + Math.cos(way) * 0.34, q[1] + Math.sin(way) * 0.3 + 0.12, -0.42 - r() * 0.2]], 0.018, 'bark', '#d6c2ac'));
      }
      return out;
    },

    'barrow-tray'(p, k) {
      const tint = '#5f9a86', d = p.depth ?? 1.1, b = box2(p.pts), body = k.extrude(p.pts, 'paint', { depth: d, bevel: 0.035, seed: p.seed, tint });
      shade(body, (x, y) => (Math.sin(x * 7.3 + 1) * Math.sin(y * 9.1 + x * 3) > 0.52 ? 0.6 : 1));
      const z = k.frontOf(body), out = group(body);
      // Far side of the tray, so it reads as something you sit in.
      out.add(plate(k, [[b.x0 + 0.03, b.y1 - 0.06], [b.x0 + 0.42, 3.5], [b.x1 - 0.42, 3.4], [b.x1 - 0.02, b.y1 - 0.01]], -d + z + 0.02, 0.05, 'paint', '#4d8371'));
      const rim: P3[] = p.pts.filter((q) => q[1] > 3.7).map((q): P3 => [q[0], q[1], 0]).sort((m, n) => m[0] - n[0]);
      out.add(k.tube(rim.map((q): P3 => [q[0], q[1] - 0.03, z - 0.01]), 0.022, 'iron'));
      for (const x of [b.x0 + 0.55, b.cx, b.x1 - 0.6]) out.add(put(k.mesh(new THREE.SphereGeometry(0.022, 7, 5), 'iron'), x, 3.62, z));
      return out;
    },
    'barrow-handle'(p, k) {
      const { s, e, t1, t2 } = barOf(p), out = group(rod(k, [s[0], s[1], 0], [e[0], e[1], 0], t1 / 2, t2 / 2, 'wood', '#dcc096'));
      const g = (t: number): P3 => [s[0] + (e[0] - s[0]) * t, s[1] + (e[1] - s[1]) * t, 0];
      out.add(rod(k, g(0.76), g(1), t2 / 2 + 0.004, t2 / 2 + 0.006, 'cloth', '#6b5a4c'));
      out.add(rod(k, [s[0] + 0.1, s[1], -0.78], [e[0], e[1], -0.78], t1 / 2, t2 / 2, 'wood', '#c9ab80'));
      return out;
    },
    'barrow-wheel'(p, k) {
      const b = box2(p.pts), r = b.w / 2, out = group(put(hoop(k, r - 0.055, 0.055, 'cloth', '#5a5048', 28), b.cx, b.cy, 0), put(hoop(k, r - 0.12, 0.018, 'iron'), b.cx, b.cy, 0));
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.2; out.add(rod(k, [b.cx, b.cy, 0], [b.cx + Math.cos(a) * (r - 0.11), b.cy + Math.sin(a) * (r - 0.11), 0], 0.012, 0.012, 'iron')); }
      const hub = put(k.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.26, 10), 'rust'), b.cx, b.cy, 0, 0, 0, Math.PI / 2);
      out.add(hub);
      return out;
    },

    'shed-roof'(p, k) {
      const { s, e, a, len } = barOf(p), r = k.rand((p.seed ?? 1) + 2), body = k.extrude(p.pts, 'darkwood', { depth: 3.7, bevel: 0.03, seed: p.seed, tint: '#d2b696', cover: 'moss', coverAmount: 0 }), z = k.frontOf(body), out = group(body);
      // Shingle ends along the eave, inside the outline.
      const n = Math.round(len / 0.27);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, x = s[0] + (e[0] - s[0]) * t, y = s[1] + (e[1] - s[1]) * t, v = 0.82 + r() * 0.34;
        out.add(put(k.block(0.25, 0.15 + r() * 0.03, 0.03, 'wood', `#${new THREE.Color('#c9a98a').multiplyScalar(v).getHexString()}`), x, y - 0.004 + r() * 0.01, z + 0.004 + r() * 0.012, a + (r() - 0.5) * 0.05));
      }
      return out;
    },

    'can-body'(p, k) {
      const b = box2(p.pts), body = revolve(k, p.pts, 'paint', { tint: CAN, squash: 0.86, seg: 30 }), out = group();
      shade(body, (x, y, z) => { const chip = Math.sin(x * 5.1 + z * 4) * Math.sin(y * 6.7 - z * 3) + 0.35 * Math.sin(x * 17 + y * 13); return chip > 1.02 ? new THREE.Color('#6b4a3c') : y < b.y0 + 0.12 ? 0.72 : 1; });
      out.add(body);
      for (const y of [b.y0 + 0.16, b.y0 + 0.62, b.y1 - 0.2]) {
        const [x0, x1] = spanAt(p.pts, y), rr = (x1 - x0) / 2, h = put(k.mesh(new THREE.TorusGeometry(rr - 0.012, 0.022, 7, 34), 'paint', '#b9412b'), (x0 + x1) / 2, y, 0, 0, 0, Math.PI / 2);
        h.scale.y = 0.86;
        out.add(h);
      }
      // Half lid, and a carrying handle folded away behind.
      const [x0, x1] = spanAt(p.pts, b.y1 - 0.08), cx = (x0 + x1) / 2, rr = (x1 - x0) / 2;
      out.add(k.tube([[cx - rr * 0.8, b.y1 - 0.12, -0.35], [cx - rr * 0.72, b.y1 + 0.42, -0.75], [cx, b.y1 + 0.66, -0.92], [cx + rr * 0.72, b.y1 + 0.4, -0.75], [cx + rr * 0.8, b.y1 - 0.12, -0.35]], 0.045, 'paint', CAN));
      out.add(k.tube([[cx - rr * 0.36, b.y1 + 0.585, -0.86], [cx, b.y1 + 0.665, -0.92], [cx + rr * 0.36, b.y1 + 0.575, -0.86]], 0.066, 'wood', '#e6cfa6'));
      // Painted sunflower, faded.
      const [f0, f1] = spanAt(p.pts, b.y0 + 0.84), f = put(new THREE.Group(), cx - 0.02, b.y0 + 0.86, ((f1 - f0) / 2) * 0.86 + 0.012);
      for (let i = 0; i < 11; i++) { const a = (i / 11) * Math.PI * 2, petal = k.mesh(new THREE.CircleGeometry(0.075, 7), 'plaster', '#ffd36a'); petal.scale.set(1.35, 0.62, 1); f.add(put(petal, Math.cos(a) * 0.17, Math.sin(a) * 0.17, -0.0135 * Math.abs(Math.cos(a)) - 0.01, a)); }
      f.add(k.mesh(new THREE.CircleGeometry(0.1, 14), 'soil', '#d8a070'));
      out.add(f);
      return out;
    },
    'can-spout'(p, k) {
      const { s, e, t1, t2 } = barOf(p);
      return group(rod(k, [s[0], s[1], 0], [e[0], e[1], 0], t1 / 2, t2 / 2, 'paint', CAN, 14), rod(k, [8.75, 6.35, -0.22], [9.75, 6.44, -0.06], 0.022, 0.022, 'iron'));
    },
    'can-rose'(p, k) {
      // Four corners: two on the narrow end, two on the wide one.
      const [a, b, c, d] = p.pts as [Vec2, Vec2, Vec2, Vec2], s = mid(a, b), e = mid(c, d), w1 = Math.hypot(a[0] - b[0], a[1] - b[1]) / 2, w2 = Math.hypot(c[0] - d[0], c[1] - d[1]) / 2;
      const out = group(rod(k, [s[0], s[1], 0], [e[0], e[1], 0], w1, w2, 'brass', undefined, 20)), ang = Math.atan2(e[1] - s[1], e[0] - s[0]);
      for (let i = 0; i < 13; i++) { const t = (i / 13) * Math.PI * 2, q = i % 2 ? 0.62 : 0.3, hole = k.mesh(new THREE.SphereGeometry(0.018, 5, 4), 'iron', '#3a3530'); out.add(put(hole, e[0] - Math.sin(ang) * Math.cos(t) * w2 * q, e[1] + Math.cos(ang) * Math.cos(t) * w2 * q, Math.sin(t) * w2 * q)); }
      return out;
    },
  },

  decor: {
    /** Tall crooked shed behind the play plane. Its roof is the solid `shed-roof`. Placed at 0, 0. */
    shed(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1), x0 = 7.55, x1 = 10.62, top = (x: number) => 5.13 - (x - 7.3) * 0.101, n = 12, w = (x1 - x0) / n;
      for (let i = 0; i < n; i++) {
        const x = x0 + (i + 0.5) * w, h = top(x) - 0.02, short = i === 8 ? 0.55 : 0, v = 0.86 + r() * 0.24;
        out.add(put(k.block(w - 0.018, h - short, 0.06, 'paint', `#${new THREE.Color('#7fa7a8').multiplyScalar(v).getHexString()}`), x, (h + short) / 2, -1.12 - r() * 0.02, (r() - 0.5) * 0.008));
      }
      for (const x of [x0, x1]) out.add(put(k.block(0.14, top(x), 0.14, 'wood', '#e6d3b0'), x, top(x) / 2, -1.09), put(k.block(0.06, top(x), 2.3, 'paint', '#6b9293'), x, top(x) / 2, -2.25));
      out.add(put(k.block(3.2, 0.12, 0.05, 'wood', '#e6d3b0'), 9.08, 2.62, -1.07, 0.015), put(k.block(3, 5, 0.1, 'darkwood', '#8a7564'), 9.08, 2.5, -3.4));
      // Lit loft window, with a plant still on the sill.
      const win = put(new THREE.Group(), 9.75, 3.85, -1.05, -0.03);
      win.add(put(k.block(0.98, 0.98, 0.03, 'darkwood', '#ffcf8a'), 0, 0, -0.02));
      for (const x of [-0.5, 0, 0.5]) win.add(put(k.block(x ? 0.09 : 0.04, 1.06, 0.07, 'wood', '#f2e4c8'), x, 0, 0.02));
      for (const y of [-0.5, 0, 0.5]) win.add(put(k.block(1.06, y ? 0.09 : 0.04, 0.07, 'wood', '#f2e4c8'), 0, y, 0.02));
      win.add(put(k.light('#ffb45e', { power: 1.3, reach: 4, halo: 1.5, flicker: true }), 0, -0.05, 0.1), put(k.block(1.2, 0.05, 0.2, 'wood', '#e6d3b0'), 0, -0.56, 0.1));
      const sill: number[][] = [];
      for (let i = 0; i < 26; i++) sill.push([-0.28 + (r() - 0.5) * 0.12, -0.36, 0.14, Math.PI / 2 + (r() - 0.5) * 2.6, 0.16 + r() * 0.14, 0.05, (r() - 0.3) * 0.12]);
      win.add(put(k.mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.15, 12), 'plaster', '#d9825a'), -0.28, -0.46, 0.13), leaves(k, sill, '#a9c268', '#6d8a3e'));
      out.add(win);
      // Door, ajar, half hidden by the boulders.
      const door = put(new THREE.Group(), 8.05, 0.95, -1.02);
      for (let i = 0; i < 4; i++) door.add(put(k.block(0.2, 1.86, 0.05, 'wood', woodTint(r)), -0.33 + i * 0.215, 0, 0));
      door.add(put(k.block(0.84, 0.12, 0.04, 'wood', '#cdb48e'), 0, 0.6, 0.04), put(k.block(0.84, 0.12, 0.04, 'wood', '#cdb48e'), 0, -0.6, 0.04), put(k.block(1.24, 0.1, 0.035, 'wood', '#cdb48e'), 0, 0, 0.045, 0.95), put(k.mesh(new THREE.SphereGeometry(0.035, 8, 6), 'brass'), 0.3, 0, 0.07));
      out.add(door);
      // Tools nobody put back.
      out.add(rod(k, [8.86, 3.1, -1.02], [8.8, 4.65, -1.02], 0.02, 0.02, 'wood', '#e6cfa6'), put(k.block(0.24, 0.3, 0.02, 'iron'), 8.87, 2.98, -1.02), rod(k, [8.3, 2.9, -1.02], [8.36, 4.5, -1.02], 0.02, 0.02, 'wood', '#e6cfa6'));
      for (let i = -2; i <= 2; i++) out.add(rod(k, [8.29 + i * 0.06, 2.92, -1.02], [8.28 + i * 0.075, 2.62, -0.99], 0.01, 0.008, 'iron', undefined, 5));
      return out;
    },

    /** Scarecrow in an unfinished scarf, needles still in it. */
    scarecrow(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1), straw: number[][] = [];
      out.add(rod(k, [0, -0.1, 0], [0.04, 1.75, 0], 0.035, 0.03, 'wood', '#cbb088'), rod(k, [-0.72, 1.22, 0], [0.74, 1.36, 0], 0.03, 0.028, 'wood', '#cbb088'));
      out.add(put(k.extrude([[-0.3, 0.55], [0.3, 0.52], [0.27, 1.0], [0.34, 1.42], [-0.3, 1.38], [-0.26, 1]], 'cloth', { depth: 0.3, bevel: 0.09, crag: 0.5, tint: '#7f8fa8' }), 0, 0, 0));
      for (const s of [-1, 1]) out.add(k.tube([[s * 0.26, 1.3, 0], [s * 0.48, 1.24 + s * 0.05, 0.02], [s * 0.66, 1.2 + s * 0.06, 0]], 0.075, 'cloth', '#73839c'));
      out.add(put(k.boulder(0.19, 0.2, 0.18, 'cloth', { seed: 4, tint: '#e4cc98' }), 0.05, 1.62, 0.02), put(k.mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.02, 16), 'cloth', '#d8b46c'), 0.05, 1.77, 0, 0.1), put(k.mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.17, 14), 'cloth', '#cfa858'), 0.045, 1.86, 0, 0.1));
      for (const x of [-0.06, 0.08]) out.add(put(k.mesh(new THREE.SphereGeometry(0.02, 6, 5), 'iron', '#30302e'), 0.05 + x, 1.65, 0.19));
      out.add(put(k.mesh(new THREE.TorusGeometry(0.17, 0.055, 7, 16), 'cloth', '#c9503c'), 0.03, 1.45, 0.02, 0, 0, Math.PI / 2 - 0.15));
      for (let i = 0; i < 6; i++) out.add(put(k.block(0.17, 0.115, 0.04, 'cloth', i % 2 ? '#c9503c' : '#efdcb8'), 0.16 + i * 0.008, 1.33 - i * 0.112, 0.19 - i * 0.006, 0.05));
      for (const s of [-1, 1]) out.add(rod(k, [0.2, 0.66, 0.2], [0.2 + s * 0.2, 0.8, 0.2], 0.008, 0.005, 'wood', '#f0dcb8', 5));
      for (let i = 0; i < 40; i++) { const s = i % 2 ? 1 : -1; straw.push([s * (0.66 + r() * 0.05), 1.2 + s * 0.06 + (r() - 0.5) * 0.08, (r() - 0.5) * 0.08, (s > 0 ? 0 : Math.PI) + (r() - 0.5) * 1.6, 0.12 + r() * 0.1, 0.014, 0.03]); }
      out.add(leaves(k, straw, '#f0d490', '#c09858'));
      return out;
    },

    /** Wigwam of bean poles with dry vines on it. */
    beanpoles(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1), list: number[][] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3, x = Math.cos(a) * 0.62, z = Math.sin(a) * 0.42, tx = -x * 0.22, tz = -z * 0.22;
        out.add(rod(k, [x, -0.05, z], [tx, 2.5, tz], 0.018, 0.013, 'wood', '#dcc29a', 6));
        const v: P3[] = [];
        for (let j = 0; j <= 12; j++) { const t = j / 13, b = t * 16 + i; v.push([x + (tx - x) * t + Math.cos(b) * 0.035, t * 2.3, z + (tz - z) * t + Math.sin(b) * 0.035]); if (r() < 0.75) for (let q = 0; q < 3; q++) list.push([...v.at(-1)!, (r() - 0.5) * 4 - 0.6, 0.12 + r() * 0.08, 0.1, 0.04]); }
        out.add(k.tube(v, 0.008, 'bark', '#b89c74'));
      }
      out.add(leaves(k, list, '#c9a354', '#7d8c3e'), put(k.mesh(new THREE.TorusGeometry(0.075, 0.018, 5, 12), 'cloth', '#c2a878'), 0, 2.08, 0, 0, 0, Math.PI / 2));
      return out;
    },

    /** Row of cabbages, some bolted. */
    cabbages(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1), n = typeof d.opts?.count === 'number' ? d.opts.count : 5, list: number[][] = [];
      for (let i = 0; i < n; i++) {
        const x = i * 0.46 + (r() - 0.5) * 0.1, s = 0.75 + r() * 0.45, z = (r() - 0.5) * 0.12;
        out.add(put(k.boulder(0.09 * s, 0.085 * s, 0.09 * s, 'leaf', { seed: i + 2, tint: '#b8cf8c' }), x, 0.09 * s, z));
        for (let j = 0; j < 13; j++) { const a = (j / 13) * Math.PI * 2 + r() * 0.3, fx = Math.cos(a), fz = Math.sin(a), q = j % 2 ? 0.05 : 0.02; list.push([x + fx * q, 0.03, z + fz * q, fx >= 0 ? 0.35 + r() * 0.7 : Math.PI - 0.35 - r() * 0.7, (0.16 + r() * 0.06) * s, 0.15 * s, fz * 0.13]); }
      }
      out.add(leaves(k, list, '#a5c088', '#6f9a78'));
      return out;
    },

    /** Reeds and bulrushes for the water's edge. */
    'pond-reeds'(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1), w = typeof d.opts?.width === 'number' ? d.opts.width : 1.6, list: number[][] = [];
      for (let i = 0; i < w * 30; i++) {
        const x = (r() - 0.5) * w, z = (r() - 0.5) * 0.7, h = 0.7 + r() * 0.9, a = Math.PI / 2 + (r() - 0.5) * 0.4;
        list.push([x, -0.1, z, a, h, 0.035, 0.05]);
        if (i % 6 === 0) { const e: P3 = [x + Math.cos(a) * h * 1.1, h * 1.12, z]; out.add(rod(k, [x, 0, z], e, 0.009, 0.007, 'bark', '#c8b080', 5), put(k.mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 8), 'darkwood', '#b98a5c'), e[0], e[1], e[2], a - Math.PI / 2)); }
      }
      out.add(leaves(k, list, '#b0b863', '#7a8a45'));
      return out;
    },

    /** Lily pads. Origin sits on the water. */
    lilies(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1);
      for (let i = 0; i < 11; i++) {
        const q = 0.13 + r() * 0.17, pad = put(k.mesh(new THREE.CylinderGeometry(q, q, 0.012, 14, 1, false, 0.3, Math.PI * 2 - 0.45), 'leaf', ['#8fb060', '#7a9c56', '#a8bf6a'][i % 3]), (r() - 0.5) * 2.8, 0.01, (r() - 0.5) * 1.6, 0, r() * 6);
        out.add(pad);
        if (i % 4 === 1) for (let j = 0; j < 8; j++) { const a = (j / 8) * Math.PI * 2, petal = k.mesh(new THREE.ConeGeometry(0.035, 0.14, 4), 'cloth', '#ffe3e0'); out.add(put(petal, pad.position.x + Math.cos(a) * 0.05, 0.08, pad.position.z + Math.sin(a) * 0.05, -Math.cos(a) * 0.7, 0, Math.sin(a) * 0.7)); }
      }
      return out;
    },

    /** Rowing boat that was going to be finished one day. Half its planks are missing. */
    'half-boat'(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1), at = (t: number, up: number, side: number): P3 => { const b = Math.sin(Math.PI * (0.12 + t * 0.76)) ** 0.7; return [(t - 0.5) * 3.1, 0.12 + up * 0.62 + (t - 0.5) ** 2 * 0.7, side * b * (0.3 + 0.34 * up)]; };
      for (let i = 0; i <= 8; i++) { const t = i / 8, rib: P3[] = []; for (let j = -4; j <= 4; j++) rib.push(at(t, Math.abs(j) / 4, Math.sign(j) * Math.min(1, Math.abs(j) / 1.4))); out.add(k.tube(rib, 0.024, 'wood', '#d8bf98')); }
      for (const side of [-1, 1]) for (let j = 0; j < 5; j++) {
        if (side > 0 && j === 3) continue;
        const from = side > 0 && j === 2 ? 0.5 : 0, pos: number[] = [], n = 12;
        for (let i = 0; i < n; i++) {
          const t0 = from + ((1 - from) * i) / n, t1 = from + ((1 - from) * (i + 1)) / n, y0 = j * 0.2, y1 = y0 + 0.185;
          const a = at(t0, y0, side), b = at(t1, y0, side), c = at(t1, y1, side), e = at(t0, y1, side);
          pos.push(...a, ...b, ...c, ...a, ...c, ...e, ...a, ...c, ...b, ...a, ...e, ...c);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.computeVertexNormals();
        out.add(k.mesh(g, 'paint', ['#e8dfc8', '#7fb0b0', '#e8dfc8', '#e8dfc8', '#cf6a4c'][j]));
      }
      out.add(k.tube([[-1.62, 0.62, 0], [-1.4, 0.2, 0], [-0.8, 0.08, 0], [0.8, 0.08, 0], [1.4, 0.2, 0], [1.66, 0.66, 0]], 0.045, 'darkwood', '#d2b696'));
      for (const x of [-0.9, 0.9]) out.add(put(k.block(0.09, 0.5, 0.9, 'wood', woodTint(r)), x, -0.08, 0));
      out.add(put(k.block(1.1, 0.06, 0.14, 'wood', '#f0dcb8'), 0.1, 0.8, 0.02, 0.08));
      return out;
    },

    /** Broken jetty running away over the water. Origin on the bank. */
    jetty(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1);
      for (let i = 0; i < 15; i++) { if (i === 6 || i === 10 || i === 11) continue; out.add(put(k.block(1.15, 0.05, 0.24, 'wood', woodTint(r)), (r() - 0.5) * 0.08, (r() - 0.5) * 0.03 - i * 0.006, -i * 0.29, (r() - 0.5) * 0.06, (r() - 0.5) * 0.08)); }
      for (const z of [-0.4, -2.1, -4]) for (const x of [-0.55, 0.55]) out.add(put(k.mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.5 + r() * 0.5, 8), 'darkwood', '#cdb091'), x, 0, z, (r() - 0.5) * 0.08));
      return out;
    },

    /** Kite caught in the tree. */
    kite(_d, k) {
      const out = group(plate(k, [[0, -0.55], [0.34, 0.12], [0, 0.42], [-0.34, 0.12]], 0, 0.02, 'cloth', '#e8b23e'), plate(k, [[0, -0.55], [0.34, 0.12], [0, 0.12]], 0.012, 0.012, 'cloth', '#cf5a3c'), plate(k, [[0, 0.12], [0, 0.42], [-0.34, 0.12]], 0.012, 0.012, 'cloth', '#cf5a3c'));
      out.add(rod(k, [0, -0.55, 0.02], [0, 0.42, 0.02], 0.009, 0.009, 'wood', undefined, 5), rod(k, [-0.34, 0.12, 0.02], [0.34, 0.12, 0.02], 0.009, 0.009, 'wood', undefined, 5));
      const tail: P3[] = [[0, -0.55, 0], [-0.16, -0.85, 0.04], [0.1, -1.1, 0.02], [-0.06, -1.42, 0.06], [0.14, -1.7, 0]];
      out.add(k.tube(tail, 0.006, 'cloth', '#efdcb8'));
      for (const q of tail.slice(1)) for (const s of [-1, 1]) out.add(put(k.mesh(new THREE.ConeGeometry(0.04, 0.12, 4), 'cloth', s > 0 ? '#5f9a9c' : '#e8b23e'), q[0] + s * 0.06, q[1], q[2], (s * Math.PI) / 2));
      return out;
    },

    /** Bicycle left against a fence long enough to grow flowers. */
    bicycle(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1), list: number[][] = [], tint = '#c9d6c8';
      for (const x of [-0.55, 0.55]) { out.add(put(hoop(k, 0.33, 0.02, 'cloth', '#5a5048'), x, 0.35, 0), put(hoop(k, 0.305, 0.009, 'iron'), x, 0.35, 0)); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; out.add(rod(k, [x, 0.35, 0], [x + Math.cos(a) * 0.3, 0.35 + Math.sin(a) * 0.3, 0], 0.004, 0.004, 'iron', undefined, 4)); } }
      for (const [a, b] of [[[-0.55, 0.35], [-0.18, 0.78]], [[-0.55, 0.35], [-0.08, 0.33]], [[-0.18, 0.86], [-0.08, 0.33]], [[-0.08, 0.33], [0.38, 0.8]], [[-0.17, 0.76], [0.38, 0.82]], [[0.36, 0.98], [0.55, 0.35]]] as const) out.add(rod(k, [a[0], a[1], 0], [b[0], b[1], 0], 0.02, 0.02, 'rust', tint, 7));
      out.add(k.tube([[0.36, 0.98, 0], [0.42, 1.04, 0.05], [0.3, 1.05, 0.22], [0.2, 1.02, 0.25]], 0.014, 'iron'), put(k.boulder(0.13, 0.035, 0.07, 'darkwood', { seed: 2, tint: '#9c7a60' }), -0.2, 0.9, 0), put(k.block(0.32, 0.2, 0.24, 'cloth', '#d8b884'), 0.6, 0.92, 0.02));
      for (let i = 0; i < 44; i++) list.push([0.6 + (r() - 0.5) * 0.3, 1.0, 0.02 + (r() - 0.5) * 0.2, Math.PI / 2 + (r() - 0.5) * 2.8, 0.1 + r() * 0.14, 0.045, 0.05]);
      out.add(leaves(k, list, '#a9c268', '#6d8a3e'));
      for (let i = 0; i < 9; i++) out.add(put(k.mesh(new THREE.SphereGeometry(0.035, 6, 5), 'cloth', ['#ffd36a', '#ff8f7a', '#fff0d8'][i % 3]), 0.6 + (r() - 0.5) * 0.42, 1.12 + r() * 0.14, 0.05 + (r() - 0.5) * 0.2));
      return out;
    },

    /** Picket fence with gaps. Origin at the left end. */
    'garden-fence'(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1), w = typeof d.opts?.width === 'number' ? d.opts.width : 2.4;
      for (let x = 0; x <= w; x += 0.19) {
        if (r() < 0.16) continue;
        const h = 0.72 + r() * 0.12, m = k.extrude([[-0.055, 0], [0.055, 0], [0.055, h - 0.09], [0, h], [-0.055, h - 0.09]], 'paint', { depth: 0.03, bevel: 0.008, seed: Math.round(x * 50), tint: ['#eee8d8', '#e2dccb', '#d9d6c4'][Math.floor(r() * 3)] });
        out.add(put(m, x, -0.04, 0, (r() - 0.5) * (r() < 0.15 ? 0.5 : 0.07)));
      }
      for (const y of [0.2, 0.54]) out.add(put(k.block(w + 0.1, 0.07, 0.03, 'paint', '#d9d6c4'), w / 2, y, -0.03, (r() - 0.5) * 0.02));
      return out;
    },

    /** Half-buried cart wheel. */
    cartwheel(_d, k) {
      const out = group(k.mesh(new THREE.TorusGeometry(0.5, 0.055, 8, 28), 'darkwood', '#cdb091'), k.mesh(new THREE.TorusGeometry(0.55, 0.022, 6, 28), 'rust'), put(k.mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.2, 12), 'darkwood', '#d8bf9e'), 0, 0, 0, 0, 0, Math.PI / 2));
      for (let i = 0; i < 10; i++) { if (i === 3 || i === 4) continue; const a = (i / 10) * Math.PI * 2; out.add(rod(k, [Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0], [Math.cos(a) * 0.48, Math.sin(a) * 0.48, 0], 0.024, 0.03, 'wood', '#cdb48e', 7)); }
      out.rotation.set(-0.35, 0.3, 0);
      return group(out);
    },
    /** Roll-top bath with a garden in it. */
    bathtub(d, k) {
      const r = k.rand(d.seed ?? 1), green: number[][] = [], shell = revolve(k, [[-0.42, 0], [0.42, 0], [0.62, 0.18], [0.72, 0.42], [0.78, 0.5], [0.74, 0.55], [-0.74, 0.55], [-0.78, 0.5], [-0.72, 0.42], [-0.62, 0.18]], 'paint', { tint: '#efe9dc', squash: 0.52, seg: 26 });
      for (let i = 0; i < 60; i++) green.push([(r() - 0.5) * 1.2, 0.54, (r() - 0.5) * 0.5, Math.PI / 2 + (r() - 0.5) * 2.4, 0.14 + r() * 0.2, 0.06, (r() - 0.3) * 0.15]);
      return group(shell, put(k.mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.03, 22), 'soil'), 0, 0.545, 0), leaves(k, green, '#a9c268', '#6d8a3e'), k.tube([[0.62, 0.5, 0], [0.7, 0.72, 0], [0.6, 0.8, 0], [0.5, 0.72, 0]], 0.022, 'brass'));
    },
    /** Panelled door to nowhere. */
    'old-door'(d, k) {
      const out = new THREE.Group(), tint = typeof d.opts?.tint === 'string' ? d.opts.tint : '#a8645a';
      out.add(k.block(0.86, 1.95, 0.06, 'paint', tint));
      for (const x of [-0.19, 0.19]) for (const [y, h] of [[0.5, 0.62], [-0.42, 0.78]] as const) out.add(put(k.block(0.27, h, 0.03, 'paint', '#c07a6c'), x, y, 0.035));
      out.add(put(k.mesh(new THREE.SphereGeometry(0.04, 10, 8), 'brass'), 0.34, -0.02, 0.075), put(k.block(0.2, 0.04, 0.02, 'brass'), 0, 0.05, 0.04));
      return out;
    },

    /** Tall seed heads, long past flowering. */
    sunflowers(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1), list: number[][] = [], petals: number[][] = [];
      for (let i = 0; i < 5; i++) {
        const x = (i - 2) * 0.32 + (r() - 0.5) * 0.12, h = 1.3 + r() * 0.8, bend = (r() - 0.5) * 0.4, z = (r() - 0.5) * 0.3, top: P3 = [x + bend, h - 0.08, z + 0.1];
        out.add(k.tube([[x, 0, z], [x + bend * 0.2, h * 0.6, z], [x + bend * 0.7, h, z], top], 0.016, 'leaf', '#a8a860'));
        const head = put(k.mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.05, 14), 'soil', '#c29a78'), top[0], top[1] - 0.03, top[2] + 0.03, 0, 0, 1.25);
        out.add(head);
        for (let j = 0; j < 14; j++) { const a = (j / 14) * Math.PI * 2; petals.push([top[0] + Math.cos(a) * 0.11, top[1] - 0.02 + Math.sin(a) * 0.12, top[2] + 0.05, a, 0.12 + r() * 0.05, 0.05, 0.02]); }
        for (let j = 1; j < 5; j++) for (const s of [0, Math.PI]) list.push([x + bend * 0.3 * (j / 5), (h * j) / 6, z, s + (s ? 0.5 : -0.5) * (0.4 + r()), 0.22, 0.13, 0.06]);
      }
      out.add(leaves(k, list, '#b5ab5c', '#7d8c3e'), leaves(k, petals, '#f2b83e', '#b8792c'));
      return out;
    },
  },
};

/** Highest point of an outline at an x. */
export function spanTop(pts: readonly Vec2[], x: number): number {
  let y = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!, q = pts[(i + 1) % pts.length]!;
    if ((p[0] - x) * (q[0] - x) <= 0 && p[0] !== q[0]) y = Math.max(y, p[1] + ((x - p[0]) / (q[0] - p[0])) * (q[1] - p[1]));
  }
  return y;
}
