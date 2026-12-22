import * as THREE from 'three';
import type { Piece, Vec2 } from '../../../shared/types.ts';
import type { ArtKit, LookModule } from '../kit.ts';
import { type P3, barOf, box2, group, leaves, plate, put, revolve, rod, shade, woodTint } from './01-allotment.ts';

/** Old white ironwork gone slightly green. Anything this colour can be hooked. */
export const IRONWORK = '#e4eadb';
const RUSTY = new THREE.Color('#8a4e32');
/** The frame behind the play plane is duller, so it never passes for a handhold. */
const FAR_IRON = '#7f958f';
/** Rust blooms on painted iron. */
export const rusted = <T extends THREE.Mesh>(m: T, much = 0.62) => shade(m, (x, y, z) => (Math.sin(x * 11 + z * 5) * Math.sin(y * 13 + x * 4) + 0.3 * Math.sin(x * 31 + y * 23) > much ? RUSTY : 1));

/** A cast bar with a collar, bolts and a leaf curl on the back. */
function ironBar(p: Piece, k: ArtKit) {
  if (p.pts.length !== 4) return rusted(k.extrude(p.pts, 'paint', { depth: p.depth ?? 0.2, bevel: 0.015, tint: IRONWORK }));
  const { s, e, t1, a, len } = barOf(p), d = Math.max(p.depth ?? 0.13, 0.12), body = rusted(k.extrude(p.pts, 'paint', { depth: d, bevel: 0.02, tint: IRONWORK })), out = group(body);
  const at = (t: number, z = 0): P3 => [s[0] + (e[0] - s[0]) * t, s[1] + (e[1] - s[1]) * t, z];
  if (len < 0.3) return out;
  for (const t of [0.12, 0.88]) { const c = put(k.block(0.07, t1 * 0.98, d + 0.05, 'paint', '#cfd8c6'), ...at(t)); c.rotation.z = a; out.add(c); }
  // Stay that runs back to the frame behind, so it does not float.
  out.add(rusted(rod(k, at(0.5, -0.04), [at(0.5)[0] + 0.12, at(0.5)[1] + 0.5, -1.9], 0.024, 0.024, 'paint', FAR_IRON), 0.95));
  const curl: P3[] = [];
  for (let i = 0; i <= 14; i++) { const q = (i / 14) * Math.PI * 2.6, r = 0.2 * (1 - i / 17); curl.push([at(0.5)[0] + Math.cos(q) * r - 0.05, at(0.5)[1] + 0.21 + Math.sin(q) * r, -0.17]); }
  out.add(rusted(k.tube(curl, 0.016, 'paint', IRONWORK)));
  return out;
}

/** Sheet of old glass in a thin iron frame. Cracks run across it. */
function pane(p: Piece, k: ArtKit) {
  const { s, e, t1, a } = barOf(p), d = p.depth ?? 1.2, r = k.rand((p.seed ?? 1) + 4), out = group(), upright = Math.abs(Math.sin(a)) > 0.8;
  const glass = k.extrude(p.pts, 'glass', { depth: d, bevel: 0.012, tint: '#cfeee2' });
  out.add(glass);
  const zf = k.frontOf(glass);
  const at = (t: number, z: number, n = 0): P3 => [s[0] + (e[0] - s[0]) * t - Math.sin(a) * n, s[1] + (e[1] - s[1]) * t + Math.cos(a) * n, z];
  for (const z of [zf - 0.015, zf - d * 0.5, zf - d + 0.02]) out.add(rusted(rod(k, at(0, z), at(1, z), t1 * 0.36, t1 * 0.36, 'paint', IRONWORK, 6)));
  for (const t of upright ? [0.02, 0.5] : [0.015, 0.35, 0.68, 0.985]) out.add(rusted(rod(k, at(t, zf - 0.02), at(t, zf - d + 0.02), 0.026, 0.026, 'paint', IRONWORK, 6)));
  // Cracks as hairline slivers on the top face.
  for (let i = 0; i < 5; i++) {
    let t = 0.3 + r() * 0.5, z = zf - d * (0.2 + r() * 0.6);
    for (let j = 0; j < 4; j++) { const t2 = t + (r() - 0.5) * 0.3, z2 = z + (r() - 0.5) * 0.4; if (t2 < 0.05 || t2 > 0.95 || z2 > zf - 0.05 || z2 < zf - d + 0.05) break; out.add(rod(k, at(t, z, t1 * 0.5), at(t2, z2, t1 * 0.5), 0.004, 0.004, 'paint', '#ffffff', 4)); t = t2; z = z2; }
  }
  return out;
}

/** Staging: slatted boards on iron brackets. */
function slats(p: Piece, k: ArtKit) {
  const b = box2(p.pts), d = p.depth ?? 1.2, r = k.rand((p.seed ?? 1) + 7), out = group(), n = Math.max(3, Math.round(d / 0.2)), w = d / n;
  for (let i = 0; i < n; i++) {
    const m = k.extrude(p.pts, 'wood', { depth: w - 0.035, bevel: 0.016, seed: (p.seed ?? 1) + i, tint: i === 0 ? '#e0cba6' : woodTint(r), cover: 'moss', coverAmount: i > 1 ? 0.25 : 0 });
    m.position.z = i === 0 ? 0 : 0.03 - i * w;
    out.add(m);
  }
  for (const x of [b.x0 + 0.2, b.x1 - 0.2]) {
    out.add(rusted(k.tube([[x, b.y0 - 0.02, -0.12], [x, b.y0 - 0.12, -d * 0.4], [x, b.y0 - 0.42, -d * 0.8], [x, b.y0 - 0.6, -d - 0.25]], 0.028, 'paint', FAR_IRON), 0.95));
    out.add(rusted(put(k.block(0.07, 0.05, d, 'paint', IRONWORK), x, b.y0 - 0.02, -d / 2 + 0.02)));
  }
  return out;
}

export const looks: LookModule = {
  pieces: {
    'iron-bar': ironBar,
    'greenhouse-pane': pane,
    'staging-slats': slats,

    'potting-bench'(p, k) {
      const b = box2(p.pts), d = p.depth ?? 1.3, r = k.rand(p.seed ?? 1), body = k.extrude(p.pts, 'wood', { depth: d, bevel: 0.045, seed: p.seed, tint: '#b89c78', cover: 'moss', coverAmount: 0 }), z = k.frontOf(body), out = group(body);
      const w = b.w - 0.16, foot = 9;
      out.add(put(k.block(b.w - 0.02, 0.12, 0.05, 'wood', '#ead4ac'), b.cx, b.y1 - 0.07, z + 0.012));
      // Drawer row, then planked doors.
      for (let i = 0; i < 3; i++) {
        const x = b.x0 + 0.1 + (w * (i + 0.5)) / 3, open = i === 1 ? 0.05 : 0.012;
        out.add(put(k.block(w / 3 - 0.05, 0.22, 0.05, 'wood', woodTint(r)), x, b.y1 - 0.28, z + open), put(k.mesh(new THREE.SphereGeometry(0.03, 8, 6), 'brass'), x, b.y1 - 0.28, z + open + 0.045));
      }
      for (let i = 0; i < 9; i++) out.add(put(k.block(w / 9 - 0.015, 0.62, 0.03, 'paint', ['#8fae9d', '#86a594', '#98b7a5'][i % 3]!), b.x0 + 0.1 + (w * (i + 0.5)) / 9, foot + 0.35, z + 0.006 + r() * 0.01));
      for (const x of [b.x0 + 0.52, b.x1 - 0.55]) for (const y of [0.18, 0.54]) out.add(put(k.block(0.3, 0.035, 0.02, 'iron'), x, foot + y, z + 0.03));
      return out;
    },

    'dwarf-wall'(p, k) {
      const b = box2(p.pts), body = k.extrude(p.pts, 'brick', { depth: p.depth ?? 1.1, bevel: 0.03, seed: p.seed, tint: '#f2d8c8', cover: 'moss', coverAmount: 0.3 }), z = k.frontOf(body);
      return group(body, put(k.block(0.36, 0.09, 0.03, 'sandstone'), b.cx, b.y0 + 0.2, z), rusted(rod(k, [b.cx - 0.02, b.y1 - 0.12, -0.5], [b.cx - 0.06, b.y1 + 0.7, -0.62], 0.025, 0.02, 'paint', FAR_IRON)));
    },

    'greenhouse-gutter'(p, k) {
      const b = box2(p.pts), body = rusted(k.extrude(p.pts, 'paint', { depth: p.depth ?? 0.7, bevel: 0.05, tint: IRONWORK }), 0.7), z = k.frontOf(body), out = group(body);
      const [bl, br] = [p.pts[0]!, p.pts[1]!], tilt = Math.atan2(br[1] - bl[1], br[0] - bl[0]);
      // Cast flowers along the face, inside the outline.
      for (let i = 0; i < 5; i++) {
        const t = (i + 0.5) / 5, x = b.x0 + 0.12 + (b.w - 0.24) * t, y = bl[1] + 0.14 + (br[1] - bl[1]) * t, f = put(new THREE.Group(), x, y, z + 0.005, tilt);
        for (let j = 0; j < 6; j++) { const a = (j / 6) * Math.PI * 2, q = k.mesh(new THREE.SphereGeometry(0.03, 6, 4), 'paint', '#d2dcc8'); q.scale.set(1.2, 0.7, 0.5); f.add(put(q, Math.cos(a) * 0.045, Math.sin(a) * 0.045, 0, a)); }
        f.add(k.mesh(new THREE.SphereGeometry(0.02, 6, 4), 'brass'));
        out.add(f);
      }
      // It hangs off the old frame on two arms.
      for (const x of [b.x0 + 0.4, b.x1 - 0.3]) out.add(rusted(k.tube([[x, b.y0 + 0.05, -0.3], [x, b.y0 - 0.35, -0.7], [x + 0.15, b.y0 - 0.9, -1.4], [x + 0.5, b.y0 - 1.2, -2]], 0.035, 'paint', FAR_IRON), 0.95));
      return out;
    },

    'greenhouse-finial'(p, k) {
      const b = box2(p.pts);
      return group(revolve(k, p.pts, 'paint', { tint: IRONWORK, seg: 12 }), put(k.mesh(new THREE.TorusGeometry(0.065, 0.014, 6, 14), 'brass'), b.cx, b.y0 + 0.16, 0, 0, 0, Math.PI / 2));
    },
  },

  decor: {
    /** The fan gable of the palm house, slid sideways. Origin is the middle of its sill. */
    palmhouse(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1), hw = 3.55, wall = 5, rise = 4.6;
      const edge = (a: number, q = 1): Vec2 => [Math.cos(a) * hw * q, wall + Math.sin(a) * rise * q];
      const iron = (a: P3, b: P3, rad: number) => out.add(rusted(rod(k, a, b, rad, rad, 'paint', FAR_IRON, 6)));
      const arc = (q: number, z: number, rad: number, from = 0, to = Math.PI) => { const pts: P3[] = []; for (let i = 0; i <= 18; i++) { const [x, y] = edge(from + ((to - from) * i) / 18, q); pts.push([x, y, z]); } out.add(rusted(k.tube(pts, rad, 'paint', FAR_IRON))); };
      for (const z of [0, -1.9]) {
        const front = z === 0;
        for (const x of [-hw, hw]) iron([x, 0, z], [x, wall, z], 0.075);
        arc(1, z, 0.075);
        arc(0.36, z, 0.045);
        if (front) arc(0.7, z, 0.03, 0.35, Math.PI);
        // Fan bars. A few have snapped short.
        for (let i = 1; i < 12; i++) { const a = (i / 12) * Math.PI, q = front && (i === 2 || i === 3 || i === 8) ? 0.55 + r() * 0.2 : 1, p = edge(a, 0.36), e = edge(a, q); iron([p[0], p[1], z], [e[0], e[1], z], i % 3 === 0 ? 0.04 : 0.022); }
        for (let i = 1; i < 8; i++) { const x = -hw + (2 * hw * i) / 8; if (front && (i === 3 || i === 4)) { iron([x, wall - 1.4 - r(), z], [x, wall, z], 0.026); continue; } iron([x, 0, z], [x, wall, z], i % 4 === 0 ? 0.05 : 0.026); }
        for (const y of [0.05, 1.25, 2.5, 3.75, wall]) iron([-hw, y, z], [hw, y, z], y === wall || y < 0.1 ? 0.06 : 0.024);
      }
      for (const a of [0, 0.25, 0.5, 0.75, 1]) { const [x, y] = edge(a * Math.PI); iron([x, y, 0], [x, y, -1.9], 0.045); }
      // What is left of the glass.
      for (let i = 0; i < 12; i++) for (const [q0, q1] of [[0.37, 0.69], [0.71, 0.98]] as const) {
        if (r() < 0.42) continue;
        const a = (i / 12) * Math.PI + 0.02, b = ((i + 1) / 12) * Math.PI - 0.02, all: Vec2[] = [edge(a, q0), edge(a, q1), edge((a + b) / 2, q1), edge(b, q1), edge(b, q0)], keep = r() < 0.35 ? all.slice(0, 3) : all;
        out.add(plate(k, keep, -0.01, 0.02, 'glass', ['#cdeade', '#dff2e2', '#bfe0dc'][i % 3]));
      }
      for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) {
        if (r() < 0.5 || ((i === 3 || i === 4) && j < 2)) continue;
        const x = -hw + (2 * hw * i) / 8 + 0.03, w = (2 * hw) / 8 - 0.06, y = 0.08 + j * 1.25, h = 1.18, all: Vec2[] = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], cut = r();
        out.add(plate(k, cut < 0.25 ? [all[0]!, all[1]!, [x + w, y + h * 0.4], [x + w * 0.3, y + h * 0.7]] : cut < 0.4 ? [all[1]!, all[2]!, all[3]!] : all, -0.01, 0.02, 'glass', ['#cdeade', '#dff2e2', '#bfe0dc'][(i + j) % 3]));
      }
      // Lantern on top, hanging on by a bolt.
      const cap = put(new THREE.Group(), 0.15, wall + rise + 0.02, -0.9, 0.16);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; cap.add(rusted(rod(k, [Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55], [Math.cos(a) * 0.55, 0.62, Math.sin(a) * 0.55], 0.025, 0.025, 'paint', FAR_IRON, 6)), rusted(k.tube([[Math.cos(a) * 0.6, 0.62, Math.sin(a) * 0.6], [Math.cos(a) * 0.42, 0.95, Math.sin(a) * 0.42], [0, 1.18, 0]], 0.022, 'paint', FAR_IRON))); }
      for (const [y, q] of [[0, 0.56], [0.62, 0.62]] as const) cap.add(put(k.mesh(new THREE.TorusGeometry(q, 0.035, 6, 24), 'paint', FAR_IRON), 0, y, 0, 0, 0, Math.PI / 2));
      cap.add(put(k.mesh(new THREE.SphereGeometry(0.09, 10, 8), 'brass', '#b9a78a'), 0, 1.24, 0), rod(k, [0, 1.28, 0], [0, 1.62, 0], 0.025, 0.006, 'brass', '#b9a78a'));
      out.add(cap);
      return out;
    },

    /** Tall palm that died indoors. */
    palm(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1), h = 4.4, pts: P3[] = [];
      for (let i = 0; i <= 9; i++) { const t = i / 9; pts.push([Math.sin(t * 1.8) * 0.55, t * h, Math.sin(t * 3) * 0.1]); }
      out.add(k.tube(pts, 0.13, 'bark', '#e0c9a8'));
      for (let i = 1; i < 26; i++) { const t = i / 26, x = Math.sin(t * 1.8) * 0.55, ring = put(k.mesh(new THREE.TorusGeometry(0.135, 0.018, 5, 12), 'bark', '#b99f80'), x, t * h, Math.sin(t * 3) * 0.1, 0, 0, Math.PI / 2 - 0.2); out.add(ring); }
      const top: P3 = pts.at(-1)!, list: number[][] = [], fresh: number[][] = [];
      for (let i = 0; i < 13; i++) {
        const a = (i / 13) * Math.PI * 2 + r() * 0.3, len = 1.5 + r() * 0.7, alive = i % 4 === 0, spine: P3[] = [];
        for (let j = 0; j <= 7; j++) { const t = j / 7, lift = alive ? 0.9 : 0.45; spine.push([top[0] + Math.cos(a) * len * (t - 0.25 * t * t), top[1] + lift * t * 1.4 - (alive ? 1.5 : 2.5) * t * t, top[2] + Math.sin(a) * len * 0.5 * t]); }
        out.add(k.tube(spine, 0.018, alive ? 'leaf' : 'bark', alive ? '#b7c878' : '#dcb987'));
        for (let j = 1; j < 22; j++) { const t = j / 22, q = Math.min(6, Math.floor(t * 7)), f = t * 7 - q, m = spine[q]!, n = spine[q + 1]!, x = m[0] + (n[0] - m[0]) * f, y = m[1] + (n[1] - m[1]) * f, z = m[2] + (n[2] - m[2]) * f, way = Math.atan2(n[1] - m[1], n[0] - m[0]); for (const s of [-1, 1]) (alive ? fresh : list).push([x, y, z, way + s * (0.75 + r() * 0.3) - 0.25 * s, 0.42 * Math.sin(Math.PI * Math.min(1, t + 0.18)) + 0.05, 0.035, s * 0.1]); }
      }
      out.add(leaves(k, list, '#d9ac62', '#9a7440'));
      out.add(leaves(k, fresh, '#a9c268', '#6d8a3e'));
      return out;
    },

    /** Stepped stand of small pots, most with nothing growing in them. */
    staging(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1), w = 2.6, green: number[][] = [];
      for (let s = 0; s < 3; s++) {
        const y = 0.75 + s * 0.42, z = -s * 0.36;
        out.add(put(k.block(w, 0.05, 0.32, 'wood', woodTint(r)), 0, y, z));
        for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) out.add(put(k.block(0.06, y, 0.06, 'wood', '#c3a981'), x, y / 2, z));
        for (let i = 0; i < 9; i++) {
          if (r() < 0.22) continue;
          const x = -w / 2 + 0.2 + (i * (w - 0.4)) / 8, q = 0.075 + r() * 0.03, fallen = r() < 0.12, pot = put(k.mesh(new THREE.LatheGeometry([[0, 0], [q * 0.7, 0], [q * 0.95, q * 1.5], [q * 1.1, q * 1.5], [q * 1.1, q * 1.9], [q * 0.9, q * 1.9], [q * 0.85, q * 1.6], [0, q * 1.6]].map(([a, b]) => new THREE.Vector2(a, b)), 12), 'plaster', ['#d9825a', '#c9714b', '#e09268'][i % 3]), x, y + 0.025 + (fallen ? q : 0), z, fallen ? 1.5 : (r() - 0.5) * 0.08);
          out.add(pot);
          if (!fallen && r() < 0.5) for (let j = 0; j < 7; j++) green.push([x, y + q * 1.7, z, Math.PI / 2 + (r() - 0.5) * 2.2, 0.12 + r() * 0.16, 0.035, (r() - 0.5) * 0.1]);
        }
      }
      if (green.length) out.add(leaves(k, green, '#a9c268', '#c79a55'));
      return out;
    },

    /** Wire basket on a chain. Origin is the hook. */
    'hanging-basket'(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1), len = typeof d.opts?.length === 'number' ? d.opts.length : 1, list: number[][] = [];
      for (const a of [0.4, 2.5, 4.6]) out.add(rod(k, [0, -len * 0.45, 0], [Math.cos(a) * 0.26, -len, Math.sin(a) * 0.26], 0.007, 0.007, 'iron', undefined, 4));
      out.add(rod(k, [0, 0, 0], [0, -len * 0.45, 0], 0.009, 0.009, 'iron', undefined, 4), put(k.mesh(new THREE.TorusGeometry(0.27, 0.014, 6, 20), 'iron'), 0, -len, 0, 0, 0, Math.PI / 2));
      const bowl = put(k.mesh(new THREE.SphereGeometry(0.26, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 'moss', '#cbb98a'), 0, -len, 0);
      out.add(bowl);
      for (let i = 0; i < 90; i++) { const a = r() * Math.PI * 2, q = 0.1 + r() * 0.24, drop = r() ** 2 * 0.75; list.push([Math.cos(a) * q, -len + 0.06 - drop, Math.sin(a) * q, -Math.PI / 2 + (r() - 0.5) * 2.4, 0.09 + r() * 0.08, 0.05, 0.05]); }
      out.add(leaves(k, list, d.opts?.dead ? '#d3a35c' : '#a4bf62', d.opts?.dead ? '#94683a' : '#627f3a'));
      return out;
    },

    /** Broken glass on the floor. */
    shards(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1);
      for (let i = 0; i < 9; i++) { const s = 0.1 + r() * 0.2, m = k.extrude([[0, 0], [s, s * 0.15], [s * 0.6, s * (0.6 + r() * 0.6)]], 'glass', { depth: 0.012, bevel: 0.002, tint: '#d6f0e4' }); out.add(put(m, (r() - 0.5) * 1.4, 0, (r() - 0.5) * 0.7, (r() - 0.5) * 0.8, r() * 2, -0.9 + r() * 1.1)); }
      return out;
    },

    /** Creeper growing up from the origin over whatever is behind it. */
    vinewall(d, k) {
      const out = new THREE.Group(), r = k.rand(d.seed ?? 1), w = typeof d.opts?.width === 'number' ? d.opts.width : 2, h = typeof d.opts?.height === 'number' ? d.opts.height : 2.5, list: number[][] = [];
      for (let i = 0; i < 7; i++) {
        let x = (r() - 0.5) * w * 0.4, y = 0;
        const pts: P3[] = [[x, y, 0]];
        while (y < h * (0.5 + r() * 0.6)) { x += (r() - 0.5) * 0.5; y += 0.2 + r() * 0.2; pts.push([x, y, (r() - 0.5) * 0.08]); for (let j = 0; j < 7; j++) list.push([x + (r() - 0.5) * 0.3, y + (r() - 0.5) * 0.3, 0.04, -Math.PI / 2 + (r() - 0.5) * 2.6, 0.1 + r() * 0.07, 0.085, 0.03]); }
        if (pts.length > 1) out.add(k.tube(pts, 0.014, 'bark', '#cbb59a'));
      }
      out.add(leaves(k, list, '#a7c065', '#5f7d3a'));
      return out;
    },
  },
};
