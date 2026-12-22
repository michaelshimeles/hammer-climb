import * as THREE from 'three';
import type { Decor, Piece, Vec2 } from '../../../shared/types.ts';
import type { ArtKit, LookModule, MaterialName } from '../kit.ts';
import { lift } from './planes.ts';

type P3 = [number, number, number];

// Helpers for stretches 4 to 6.

export const num = (d: Decor | Piece, k: string, v: number) => (typeof d.opts?.[k] === 'number' ? (d.opts[k] as number) : v);
export const str = (d: Decor | Piece, k: string, v: string) => (typeof d.opts?.[k] === 'string' ? (d.opts[k] as string) : v);
export function group(...o: THREE.Object3D[]) { const g = new THREE.Group(); if (o.length) g.add(...o); return g; }
export function put<T extends THREE.Object3D>(o: T, x: number, y: number, z = 0, rz = 0): T { o.position.set(x, y, z); o.rotation.z = rz; return o; }
export const dim = (c: string, v: number) => `#${new THREE.Color(c).multiplyScalar(v).getHexString()}`;

export function bounds(pts: readonly Vec2[]) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

/** Left and right edge of an outline at a height. */
export function span(pts: readonly Vec2[], y: number): [number, number] | null {
  const hit: number[] = [];
  pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]!; if (a[1] > y !== b[1] > y) hit.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])); });
  return hit.length < 2 ? null : [Math.min(...hit), Math.max(...hit)];
}

/** Bottom and top of an outline at an x. */
export const spanX = (pts: readonly Vec2[], x: number) => span(pts.map((q): Vec2 => [q[1], q[0]]), x);

/** Bakes everything under `o` into one mesh, so something that moves costs one draw. All parts must share a material. */
export function fuse(o: THREE.Object3D): THREE.Mesh {
  o.updateMatrixWorld(true);
  const data: Record<string, number[]> = { position: [], normal: [], uv: [], color: [] };
  let first: THREE.Mesh | undefined;
  o.traverse((c) => {
    if (!(c instanceof THREE.Mesh)) return;
    first ??= c;
    const g = (c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone()).applyMatrix4(c.matrixWorld);
    for (const [k, out] of Object.entries(data)) for (const v of g.getAttribute(k).array) out.push(v);
  });
  const g = new THREE.BufferGeometry();
  for (const [k, v] of Object.entries(data)) g.setAttribute(k, new THREE.Float32BufferAttribute(v, k === 'uv' ? 2 : 3));
  const m = new THREE.Mesh(g, first!.material);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** Edges whose outside faces up, as start, direction and length. */
export function topEdges(pts: readonly Vec2[], min = 0.3) {
  const out: { x: number; y: number; a: number; len: number }[] = [];
  pts.forEach((q, i) => {
    // Outlines run counter-clockwise, so an upward face runs right to left.
    const p = pts[(i + 1) % pts.length]!, len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (q[0] - p[0] > len * 0.5 && len > min) out.push({ x: p[0], y: p[1], a: Math.atan2(q[1] - p[1], q[0] - p[0]), len });
  });
  return out;
}

export function lathe(k: ArtKit, profile: [number, number][], material: MaterialName, tint?: string, seg = 16) {
  return k.mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg), material, tint);
}
export const cyl = (k: ArtKit, r0: number, r1: number, h: number, material: MaterialName, tint?: string, seg = 12) => k.mesh(new THREE.CylinderGeometry(r1, r0, h, seg), material, tint);
export function turn<T extends THREE.Object3D>(o: T, rx: number, ry = 0): T { o.rotation.x = rx; o.rotation.y = ry; return o; }

/** Recolours a mesh corner by corner. */
export function recolor(m: THREE.Mesh, pick: (x: number, y: number, z: number, face: number) => string) {
  // Corners must not be shared, or the colours bleed into each other.
  if (m.geometry.index) m.geometry = m.geometry.toNonIndexed();
  const p = m.geometry.getAttribute('position'), c = m.geometry.getAttribute('color'), t = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) {
    const mid = (g: 'getX' | 'getY' | 'getZ') => (p[g](i) + p[g](i + 1) + p[g](i + 2)) / 3;
    t.set(pick(mid('getX'), mid('getY'), mid('getZ'), i / 3));
    for (let j = 0; j < 3; j++) c.setXYZ(i + j, t.r, t.g, t.b);
  }
  return m;
}

/** Sweeps a cross-section of (z, height above the path) along a path in the xy plane. */
export function sweep(path: Vec2[], up: Vec2[], section: Vec2[]): THREE.BufferGeometry {
  const pos: number[] = [], at = (i: number, j: number): P3 => [path[i]![0] + up[i]![0] * section[j]![1], path[i]![1] + up[i]![1] * section[j]![1], section[j]![0]];
  const quad = (a: P3, b: P3, c: P3, d: P3) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  const n = section.length;
  // Same facing whichever way the path runs.
  const s = Math.sign((path.at(-1)![0] - path[0]![0]) * up[0]![1] - (path.at(-1)![1] - path[0]![1]) * up[0]![0]) || 1;
  for (let i = 0; i + 1 < path.length; i++) for (let j = 0; j < n; j++) {
    const m = (j + 1) % n;
    if (s > 0) quad(at(i, j), at(i, m), at(i + 1, m), at(i + 1, j)); else quad(at(i, m), at(i, j), at(i + 1, j), at(i + 1, m));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Tiles laid down a slope, tops flush with the outline. */
function tileRows(p: Piece, k: ArtKit, depth: number, tint: string, front: number) {
  const g = new THREE.Group(), r = k.rand((p.seed ?? 1) + 5);
  for (const e of topEdges(p.pts)) {
    const rows = Math.max(1, Math.round(e.len / 0.27)), step = e.len / rows, c = Math.cos(e.a), s = Math.sin(e.a), down = e.a < 0 ? 1 : -1;
    const n = Math.round(depth / 0.3);
    for (let i = 0; i < rows; i++) for (let j = 0; j < n; j++) {
      const u = (i + 0.5) * step, v = -0.034, z = front - 0.15 - (j + (i % 2) * 0.5 - 0.25) * (depth / n);
      if (z < front - depth) continue;
      const b = k.block(step * 1.22, 0.045, depth / n - 0.012, 'brick', dim(tint, 0.78 + r() * 0.4));
      g.add(put(b, e.x + c * u - s * v, e.y + s * u + c * v, z, e.a - down * 0.07 + (r() - 0.5) * 0.02));
    }
  }
  return g;
}

const SLIDE = ['#ffd24a', '#ff7f6b', '#ffd24a', '#5fc3d9'];
const FLAGS = ['#e8604c', '#f3c14b', '#4f9fb0', '#f4ead2', '#7fa35a'];

/** `far` leaves out what is too small to see on the houses behind. */
function windowSet(k: ArtKit, w: number, h: number, frame: string, shutter: string | null, lit: boolean, box: boolean, seed: number, far = false) {
  const g = new THREE.Group(), r = k.rand(seed + 40);
  g.add(put(k.block(w, h, 0.05, 'glass', '#ffffff'), 0, 0, 0.015), put(k.block(w - 0.02, h - 0.02, 0.03, 'paint', lit ? '#ffcf7a' : '#42566a'), 0, 0, -0.01));
  for (const s of [-1, 1]) g.add(put(k.block(0.07, h + 0.12, 0.09, 'paint', frame), s * (w / 2 + 0.02), 0, 0.02), put(k.block(w + 0.16, 0.07, s < 0 ? 0.16 : 0.1, 'paint', frame), 0, s * (h / 2 + 0.03), s < 0 ? 0.05 : 0.02));
  g.add(put(k.block(0.035, h, 0.05, 'paint', frame), 0, 0, 0.03), put(k.block(w, 0.035, 0.05, 'paint', frame), 0, h * 0.12, 0.03));
  if (shutter) for (const s of [-1, 1]) {
    const sh = put(k.block(w * 0.48, h + 0.06, 0.05, 'wood', shutter), s * (w * 0.76 + 0.05), (r() - 0.5) * 0.05, 0.03, s * (r() < 0.35 ? 0.09 : 0.01));
    if (!far) for (let i = 0; i < 5; i++) sh.add(put(k.block(w * 0.36, 0.03, 0.03, 'wood', dim(shutter, 0.7)), 0, (i / 4 - 0.5) * h * 0.76, 0.03));
    g.add(sh);
  }
  if (box) {
    g.add(put(k.block(w + 0.14, 0.15, 0.18, 'wood', '#b98a5e'), 0, -h / 2 - 0.12, 0.12));
    for (let i = 0; i < 9; i += far ? 2 : 1) {
      const x = (i / 8 - 0.5) * w * 1.05, y = -h / 2 + 0.02 + r() * 0.07, c = ['#ff8a6b', '#ffd36b', '#ffffff', '#f49ac1'][Math.floor(r() * 4)]!;
      g.add(put(k.boulder(0.07, 0.06, 0.06, 'leaf', { seed: seed + i }), x, y - 0.02, 0.13), put(k.boulder(0.035, 0.03, 0.035, 'cloth', { seed: seed + i + 20, tint: c }), x + (r() - 0.5) * 0.08, y + 0.06, 0.17));
    }
  }
  if (lit) g.add(put(k.light('#ffb863', { power: 0.6, reach: 2.4, halo: 0.9 }), 0, 0, 0.12));
  return g;
}

/** Frozen washing for the lines at the back. Hangs from the origin. */
function garment(k: ArtKit, kind: number, tint: string, seed: number): THREE.Object3D {
  const shapes: Vec2[][] = [
    [[-0.3, 0], [-0.62, -0.38], [-0.48, -0.5], [-0.3, -0.3], [-0.3, -0.95], [0.3, -0.98], [0.3, -0.3], [0.5, -0.46], [0.62, -0.34], [0.3, 0], [0.1, -0.06], [-0.1, -0.06]],
    [[-0.26, 0], [-0.33, -1.1], [-0.06, -1.12], [0, -0.42], [0.1, -1.05], [0.38, -1.0], [0.26, 0]],
    [[-0.55, 0], [-0.6, -1.15], [-0.2, -1.22], [0.2, -1.12], [0.56, -1.2], [0.55, 0]],
    [[-0.09, 0], [-0.1, -0.35], [-0.3, -0.46], [-0.28, -0.56], [0.08, -0.52], [0.09, 0]],
    [[-0.2, 0], [-0.24, -0.2], [-0.5, -0.95], [0.5, -0.98], [0.24, -0.2], [0.2, 0], [0.1, 0], [0.08, -0.14], [-0.08, -0.14], [-0.1, 0]],
  ];
  const s = shapes[kind % shapes.length]!, m = k.extrude(s, 'cloth', { depth: 0.09, bevel: 0.015, tint, seed });
  const g = group(m);
  for (const x of kind % 5 === 3 ? [0] : [-0.18, 0.18]) g.add(put(k.block(0.03, 0.12, 0.05, 'wood', '#e2c08c'), x, 0.01, 0.02));
  return g;
}

export const looks: LookModule = {
  pieces: {
    'wd-house'(p, k) {
      const depth = p.depth ?? 1.7, wall = str(p, 'wall', '#ffffff'), trim = str(p, 'trim', '#6f8f92'), r = k.rand((p.seed ?? 1) + 2);
      const body = k.extrude(p.pts, 'plaster', { depth, bevel: 0.05, tint: wall, seed: p.seed }), g = group(body), z = k.frontOf(body), b = bounds(p.pts);
      // Timber frame on the front.
      const beam = (x0: number, y0: number, x1: number, y1: number, t = 0.11) => g.add(put(k.block(Math.hypot(x1 - x0, y1 - y0), t, 0.07, 'darkwood', '#c9a888'), (x0 + x1) / 2, (y0 + y1) / 2, z + 0.015, Math.atan2(y1 - y0, x1 - x0)));
      const floors: [number, number, number][] = [];
      for (let y = b.y1 - 0.5; y > b.y0 + 0.35; y -= 1.55) { const s = span(p.pts, y); if (s && s[1] - s[0] > 0.7) { floors.push([y, s[0] + 0.12, s[1] - 0.12]); beam(s[0] + 0.12, y, s[1] - 0.12, y + (r() - 0.5) * 0.04); } }
      floors.forEach(([y, x0, x1], i) => {
        const n = floors[i + 1];
        if (!n) return;
        for (const t of [0.02, 0.98]) beam(x0 + (x1 - x0) * t, y, n[1] + (n[2] - n[1]) * t, n[0], 0.1);
        if (p.opts?.brace !== false) { beam(x0 + 0.05, n[0], x0 + 0.38, n[0] + 0.5, 0.07); beam(x1 - 0.05, n[0], x1 - 0.38, n[0] + 0.5, 0.07); }
      });
      // Brick shows where the plaster has come off near the foot.
      for (let i = 0; i < 16; i++) {
        const y = b.y0 + 0.12 + r() * r() * b.h * 0.5, s = span(p.pts, y);
        if (s && s[1] - s[0] > 0.6) g.add(put(k.block(0.2, 0.075, 0.04, 'brick', dim('#ffd9c4', 0.8 + r() * 0.3)), s[0] + 0.2 + r() * (s[1] - s[0] - 0.4), Math.round(y / 0.09) * 0.09, z + 0.004));
      }
      const lo = span(p.pts, b.y0 + 0.02 + b.h * 0.02);
      if (lo) g.add(put(k.block(Math.max(0.2, lo[1] - lo[0]), 0.05, 0.05, 'paint', trim), (lo[0] + lo[1]) / 2, b.y0 + b.h * 0.05, z - 0.02));
      return g;
    },
    'wd-tiles'(p, k) {
      const depth = p.depth ?? 2, tint = str(p, 'tile', '#c98a70');
      const body = k.extrude(p.pts, 'brick', { depth, bevel: 0.03, tint: dim(tint, 0.6), seed: p.seed }), z = k.frontOf(body);
      return group(body, tileRows(p, k, depth, tint, z));
    },
    'wd-gutter'(p, k) {
      const depth = p.depth ?? 2.2, tint = str(p, 'tint', '#9fc0b4');
      const body = lift(k.extrude(p.pts, 'paint', { depth, bevel: 0.02, tint }), 1.15), b = bounds(p.pts), g = group(body);
      for (let i = 0; i < 3; i++) g.add(put(k.block(0.3, 0.035, 0.05, 'iron', dim(tint, 0.6)), b.cx, b.y0 + 0.03, 0.05 - i * 0.4, 0.06));
      // Drainpipe drops down the wall behind.
      g.add(k.tube([[b.x0 + 0.12, b.y0 + 0.05, -depth * 0.55], [b.x0 - 0.1, b.y0 - 0.25, -depth * 0.55], [b.x0 - 0.3, b.y0 - 0.5, -depth * 0.55], [b.x0 - 0.3, b.y0 - 2.6, -depth * 0.55]], 0.055, 'iron', tint));
      return g;
    },
    'wd-stack': (p, k) => k.extrude(p.pts, 'brick', { depth: p.depth ?? 0.9, bevel: 0.03, seed: p.seed, tint: '#f0c8b0' }),
    'wd-coping'(p, k) {
      const body = k.extrude(p.pts, 'plaster', { depth: p.depth ?? 1.6, bevel: 0.04, tint: '#f4e6d0', seed: p.seed ?? 3 }), b = bounds(p.pts), g = group(body), z = k.frontOf(body);
      for (let x = b.x0 + 0.62; x < b.x1 - 0.2; x += 0.62) g.add(put(k.block(0.014, b.h * 0.6, 0.02, 'soil', '#b39a80'), x, b.cy, z - 0.004));
      return g;
    },
    'wd-chimneypot'(p, k) {
      const b = bounds(p.pts), top = p.pts.filter((q) => q[1] > b.cy), rt = (Math.max(...top.map((q) => q[0])) - Math.min(...top.map((q) => q[0]))) / 2, rb = b.w / 2;
      return group(put(lathe(k, [[rb, 0], [rb, 0.05], [rb * 0.9, 0.07], [rt * 0.98, b.h * 0.72], [rt, b.h * 0.76], [rt, b.h], [rt * 0.72, b.h], [rt * 0.68, b.h * 0.6], [0, b.h * 0.6]], 'brick', str(p, 'tint', '#ffb68a'), 14), b.cx, b.y0));
    },
    'wd-tin'(p, k) {
      const depth = p.depth ?? 1.8, body = lift(k.extrude(p.pts, 'iron', { depth, bevel: 0.03, tint: '#c4d2cf', seed: p.seed }), 1.9), g = group(body);
      for (const e of topEdges(p.pts, 1)) for (let i = 0; i < 11; i++) {
        const z = 0.05 - i * (depth / 12);
        g.add(lift(k.tube([[e.x, e.y - 0.024, z], [e.x + Math.cos(e.a) * e.len, e.y + Math.sin(e.a) * e.len - 0.024, z]], 0.026, i % 4 === 1 ? 'rust' : 'iron', i % 4 === 1 ? '#e0b090' : '#dce8e4'), i % 4 === 1 ? 1.2 : 1.9));
      }
      return g;
    },
    'wd-bin'(p, k) {
      const b = bounds(p.pts), g = new THREE.Group(), r = 0.37, tint = '#b8c4c2';
      g.add(put(lathe(k, [[0, 0], [r * 0.86, 0], [r * 0.98, b.h * 0.86], [r, b.h * 0.87], [r, b.h * 0.92], [r * 0.6, b.h * 0.985], [0, b.h]], 'paint', '#9fb4b4', 18), b.cx, b.y0));
      for (const y of [0.25, 0.55]) g.add(put(turn(k.mesh(new THREE.TorusGeometry(r * 0.94, 0.018, 5, 18), 'iron', tint), Math.PI / 2), b.cx, b.y0 + b.h * y));
      return g;
    },
    'wd-awning'(p, k) {
      const g = new THREE.Group(), n = 9, d = (p.depth ?? 1.7) / n;
      for (let i = 0; i < n; i++) g.add(put(k.extrude(p.pts, 'cloth', { depth: d + 0.004, bevel: 0.01, tint: i % 2 ? '#fff6e2' : '#e2604c', seed: i }), 0, 0, 0.28 - i * d));
      const b = bounds(p.pts);
      for (const z of [0.26, 0.2 - n * d + d]) g.add(k.tube([[b.x0, b.y0 + 0.2, z], [b.x1 - 0.14, b.y1 - 0.62, z]], 0.02, 'iron'));
      return g;
    },
    'wd-post'(p, k) {
      const b = bounds(p.pts), g = group(k.extrude(p.pts, 'wood', { depth: p.depth ?? 0.16, bevel: 0.02, tint: '#dcc3a0', seed: 4 }));
      // Crosstree runs front to back, with a pulley and spare lines.
      g.add(put(k.block(0.1, 0.09, 1.7, 'wood', '#cbb08a'), b.cx, b.y1 - 0.14, -0.75));
      for (const z of [-0.5, -1, -1.5]) g.add(put(k.mesh(new THREE.TorusGeometry(0.05, 0.014, 5, 10), 'iron'), b.cx, b.y1 - 0.22, z));
      // An iron bracket carries it, bolted to the tall house and set back out of reach.
      if (num(p, 'arm', 0)) {
        const x = 9.3, c = '#b8cfc6';
        g.add(k.tube([[b.cx, b.y0 + 0.12, -0.08], [b.cx + 0.05, b.y0 + 0.02, -0.75], [b.cx + 0.3, b.y0, -0.8], [x, b.y0 - 0.02, -0.8]], 0.045, 'iron', c), k.tube([[b.cx + 0.35, b.y0 - 0.02, -0.8], [x - 0.5, b.y0 - 0.5, -0.8], [x, b.y0 - 1.15, -0.8]], 0.035, 'iron', c));
        g.add(put(k.block(0.24, 0.22, 0.24, 'iron', c), b.cx, b.y0 + 0.12, -0.02), put(k.mesh(new THREE.TorusGeometry(0.2, 0.022, 6, 16), 'iron', c), x - 0.32, b.y0 - 0.28, -0.8));
      }
      return g;
    },
    'wd-line'(p, k) {
      const n = p.pts.length / 2, g = new THREE.Group(), mid = p.pts.slice(0, n).map((q, i): P3 => { const o = p.pts[p.pts.length - 1 - i]!; return [(q[0] + o[0]) / 2, (q[1] + o[1]) / 2, 0]; });
      g.add(k.tube(mid, 0.03, 'cloth', '#fff2d0'));
      return g;
    },
    'wd-laundry'(p, k) {
      const tint = str(p, 'tint', '#ffffff'), kind = str(p, 'kind', ''), body = k.extrude(p.pts, 'cloth', { depth: p.depth ?? 0.3, bevel: 0.05, crag: 0.12, tint, seed: p.seed ?? 3 }), g = group(body), b = bounds(p.pts), z = k.frontOf(body) + 0.004;
      if (kind === 'blanket') {
        for (const [y, c] of [[41.06, '#fff0cf'], [41.2, '#3f7480'], [41.62, '#fff0cf'], [41.76, '#f0b84a']] as const) { const s = span(p.pts, y); if (s) g.add(put(k.block(s[1] - s[0] - 0.1, 0.07, 0.02, 'cloth', c), (s[0] + s[1]) / 2, y, z)); }
        for (let x = b.x0 + 0.08; x < b.x1 - 0.2; x += 0.07) g.add(put(k.block(0.02, 0.12, 0.02, 'cloth', '#fff0cf'), x, 40.83 + Math.abs(x - 6.36) * 0.2, z - 0.03));
      } else if (kind === 'shirt') {
        g.add(put(k.block(0.09, 1.25, 0.02, 'cloth', '#d9e2e4'), 4.88, 42.28, z, 0.03));
        for (let i = 0; i < 5; i++) g.add(put(turn(cyl(k, 0.024, 0.024, 0.02, 'ceramic', '#ffffff', 8), Math.PI / 2), 4.89 - i * 0.008, 42.78 - i * 0.24, z + 0.014));
        g.add(put(k.block(0.26, 0.12, 0.04, 'cloth', '#ffffff'), 4.76, 42.95, z, 0.6), put(k.block(0.26, 0.12, 0.04, 'cloth', '#ffffff'), 5.04, 42.86, z, -1.0), put(k.block(0.24, 0.26, 0.02, 'cloth', '#d9e2e4'), 5.08, 42.35, z, 0.05));
      } else for (const y of [41.95, 42.08, 42.2]) { const s = span(p.pts, y); if (s) g.add(put(k.block(s[1] - s[0], 0.055, 0.03, 'cloth', '#e8604c'), (s[0] + s[1]) / 2, y, z - 0.01)); }
      return g;
    },
    'wd-playdeck'(p, k) {
      const body = k.extrude(p.pts, 'paint', { depth: p.depth ?? 1.3, bevel: 0.04, tint: '#67b9ae' }), b = bounds(p.pts), g = group(body), z = k.frontOf(body);
      g.add(put(k.block(b.w - 0.1, 0.09, 0.05, 'paint', '#ffd24a'), b.cx, b.y1 - 0.09, z), put(k.block(b.w - 0.1, 0.07, 0.05, 'paint', '#ffd24a'), b.cx, b.y0 + 0.08, z));
      // A smiling sun, because somebody meant well.
      g.add(put(turn(cyl(k, 0.17, 0.17, 0.04, 'paint', '#ffd24a', 20), Math.PI / 2), b.cx, b.cy - 0.01, z + 0.02));
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; g.add(put(k.block(0.09, 0.035, 0.03, 'paint', '#ff9d5c'), b.cx + Math.cos(a) * 0.245, b.cy - 0.01 + Math.sin(a) * 0.245, z + 0.015, a)); }
      for (const s of [-1, 1]) g.add(put(k.mesh(new THREE.SphereGeometry(0.02, 8, 6), 'iron'), b.cx + s * 0.055, b.cy + 0.03, z + 0.045));
      g.add(put(k.mesh(new THREE.TorusGeometry(0.08, 0.012, 5, 10, Math.PI), 'iron'), b.cx, b.cy - 0.02, z + 0.045, Math.PI));
      // Grab rails, one on each side of the slide.
      g.add(k.tube([[1.45, b.y1 - 0.05, -0.72], [1.45, b.y1 + 0.62, -0.72], [1.2, b.y1 + 0.9, -0.72], [0.5, b.y1 + 0.84, -0.72], [-0.1, b.y1 + 0.42, -0.72], [-0.42, b.y1 - 0.12, -0.72]], 0.036, 'paint', '#ff7f6b'));
      g.add(k.tube([[0.44, b.y1 - 0.06, 0.52], [0.42, b.y1 + 0.24, 0.52], [0.16, b.y1 + 0.32, 0.52], [-0.24, b.y1 + 0.12, 0.52], [-0.5, b.y1 - 0.16, 0.52]], 0.03, 'paint', '#ff7f6b'));
      return g;
    },
    'wd-slide'(p, k) {
      const n = p.pts.length / 2, first = p.pts.slice(0, n), other = p.pts.slice(n).reverse(), sum = (q: Vec2[]) => q.reduce((a, v) => a + v[1], 0);
      const top = sum(first) > sum(other) ? first : other, under = top === first ? other : first;
      const up = top.map((q, i): Vec2 => { const u = under[i]!, l = Math.hypot(q[0] - u[0], q[1] - u[1]); return [(q[0] - u[0]) / l, (q[1] - u[1]) / l]; });
      const g = new THREE.Group(), half = (p.depth ?? 1.3) / 2, lift = 0.0;
      const bed: Vec2[] = [[-half, 0.2], [-half + 0.1, 0.06], [-half + 0.28, lift], [0.1, 0], [half - 0.38, 0], [half - 0.16, 0.03], [half - 0.13, -0.05], [0.12, -0.2], [-half + 0.1, -0.18], [-half - 0.03, -0.02]];
      // Colour changes every few steps, so speed reads as bands rushing past.
      for (let i = 0, band = 0; i + 1 < n; i += 3, band++) {
        const j = Math.min(n - 1, i + 3);
        g.add(k.mesh(sweep(top.slice(i, j + 1), up.slice(i, j + 1), bed), 'paint', SLIDE[band % SLIDE.length]!));
      }
      const rim = (z: number, h: number, r: number) => k.tube(top.map((q, i): P3 => [q[0] + up[i]![0] * h, q[1] + up[i]![1] * h, z]), r, 'paint', '#fff8ea');
      g.add(rim(-half, 0.21, 0.05), rim(half - 0.13, 0.02, 0.04));
      return g;
    },
    'wd-balcony'(p, k) {
      const body = k.extrude(p.pts, 'plaster', { depth: p.depth ?? 2, bevel: 0.06, tint: '#fbeeda', seed: 12 }), b = bounds(p.pts), g = group(body), z = k.frontOf(body);
      g.add(put(k.block(b.w - 0.5, 0.06, 0.05, 'plaster', '#d9c8ac'), b.cx + 0.1, b.y1 - 0.15, z));
      // Balusters stand well behind the climber.
      for (let x = b.x0 + 0.12; x < b.x1; x += 0.3) g.add(put(lathe(k, [[0.05, 0], [0.06, 0.05], [0.035, 0.1], [0.07, 0.26], [0.035, 0.46], [0.055, 0.52], [0, 0.52]], 'plaster', '#efe0c8', 8), x, b.y1, -1.3));
      g.add(put(k.block(b.w + 0.1, 0.1, 0.2, 'plaster', '#fbeeda'), b.cx, b.y1 + 0.57, -1.3));
      return g;
    },
  },

  decor: {
    'wd-window': (d, k) => windowSet(k, num(d, 'w', 0.55), num(d, 'h', 0.75), str(d, 'frame', '#fff4e0'), d.opts?.shutter ? str(d, 'shutter', '#6f9a94') : null, d.opts?.lit === true, d.opts?.box === true, d.seed ?? 1),
    'wd-door'(d, k) {
      const c = str(d, 'tint', '#5f8f8c'), g = group(put(k.block(0.72, 1.3, 0.07, 'wood', c), 0, 0.65), put(k.block(0.9, 0.1, 0.16, 'sandstone', '#e9dcc8'), 0, 1.38, 0.03));
      for (const x of [-0.17, 0.17]) for (const y of [0.36, 0.92]) g.add(put(k.block(0.24, 0.42, 0.03, 'wood', dim(c, 0.75)), x, y, 0.04));
      g.add(put(k.mesh(new THREE.SphereGeometry(0.035, 8, 6), 'brass'), 0.28, 0.62, 0.07));
      return g;
    },
    /** A leaning house further back. Origin is the middle of its foot. */
    'wd-townhouse'(d, k) {
      const w = num(d, 'w', 3.2), h = num(d, 'h', 6), dp = num(d, 'd', 2.6), r = k.rand((d.seed ?? 1) + 60), wall = str(d, 'wall', '#cdb294'), tile = str(d, 'tile', '#9a6a58'), g = new THREE.Group(), rise = w * num(d, 'pitch', 0.42), z = dp / 2;
      g.add(k.extrude([[-w / 2, 0], [w / 2, 0], [w / 2, h], [0, h + rise], [-w / 2, h]], 'plaster', { depth: dp, bevel: 0.05, tint: wall, seed: d.seed }));
      const a = Math.atan2(rise, w / 2), L = Math.hypot(rise, w / 2) + 0.35;
      for (const s of [-1, 1]) {
        g.add(put(k.block(L, 0.13, dp + 0.5, 'brick', tile), s * (w / 4 + 0.09), h + rise / 2 - 0.02, 0, -s * a));
        for (let i = 0; i < 5; i++) g.add(put(k.block(L / 5 + 0.05, 0.05, dp + 0.54, 'brick', dim(tile, 0.8 + r() * 0.35)), s * ((i + 0.5) / 5) * (w / 2 + 0.2), h + rise - ((i + 0.5) / 5) * (rise + 0.14) + 0.1, 0, -s * a + s * 0.05));
      }
      for (let y = 1; y < h - 0.3; y += 1.7) {
        g.add(put(k.block(w - 0.6, 0.1, 0.07, 'darkwood', '#a08468'), 0, y - 0.62, z));
        const n = Math.max(1, Math.floor(w / 1.25));
        for (let i = 0; i < n; i++) if (r() < 0.86) g.add(put(windowSet(k, 0.46, 0.66, dim('#fff0d8', 0.75), r() < 0.6 ? dim(['#6f9a94', '#b0644f', '#8c8a5a'][Math.floor(r() * 3)]!, 0.8) : null, r() < num(d, 'lit', 0.3), r() < 0.35, Math.floor(r() * 999), true), ((i + 0.5) / n - 0.5) * (w - 0.3), y + 0.2, z));
      }
      const cx = (r() < 0.5 ? -1 : 1) * w * 0.27, cy = h + rise * 0.45;
      g.add(put(k.block(0.5, 1.5, 0.5, 'brick', '#c99a84'), cx, cy + 0.5, -0.3), put(k.block(0.62, 0.1, 0.62, 'plaster', '#b9a894'), cx, cy + 1.25, -0.3));
      for (const x of [-0.13, 0.13]) g.add(put(cyl(k, 0.1, 0.08, 0.36, 'brick', '#d99a78', 10), cx + x, cy + 1.45, -0.3));
      return g;
    },
    /** A line of frozen washing from the origin to (dx, dy). */
    'wd-washing'(d, k) {
      const dx = num(d, 'dx', 5), dy = num(d, 'dy', 0), sag = num(d, 'sag', 0.35), n = num(d, 'n', 5), r = k.rand((d.seed ?? 1) + 70), g = new THREE.Group();
      const at = (t: number): P3 => [dx * t, dy * t - sag * 4 * t * (1 - t), 0];
      g.add(k.tube(Array.from({ length: 9 }, (_, i) => at(i / 8)), 0.018, 'cloth', '#d9c9a4'));
      for (let i = 0; i < n; i++) { const [x, y] = at((i + 0.6 + r() * 0.3) / (n + 0.6)); g.add(put(garment(k, Math.floor(r() * 5), dim(['#f0ead8', '#d98a72', '#8fb8bd', '#e6c06a', '#b7a3c4', '#a9bf8a'][Math.floor(r() * 6)]!, 0.9), i + 3), x, y - 0.02, 0, (r() - 0.5) * 0.35)); }
      return g;
    },
    'wd-bunting'(d, k) {
      const dx = num(d, 'dx', 5), dy = num(d, 'dy', 0), sag = num(d, 'sag', 0.5), n = Math.round(Math.hypot(dx, dy) / 0.42), g = new THREE.Group(), at = (t: number): P3 => [dx * t, dy * t - sag * 4 * t * (1 - t), 0];
      g.add(k.tube(Array.from({ length: 11 }, (_, i) => at(i / 10)), 0.012, 'cloth', '#fff2d0'));
      for (let i = 0; i < n; i++) { const [x, y] = at((i + 0.5) / n); g.add(put(k.extrude([[-0.12, 0], [0, -0.28], [0.12, 0]], 'cloth', { depth: 0.02, bevel: 0.004, tint: FLAGS[i % FLAGS.length] }), x, y, 0, dy / dx + 0.15 * Math.sin(i * 2.3))); }
      return g;
    },
    'wd-vane'(d, k) {
      const g = group(k.tube([[0, 0, 0], [0, 1.5, 0]], 0.022, 'iron'), put(k.mesh(new THREE.SphereGeometry(0.06, 8, 6), 'brass'), 0, 1.02));
      const vane = group(k.extrude([[-0.5, 0.04], [-0.42, -0.02], [0.3, -0.02], [0.3, -0.1], [0.5, 0.01], [0.3, 0.12], [0.3, 0.04]], 'brass', { depth: 0.03, bevel: 0.006 }),
        k.extrude([[-0.3, 0.05], [0.05, 0.06], [0.16, 0.2], [0.24, 0.34], [0.14, 0.33], [0.08, 0.26], [-0.02, 0.17], [-0.2, 0.2], [-0.34, 0.4], [-0.38, 0.16]], 'brass', { depth: 0.03, bevel: 0.006 }));
      const spin = k.animate(put(vane, 0, 1.45), (t) => { vane.rotation.y = 0.4 + Math.sin(t * 0.31 + (d.seed ?? 0)) * 0.5 + Math.sin(t * 1.3) * 0.08; });
      return group(g, spin);
    },
    'wd-aerial'(_d, k) {
      const g = group(k.tube([[0, 0, 0], [0, 1.7, 0]], 0.02, 'iron'), k.tube([[-0.5, 1.6, 0], [0.45, 1.68, 0]], 0.014, 'iron'));
      for (let i = 0; i < 6; i++) g.add(k.tube([[-0.45 + i * 0.17, 1.6 + i * 0.015 - 0.2 + i * 0.012, 0], [-0.45 + i * 0.17, 1.6 + i * 0.015 + 0.2 - i * 0.012, 0]], 0.009, 'iron'));
      return g;
    },
    /** Asleep in the sun. */
    'wd-cat'(d, k) {
      const c = str(d, 'tint', '#d99a5c'), fur = (rx: number, ry: number, rz: number, seed: number, t = c) => k.boulder(rx, ry, rz, 'cloth', { seed, tint: t });
      const body = put(fur(0.27, 0.14, 0.17, 4), 0, 0.13), g = group(put(fur(0.12, 0.1, 0.1, 5), 0.24, 0.13, 0.08), k.tube([[-0.24, 0.08, 0.02], [-0.32, 0.05, 0.14], [-0.14, 0.04, 0.22], [0.05, 0.05, 0.22]], 0.035, 'cloth', dim(c, 0.85)));
      for (const s of [-1, 1]) g.add(put(k.mesh(new THREE.ConeGeometry(0.035, 0.08, 4), 'cloth', c), 0.25 + s * 0.05, 0.24, 0.08));
      return group(g, k.animate(body, (t) => body.scale.set(1, 1 + 0.045 * Math.sin(t * 1.6), 1)));
    },
    /** The helter-skelter that the slide winds down in front of. Origin is the ground. */
    'wd-helter'(d, k) {
      const h = num(d, 'h', 42), r0 = 1.75, r1 = 1.15, g = new THREE.Group();
      // The stripes climb with the mesh, so their edges stay clean.
      const pitch = 4.6, sides = 28, cuts = [0, 0.25, 0.5, 0.56, 0.78], bands = ['#f6ead0', '#f6ead0', '#d8a840', '#d9705a', '#d9705a'];
      const ring = (y: number, j: number): P3 => { const a = (j / sides) * Math.PI * 2, v = Math.max(0, Math.min(h, y + (j / sides) * pitch)), q = r0 + ((r1 - r0) * v) / h; return [Math.cos(a) * q, v, Math.sin(a) * q]; };
      const stripes: number[][] = bands.map(() => []);
      for (let t = -1; t * pitch < h; t++) for (let c = 0; c < cuts.length; c++) for (let j = 0; j < sides; j++) {
        const lo = (t + cuts[c]!) * pitch, hi = (t + (cuts[c + 1] ?? 1)) * pitch, a0 = ring(lo, j), a1 = ring(hi, j), b0 = ring(lo, j + 1), b1 = ring(hi, j + 1);
        if (a1[1] > a0[1] || b1[1] > b0[1]) stripes[c]!.push(...a0, ...a1, ...b1, ...a0, ...b1, ...b0);
      }
      stripes.forEach((pos, c) => {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.computeVertexNormals();
        g.add(k.mesh(geo, 'paint', bands[c]!));
      });
      for (const [y, q] of [[0.15, 1.85], [h * 0.33, 1.62], [h * 0.66, 1.42], [h - 0.1, 1.25]] as const) g.add(put(cyl(k, q, q, 0.24, 'paint', '#ffd98a', 28), 0, y));
      // Lookout, cone roof and flag.
      g.add(put(cyl(k, 1.65, 1.65, 0.18, 'wood', '#e8cfa4', 20), 0, h + 0.05), put(cyl(k, 1.0, 1.0, 1.7, 'paint', '#7cb9b4', 14), 0, h + 0.95));
      for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; g.add(k.tube([[Math.cos(a) * 1.58, h + 0.1, Math.sin(a) * 1.58], [Math.cos(a) * 1.58, h + 0.85, Math.sin(a) * 1.58]], 0.025, 'paint', '#fff8ea')); }
      g.add(put(turn(k.mesh(new THREE.TorusGeometry(1.58, 0.035, 5, 28), 'paint', '#ff7f6b'), Math.PI / 2), 0, h + 0.86));
      const roof = recolor(k.mesh(new THREE.ConeGeometry(1.8, 1.9, 16, 1), 'paint'), (x, _y, z) => (Math.floor((Math.atan2(z, x) / Math.PI + 1) * 8) % 2 ? '#e2604c' : '#fff2d8'));
      g.add(put(roof, 0, h + 2.7), k.tube([[0, h + 3.5, 0], [0, h + 4.9, 0]], 0.03, 'brass'));
      const flag = k.extrude([[0, 0], [0.95, 0.14], [0.7, 0.28], [0.95, 0.44], [0, 0.56]], 'cloth', { depth: 0.03, bevel: 0.006, tint: '#f3c14b' });
      g.add(k.animate(put(flag, 0, h + 4.25), (t) => { flag.rotation.y = 0.35 * Math.sin(t * 1.7) + 0.2 * Math.sin(t * 4.1); }));
      // Windows, a door, and bulbs that still work.
      for (let i = 0; i < 9; i++) { const y = 3 + i * 4.4, a = 1.57 + Math.sin(i * 2.1) * 0.5, r = r0 + ((r1 - r0) * y) / h; const w = put(windowSet(k, 0.42, 0.6, '#fff2d8', null, i % 3 === 0, false, i), Math.cos(a) * r, y, Math.sin(a) * r); w.rotation.y = Math.PI / 2 - a; g.add(w); }
      g.add(put(k.block(0.95, 1.7, 0.2, 'darkwood', '#8f6a50'), 0, 0.85, r0 - 0.02), put(k.block(1.25, 0.16, 0.36, 'paint', '#ffd24a'), 0, 1.8, r0));
      return g;
    },
    /** Bracket from the tower at the origin out to a run of slide. */
    'wd-strut'(d, k) {
      const x = num(d, 'dx', 2), y = num(d, 'dy', 0.6), z = num(d, 'dz', 2.6);
      return group(k.tube([[0, 0, 0], [x, y, z]], 0.06, 'paint', '#fff8ea'), k.tube([[0, -1.1, 0], [x * 0.75, y * 0.6, z * 0.75]], 0.045, 'paint', '#ff7f6b'));
    },
    /** Rock and rubble that the back houses stand on. Hangs down from the origin. */
    'wd-footing'(d, k) {
      const w = num(d, 'w', 3.6), h = num(d, 'h', 4), r = k.rand((d.seed ?? 1) + 15), g = new THREE.Group();
      for (let i = 0; i < 6; i++) { const t = i / 5, s = w * (0.62 - 0.44 * t); g.add(put(k.boulder(s, h * 0.33, s * 0.62, i % 2 ? 'sandstone' : 'granite', { seed: (d.seed ?? 1) * 11 + i, tint: dim('#fff2e4', 0.4 + r() * 0.14), cover: i < 2 ? 'moss' : undefined, coverAmount: 0.5 }), (r() - 0.5) * w * 0.3, -h * 0.05 - h * 0.86 * t, 0, (r() - 0.5) * 0.5)); }
      return g;
    },
    /** Painted steel leg behind the slide. Origin is its foot. */
    'wd-slideleg'(d, k) {
      const h = num(d, 'h', 10), g = new THREE.Group();
      for (let y = 0, i = 0; y < h; y += 1.4, i++) { const s = Math.min(1.4, h - y); g.add(put(cyl(k, 0.1, 0.1, s, 'paint', i % 2 ? '#fff8ea' : '#5fc3d9', 10), 0, y + s / 2)); }
      g.add(k.tube([[0, h - 0.05, 0], [0, h, 0.35]], 0.07, 'paint', '#fff8ea'));
      return g;
    },
    /** An arrow board that points down the slide. */
    'wd-arrow'(_d, k) {
      return group(put(k.block(0.09, 1.5, 0.08, 'wood', '#d9b98c'), 0.1, 0.75, -0.04),
        put(k.extrude([[-0.62, 0], [-0.3, 0.26], [-0.3, 0.14], [0.5, 0.14], [0.5, -0.14], [-0.3, -0.14], [-0.3, -0.26]], 'paint', { depth: 0.07, bevel: 0.02, tint: '#ffd24a' }), 0, 1.35, 0.04, 0.42),
        put(k.block(0.5, 0.05, 0.03, 'paint', '#e2604c'), 0.09, 1.39, 0.085, 0.42));
    },
    'wd-tub'(_d, k) {
      return group(lathe(k, [[0, 0], [0.34, 0], [0.42, 0.34], [0.45, 0.36], [0.42, 0.37], [0.38, 0.3], [0, 0.29]], 'iron', '#c6d4d2', 18), put(k.boulder(0.36, 0.13, 0.34, 'snow', { seed: 3 }), 0, 0.32), put(k.boulder(0.16, 0.1, 0.14, 'cloth', { seed: 8, tint: '#e88f7a' }), 0.16, 0.42, 0.1));
    },
    'wd-planter'(d, k) {
      const g = group(lathe(k, [[0, 0], [0.13, 0], [0.18, 0.26], [0.2, 0.27], [0.2, 0.32], [0.16, 0.32], [0, 0.29]], 'brick', '#ffb68a', 12)), r = k.rand((d.seed ?? 1) + 90);
      for (let i = 0; i < 7; i++) g.add(put(k.boulder(0.1 + r() * 0.06, 0.09 + r() * 0.07, 0.1, 'leaf', { seed: i + (d.seed ?? 1) * 9 }), (r() - 0.5) * 0.28, 0.38 + r() * 0.24, (r() - 0.5) * 0.2));
      for (let i = 0; i < 5; i++) g.add(put(k.boulder(0.045, 0.04, 0.045, 'cloth', { seed: i, tint: str(d, 'tint', '#ff8a6b') }), (r() - 0.5) * 0.36, 0.5 + r() * 0.2, 0.1));
      return g;
    },
  },
};
