import * as THREE from 'three';
import type { Vec2 } from '../../../shared/types.ts';
import type { ArtKit, LookModule } from '../kit.ts';
import { lift } from './planes.ts';

const num = (o: Record<string, unknown> | undefined, k: string, d: number) => (typeof o?.[k] === 'number' ? (o[k] as number) : d);
const group = (...o: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...o); return g; };
const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z = 0, rz = 0): T => { o.position.set(x, y, z); o.rotation.z = rz; return o; };
const flat = (k: ArtKit, pts: Vec2[], depth: number, m: Parameters<ArtKit['extrude']>[1], tint?: string, bevel = 0.02) => k.extrude(pts, m, { depth, bevel, tint });

/** One hanging rope of ice: fat at the top, wandering, thinning to a point. */
function column(k: ArtKit, r: () => number, h: number, w: number, tint: string): THREE.Mesh {
  const rows = Math.max(4, Math.round(h / 0.8)), around = 7, pos: number[] = [], idx: number[] = [];
  const drift = (r() - 0.5) * 0.5, wob = r() * 9;
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, y = -h * t, fat = w * (1 - 0.86 * t ** 1.7) * (0.86 + 0.24 * Math.sin(i * 1.9 + wob)), cx = drift * t * t + 0.05 * Math.sin(i * 1.3 + wob);
    for (let j = 0; j < around; j++) { const a = (j / around) * Math.PI * 2 + i * 0.35, q = fat * (0.85 + 0.3 * r()); pos.push(cx + Math.cos(a) * q, y + (r() - 0.5) * 0.12, Math.sin(a) * q * 0.8); }
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < around; j++) { const a = i * around + j, b = i * around + ((j + 1) % around), c = a + around, d = b + around; idx.push(a, b, d, a, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const hard = g.toNonIndexed();
  hard.computeVertexNormals();
  return k.mesh(hard, 'ice', tint);
}

/** Meshes that only this stretch uses. Keys match `look` in its section file. */
export const looks: LookModule = {
  pieces: {
    icerung(p, k) {
      const body = k.extrude(p.pts, 'wood', { depth: p.depth ?? 0.9, bevel: 0.02, tint: '#ffd9a4' });
      return body;
    },
    icicle: (p, k) => lift(k.extrude(p.pts, 'ice', { depth: p.depth ?? 0.4, bevel: 0.08, crag: 0.25, seed: p.seed, tint: '#eef8ff' }), 1.7),
    frozenbranch: (p, k) => k.extrude(p.pts, 'bark', { depth: p.depth ?? 0.2, bevel: 0.05, crag: 0.2, seed: p.seed, tint: '#d8c4ac', cover: 'snow', coverAmount: 0.45 }),
    frozentrunk(p, k) {
      const rad = 0.2, body = k.extrude(p.pts, 'bark', { depth: 0.62, bevel: 0.14, crag: 0.35, seed: p.seed, tint: '#dcc6ae', cover: 'snow', coverAmount: 0.35 });
      const a = p.pts[0]!, b = p.pts[3]!, end = k.mesh(new THREE.CylinderGeometry(rad * 0.86, rad * 0.86, 0.05, 14), 'wood', '#ffe0b0'), rim = k.mesh(new THREE.CylinderGeometry(rad * 0.4, rad * 0.4, 0.06, 12), 'wood', '#d8a870');
      const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, lean = Math.atan2(b[1] - a[1], b[0] - a[0]);
      for (const m of [end, rim]) put(m, x - 0.01, y, 0, lean);
      return group(body, end, rim);
    },
  },
  decor: {
    /** Wall of frozen water. Hangs from the origin. opts: width, height, tint. */
    icefall(d, k) {
      const r = k.rand((d.seed ?? 1) + 7), g = new THREE.Group(), w = num(d.opts, 'width', 6), h = num(d.opts, 'height', 8), v = num(d.opts, 'shade', 0.6);
      for (let x = -w / 2; x < w / 2; x += 0.42 + r() * 0.25) {
        const e = 1 - (Math.abs(x) / (w / 2)) ** 2 * 0.45, c = new THREE.Color(v * (0.85 + r() * 0.3), v * (0.95 + r() * 0.25), v * (1.05 + r() * 0.2));
        const y = (r() - 0.5) * 0.7, z = (r() - 0.5) * 0.7, fat = 0.36 + r() * 0.3;
        g.add(put(column(k, r, h * e * (0.62 + r() * 0.42), fat, `#${c.getHexString()}`), x, y, z));
        // A drift over each cut top.
        g.add(put(k.boulder(fat * (0.95 + r() * 0.2), fat * (0.5 + r() * 0.35), fat * 0.95, 'snow', { seed: Math.floor(r() * 999), tint: '#6f7e9c' }), x, y - 0.04, z, (r() - 0.5) * 0.5));
      }
      return g;
    },
    /** Rails of the ladder, half sunk in the slope. opts: dx, dy from foot to top. */
    ladderrails(d, k) {
      const dx = num(d.opts, 'dx', 2), dy = num(d.opts, 'dy', 2), g = new THREE.Group(), len = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
      for (const z of [-0.42, 0.36]) g.add(put(k.block(len + 0.3, 0.1, 0.07, 'darkwood', '#c8a890'), dx / 2 + Math.sin(a) * 0.01, dy / 2 - Math.cos(a) * 0.01, z, a));
      return g;
    },
    /** A trout that did not see winter coming. */
    fish(d, k) {
      const body = flat(k, [[-0.42, 0], [-0.25, -0.12], [0, -0.16], [0.24, -0.1], [0.4, -0.01], [0.38, 0.04], [0.22, 0.12], [0, 0.15], [-0.24, 0.1]], 0.14, 'ceramic', d.seed === 2 ? '#ffb48a' : '#e0f0d8', 0.05);
      const tail = flat(k, [[-0.38, 0], [-0.62, -0.17], [-0.55, 0], [-0.62, 0.18]], 0.03, 'ceramic', '#ff9a7a', 0.01), fin = flat(k, [[-0.05, 0.13], [0.1, 0.13], [-0.1, 0.25]], 0.03, 'ceramic', '#ff9a7a', 0.01);
      const eye = put(k.mesh(new THREE.SphereGeometry(0.028, 8, 6), 'iron', '#20242c'), 0.27, 0.03, 0.06), g = group(body, tail, fin, eye);
      for (let i = 0; i < 5; i++) g.add(put(k.mesh(new THREE.SphereGeometry(0.018, 6, 4), 'gold', '#ff9a6a'), -0.2 + i * 0.09, 0.03 + (i % 2) * 0.04, 0.066));
      return g;
    },
    /** Rowing boat, bow up, caught as the water stopped. Origin is its middle. */
    rowboat(_d, k) {
      const g = group(k.extrude([[-1.42, 0.36], [-1.3, -0.1], [-1.05, -0.38], [-0.5, -0.52], [0.5, -0.5], [1.12, -0.24], [1.5, 0.2], [1.72, 0.66], [1.1, 0.4], [0.3, 0.27], [-0.6, 0.27]], 'paint', { depth: 1, bevel: 0.2, tint: '#d8624a' }));
      const rail: [number, number, number][] = [[-1.42, 0.37, 0.12], [-0.6, 0.28, 0.42], [0.3, 0.28, 0.44], [1.1, 0.41, 0.3], [1.72, 0.67, 0]];
      g.add(k.tube(rail, 0.05, 'wood', '#ffe0b0'));
      for (const [drop, tint] of [[0.2, '#f4e2bc'], [0.42, '#a8442f']] as const) g.add(k.tube(rail.map(([x, y, z], i) => [x * (1 - drop * 0.16), y - drop * (i === 0 || i === 4 ? 0.7 : 1), z * (1 - drop * 0.15) + 0.05] as [number, number, number]), 0.022, 'paint', tint));
      return g;
    },
    oar(_d, k) {
      return group(put(k.mesh(new THREE.CylinderGeometry(0.03, 0.035, 2, 8), 'wood', '#ffd9a8'), 0, 0), put(flat(k, [[-0.05, 0], [0.05, 0], [0.12, 0.25], [0.12, 0.7], [0, 0.78], [-0.12, 0.7], [-0.12, 0.25]], 0.04, 'paint', '#e07a5a'), 0, 0.95));
    },
    /** Skates hung up by their laces. */
    skates(_d, k) {
      const g = new THREE.Group();
      for (const [x, y, a] of [[-0.14, -0.75, 0.15], [0.16, -0.9, -0.2]] as const) {
        const s = group(flat(k, [[-0.13, 0], [0.2, 0], [0.22, 0.09], [0.06, 0.16], [0.04, 0.36], [-0.13, 0.36]], 0.13, 'cloth', '#b8604a', 0.03), put(k.block(0.42, 0.03, 0.015, 'iron', '#dfe8ff'), 0.04, -0.09), put(k.block(0.02, 0.09, 0.02, 'iron'), -0.07, -0.045), put(k.block(0.02, 0.09, 0.02, 'iron'), 0.12, -0.045), put(k.block(0.2, 0.06, 0.15, 'cloth', '#fff0dc'), -0.045, 0.37));
        g.add(put(s, x, y, 0, a), k.tube([[0, 0, 0], [x * 0.4, y * 0.3, 0.02], [x - 0.04, y + 0.38, 0]], 0.009, 'cloth', '#fff0dc'));
      }
      return g;
    },
    /** Fir bent under snow. Origin is the foot. */
    snowfir(d, k) {
      const r = k.rand((d.seed ?? 1) + 3), g = group(put(k.mesh(new THREE.CylinderGeometry(0.05, 0.11, 0.9, 7), 'bark'), 0, 0.35)), h = num(d.opts, 'height', 2.8);
      for (let i = 0; i < 6; i++) {
        const t = i / 6, w = (1 - t) * h * 0.3 + 0.1, y = 0.45 + t * (h - 0.5), c = k.mesh(new THREE.ConeGeometry(w, h * 0.27, 9), 'moss', '#46685e');
        c.rotation.y = r() * 3; put(c, (r() - 0.5) * 0.05, y, 0, (r() - 0.5) * 0.1);
        const s = k.mesh(new THREE.ConeGeometry(w * 0.86, h * 0.2, 9), 'snow'); s.rotation.y = r() * 3; put(s, c.position.x, y + h * 0.055, 0.02, c.rotation.z);
        g.add(c, s);
      }
      return g;
    },
    /** Glowing chips deep in the ice, so the chute reads at night. */
    coldlight: (d, k) => k.light(typeof d.opts?.tint === 'string' ? d.opts.tint : '#7fd4ff', { power: num(d.opts, 'power', 0.7), reach: num(d.opts, 'reach', 5), halo: num(d.opts, 'halo', 0) }),
  },
};
