import * as THREE from 'three';
import type { Vec2 } from '../../../shared/types.ts';
import type { ArtKit, LookModule } from '../kit.ts';
import { type P3, barOf, box2, group, leaves, put, revolve, rod, shade, spanAt } from './01-allotment.ts';
import { slab } from './planes.ts';

const SOOT = new THREE.Color('#3f3430');
/** Fire marks: dark low down where the ware was stacked, pale and pink where the draught ran. */
const scorch = (y: number, wobble: number) => {
  const t = Math.max(0, Math.min(1, (y - 21) / 13.5)), v = 0.34 + 0.2 * t * t + 0.06 * wobble;
  return new THREE.Color(v * 1.08, v * (0.86 + 0.1 * t), v * (0.76 + 0.18 * t));
};
const wob = (x: number, y: number, z: number) => Math.sin(x * 2.1 + y * 0.9) * Math.sin(y * 1.7 - z * 2.3) + 0.4 * Math.sin(x * 7 + y * 5 + z * 6);

/** Inner edge of the kiln at a height: left, right. The back wall is turned from it so it meets the solid walls. */
const PROFILE: [number, number, number][] = [
  [20.9, 16.9, 23.4], [22.2, 16.95, 23.4], [23.4, 17.62, 23.1], [24.3, 18.28, 22.75], [25.1, 18.95, 22.2], [25.8, 19.03, 21.78], [27, 19.17, 21.62], [28.2, 19.3, 21.7],
  [30, 19.42, 21.85], [31.5, 19.62, 22.02], [32, 19.7, 22.09], [33.6, 19.96, 22.32], [34.9, 20.1, 22.4],
];
const inner = (y: number): [number, number] => {
  let i = 0;
  while (i < PROFILE.length - 2 && y > PROFILE[i + 1]![0]) i++;
  const a = PROFILE[i]!, b = PROFILE[i + 1]!, t = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0])));
  return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
};
/** How deep the shaft goes for its width. */
const DEEP = 0.62;
const onBack = (y: number, turn: number, out = 0): P3 => { const [l, r] = inner(y), c = (l + r) / 2, w = (r - l) / 2 - out; return [c + Math.cos(turn) * w, y, -Math.sin(turn) * w * DEEP - 0.02]; };

/** One brick with a worn edge. */
const brick = (k: ArtKit, w: number, h: number, d: number, tint: string) => k.block(w, h, d, 'brick', tint);
const BRICKS = ['#f2d6c6', '#e8bfa6', '#ffe6d2', '#d9a88e', '#cfa08c'];

export const looks: LookModule = {
  pieces: {
    'kiln-wall'(p, k) {
      const left = box2(p.pts).cx < 20.5, body = k.extrude(p.pts, 'brick', { depth: 2.6, bevel: 0.09, seed: p.seed, cover: 'moss', coverAmount: 0 }), out = group(body);
      // The cut face is clean brick. The side toward the shaft is black with soot.
      shade(body, (x, y, zed) => {
        const [l, r] = inner(y), d = left ? l - x : x - r, soot = Math.max(0, 1 - Math.max(0, d) / 0.34), c = new THREE.Color(1.06, 1, 0.95).multiplyScalar(1 + 0.08 * wob(x, y, zed));
        return c.lerp(SOOT, soot * 0.62 * (y > 33.4 ? 0.3 : 1));
      });
      // Iron bands round the neck, end-on where the section cuts them.
      for (const y of left ? [25.6, 28.6, 31.4] : [26.2, 28.6, 31.4]) {
        const [a, b] = spanAt(p.pts, y), x = left ? a : b;
        out.add(put(k.block(0.07, 0.2, 2.2, 'rust'), x + (left ? -0.02 : 0.02), y, -0.7));
      }
      return out;
    },

    /** Pale firebrick. Everything this colour in the shaft is solid, and nothing else is. */
    'kiln-brick'(p, k) {
      const body = k.extrude(p.pts, 'plaster', { depth: p.depth ?? 0.5, bevel: 0.035, crag: 0.18, seed: p.seed, tint: ['#fff0cc', '#fbe2b6', '#fff4d8'][(p.seed ?? 0) % 3], cover: 'moss', coverAmount: 0 });
      const lit = box2(p.pts).cx < 20.3 && box2(p.pts).cy > 23 ? 1.9 : 1.12;
      return group(shade(body, (x, y, z) => lit * (0.94 + 0.08 * wob(x * 2, y * 2, z))));
    },

    'flue-rung'(p, k) {
      const b = box2(p.pts), body = k.extrude(p.pts, 'paint', { depth: 0.16, bevel: 0.025, tint: '#e4eadb' });
      return group(body, put(k.block(0.14, 0.34, 0.12, 'rust'), b.x1 - 0.38, b.cy, -0.1), rod(k, [b.x0 + 0.06, b.cy + 0.02, -0.05], [b.x0 + 0.1, b.cy + 0.02, -0.75], 0.035, 0.035, 'rust'));
    },

    'kiln-floor'(p, k) {
      const body = slab(k, p.pts, 1.1, 3.2, 'brick', '#e8c4ac'), r = k.rand(p.seed ?? 1), b = box2(p.pts), z = k.frontOf(body), out = group(body);
      body.userData.cover = { material: 'moss', amount: 0 };
      // Stone footing under the bricks, and rubble that has crept over the front edge.
      out.add(put(k.extrude([[17.12, 20.3], [23.6, 20.3], [23.6, 20.52], [17.02, 20.56]], 'sandstone', { depth: 0.3, bevel: 0.05, crag: 0.5, seed: 9 }), 0, 0, z));
      for (let i = 0; i < 12; i++) { const zed = 0.45 + r() * 0.5; out.add(put(k.block(0.24, 0.08, 0.12, 'brick', BRICKS[i % 5]!), b.x0 + 0.5 + r() * (b.w - 1), b.y1 + 0.02 - zed * 0.185, zed, (r() - 0.5) * 0.15, r() * 3)); }
      return out;
    },

    saggars(p, k) {
      const b = box2(p.pts), out = new THREE.Group(), n = 4, h = b.h / n;
      for (let i = 0; i < n; i++) {
        const y0 = b.y0 + i * h, y1 = y0 + h, [a0, c0] = spanAt(p.pts, y0 + 0.004), [a1, c1] = spanAt(p.pts, y1 - 0.004), lip = 0.018;
        const ring: Vec2[] = [[a0 + lip, y0], [c0 - lip, y0], [c0 - lip, y1 - 0.09], [c1, y1 - 0.075], [c1, y1], [a1, y1], [a1, y1 - 0.075], [a0 + lip, y1 - 0.09]];
        const m = revolve(k, ring, 'plaster', { tint: ['#e3b48c', '#d6a27c', '#ecc29c', '#cf9a76'][i]!, squash: 0.92, seg: 26 });
        out.add(shade(m, (x, y, z) => 0.86 + 0.16 * wob(x * 1.7, y * 2, z)));
      }
      return out;
    },

    /** Iron plate across the draught, seen end-on, with its hinge pins. */
    damper(p, k) {
      const { s, e, t1, a } = barOf(p), x = (s[0] + e[0]) / 2, y = (s[1] + e[1]) / 2, body = k.extrude(p.pts, 'paint', { depth: 1.7, bevel: 0.02, tint: '#e4eadb', cover: 'moss', coverAmount: 0 }), z = k.frontOf(body), out = group(body, put(k.block(0.34, t1 * 0.5, 0.05, 'rust'), x, y, z, a));
      for (const t of [-0.26, 0.26]) out.add(put(k.mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.05, 6), 'iron'), x + Math.cos(a) * t, y + Math.sin(a) * t, z + 0.01, 0, 0, Math.PI / 2));
      return out;
    },

    'brick-stack'(p, k) {
      const b = box2(p.pts), r = k.rand(p.seed ?? 1), body = k.extrude(p.pts, 'brick', { depth: p.depth ?? 1.1, bevel: 0.03, seed: p.seed, tint: '#f4d9c8' }), z = k.frontOf(body), out = group(body);
      for (let i = 0; i < 9; i++) out.add(put(brick(k, 0.24, 0.08, 0.12, BRICKS[Math.floor(r() * 5)]!), b.x0 + 0.18 + r() * (b.w - 0.36), b.y0 + 0.2 + r() * 0.5, z - 0.03, (r() - 0.5) * 0.06));
      return out;
    },

    'yard-barrel'(p, k) {
      const b = box2(p.pts), out = group(revolve(k, p.pts, 'wood', { tint: '#d8bd96', seg: 20 }));
      for (const y of [b.y0 + 0.17, b.cy - 0.12, b.cy + 0.14, b.y1 - 0.1]) { const [a, c] = spanAt(p.pts, y); out.add(put(k.mesh(new THREE.CylinderGeometry((c - a) / 2 - 0.002, (c - a) / 2 - 0.002, 0.05, 22, 1, true), 'iron'), (a + c) / 2, y, 0)); }
      out.add(put(k.mesh(new THREE.CylinderGeometry(b.w / 2 - 0.1, b.w / 2 - 0.1, 0.01, 18), 'soil', '#b3947a'), b.cx, b.y1 + 0.001, 0));
      return out;
    },
  },

  decor: {
    /** Far half of the shaft, turned from the same profile as the solid walls. Placed at 0, 0. */
    'kiln-back'(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1), ys: number[] = [], seg = 16, pos: number[] = [];
      for (let y = 20.9; y < 34.9; y += 0.5) ys.push(y);
      ys.push(34.9);
      const tri = (...q: P3[]) => { for (const v of q) pos.push(...v); };
      for (let j = 0; j + 1 < ys.length; j++) for (let i = 0; i < seg; i++) {
        const t0 = (i / seg) * Math.PI, t1 = ((i + 1) / seg) * Math.PI, a = onBack(ys[j]!, t0), b = onBack(ys[j]!, t1), c = onBack(ys[j + 1]!, t1), e = onBack(ys[j + 1]!, t0);
        tri(a, c, b); tri(a, e, c);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      out.add(shade(k.mesh(g, 'brick'), (x, y, z) => scorch(y, wob(x, y, z))));
      // Fire mouths round the foot, one still warm.
      for (const [t, warm] of [[0.85, false], [1.57, true], [2.3, false]] as const) {
        const p = onBack(21.4, t, 0.02), arch = put(new THREE.Group(), p[0], 21, p[2] + 0.04, 0, Math.PI / 2 - t);
        const hole: Vec2[] = [[-0.32, 0], [0.32, 0], [0.32, 0.42]];
        for (let i = 1; i < 8; i++) hole.push([Math.cos((i / 8) * Math.PI) * 0.32, 0.42 + Math.sin((i / 8) * Math.PI) * 0.32]);
        hole.push([-0.32, 0.42]);
        arch.add(put(k.extrude(hole, 'soil', { depth: 0.04, bevel: 0.005, tint: warm ? '#ff8a48' : '#4a3a34' }), 0, 0, 0.01));
        for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; arch.add(put(brick(k, 0.1, 0.17, 0.12, BRICKS[i % 5]!), Math.cos(a) * 0.4, 0.42 + Math.sin(a) * 0.4, 0.03, a - Math.PI / 2)); }
        if (warm) { arch.add(put(k.light('#ff7a30', { power: 1.5, reach: 5, halo: 1.9, flicker: true }), 0, 0.25, 0.2)); for (let i = 0; i < 9; i++) arch.add(put(k.boulder(0.06, 0.045, 0.05, 'soil', { seed: i + 3, tint: i % 2 ? '#ff9a50' : '#5a4038' }), (r() - 0.5) * 0.5, 0.04, 0.12 + r() * 0.12)); }
        out.add(arch);
      }
      return out;
    },

    /** Daylight falling down the shaft. Placed at 0, 0. */
    'light-shaft'() {
      const pos: number[] = [], col: number[] = [], top = 34.5, foot = 23.6, cols = 14, rows = 10;
      // Shallower than the far wall is anywhere, or the wall cuts the beams into hard shapes.
      for (const [mid, w, z, strength] of [[21.2, 1.5, -0.4, 0.13], [21.35, 0.9, -0.5, 0.1], [21.0, 0.7, -0.45, 0.07]] as const) {
        const at = (i: number, j: number) => {
          const u = i / cols, v = j / rows, y = top + (foot - top) * v, glow = Math.sin(Math.PI * u) ** 3 * strength * (1 - v) ** 1.4 * Math.min(1, v * 3);
          pos.push(mid + w * (u - 0.5) - (top - y) * 0.1, y, z);
          col.push(glow, 0.86 * glow, 0.6 * glow);
        };
        for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]] as const) at(i + a, j + b);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_v, i) => (i % 3 === 2 ? 1 : 0)), 3));
      return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    },

    /** Kiln shelves with raw pots nobody came back for. */
    'ware-rack'(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1), w = typeof d.opts?.width === 'number' ? d.opts.width : 1.6;
      for (const x of [-w / 2, w / 2]) out.add(put(k.block(0.07, 1.9, 0.07, 'wood', '#cdb48e'), x, 0.95, 0), put(k.block(0.07, 1.9, 0.07, 'wood', '#a98f6c'), x, 0.95, -0.4));
      for (let s = 0; s < 4; s++) {
        const y = 0.25 + s * 0.48;
        out.add(put(k.block(w + 0.15, 0.04, 0.5, 'wood', '#d8c09a'), 0, y, -0.2));
        for (let x = -w / 2 + 0.17; x < w / 2 - 0.1; x += 0.24) {
          if (r() < 0.25) continue;
          const q = 0.07 + r() * 0.03, h = 0.1 + r() * 0.17, belly = 0.8 + r() * 0.5, glazed = r() < 0.14;
          const pts = [[0, 0], [q * 0.7, 0], [q * belly, h * 0.45], [q * 0.75, h * 0.85], [q * 0.85, h], [q * 0.6, h * 0.95], [0, h * 0.8]].map(([a, b]) => new THREE.Vector2(a, b));
          out.add(put(k.mesh(new THREE.LatheGeometry(pts, 12), glazed ? 'ceramic' : 'plaster', glazed ? '#ffffff' : ['#e8d9c2', '#d9c4a8', '#e2b896'][Math.floor(r() * 3)]), x, y + 0.02, -0.12 - r() * 0.16, (r() - 0.5) * 0.06));
        }
      }
      return out;
    },

    /** Two clay chimney pots on the capped flue, one with a stork's nest. */
    'nest-pots'(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1), sticks: [P3, P3][] = [];
      const pot = (x: number, h: number, q: number) => put(k.mesh(new THREE.LatheGeometry([[0, 0], [q * 1.15, 0], [q * 1.15, 0.1], [q * 0.95, 0.16], [q * 0.82, h - 0.2], [q * 0.98, h - 0.16], [q * 1.02, h], [q * 0.8, h], [q * 0.74, h - 0.2], [0, h - 0.25]].map(([a, b]) => new THREE.Vector2(a, b)), 18), 'plaster', '#d9825a'), x, 0, 0);
      out.add(pot(-0.42, 0.95, 0.24), pot(0.38, 0.62, 0.22));
      for (let i = 0; i < 70; i++) { const a = r() * 6.28, q = 0.16 + r() * 0.2, y = 0.95 + r() * 0.2, b = a + 1.2 + r() * 0.8; sticks.push([[-0.42 + Math.cos(a) * q * 1.5, y, Math.sin(a) * q * 1.5], [-0.42 + Math.cos(b) * q * 1.6, y + (r() - 0.3) * 0.1, Math.sin(b) * q * 1.6]]); }
      for (const [a, b] of sticks) out.add(rod(k, a, b, 0.012, 0.008, 'bark', '#d8c3a6', 4));
      for (const x of [-0.5, -0.36]) out.add(put(k.mesh(new THREE.SphereGeometry(0.06, 8, 6), 'plaster', '#fff6e6'), x, 1.16, 0.05));
      return out;
    },

    /** Potter's kick wheel with a pot still half thrown. */
    'kick-wheel'(_d, k) {
      const out = new THREE.Group();
      for (const x of [-0.5, 0.5]) for (const z of [-0.35, 0.35]) out.add(put(k.block(0.08, 0.85, 0.08, 'wood', '#c9ab80'), x, 0.42, z));
      out.add(put(k.block(1.15, 0.07, 0.85, 'wood', '#dcc096'), 0, 0.86, 0), put(k.mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.09, 22), 'darkwood', '#d2b696'), 0, 0.2, 0), put(k.mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.8, 8), 'iron'), 0, 0.55, 0));
      out.add(put(k.mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 20), 'iron'), 0, 0.93, 0));
      out.add(put(k.mesh(new THREE.LatheGeometry([[0, 0], [0.12, 0], [0.17, 0.12], [0.15, 0.24], [0.17, 0.3], [0.13, 0.27], [0, 0.2]].map(([a, b]) => new THREE.Vector2(a, b)), 16), 'soil', '#d8b9a0'), 0, 0.95, 0, 0.1));
      return out;
    },

    /** Weeds rooted in brickwork. */
    'wall-weeds'(d, k) {
      const r = k.rand(d.seed ?? 1), list: number[][] = [];
      for (let i = 0; i < 26; i++) list.push([(r() - 0.5) * 0.4, (r() - 0.5) * 0.06, (r() - 0.5) * 0.2, Math.PI / 2 + (r() - 0.5) * 2.4, 0.16 + r() * 0.24, 0.035, (r() - 0.3) * 0.14]);
      return leaves(k, list, '#a9c268', '#d0a45c');
    },
  },
};
