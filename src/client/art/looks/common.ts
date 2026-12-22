/**
 * Looks any stretch can use.
 *
 * PIECES (solid). All take `depth`, `seed` and opts.tint (CSS colour). Rocky ones also take
 * opts.crag (0 to 1), opts.cover ('moss' | 'snow' | 'soil' | any material) and opts.coverAmount (0 to 1).
 *   rock       warm sandstone boulder or ledge       granite    speckled grey boulder
 *   slate      dark layered rock                     mossrock   granite with moss on top
 *   soil       earth with turf on top                snow       packed snow
 *   ice        clear blue ice                        plank      board with nails, grain along its length
 *   beam       heavy squared timber with iron straps log        round trunk with bark and cut ends
 *   pipe       round iron pipe with collars (opts.material: 'iron' | 'rust' | 'brass')
 *   girder     riveted I-beam (opts.material)        brick      coursed brickwork with a few proud bricks
 *   plaster    painted wall with a brick patch       cloth      padded fabric (cushions, awnings, sacks)
 *   metal      plain plate (opts.material)           glass      pane with a frame
 *   ceramic    glazed solid
 *
 * DECOR (no collision). Origin is the base, sitting on y = 0, unless noted. `scale` 1 is life size.
 *   grass      tuft, opts.dry for straw              stones     scatter of pebbles, opts.material
 *   shrub      leafy bush, opts.tint                 fern       arching fronds
 *   deadbranch bare branch growing up                roots      hangs down from the origin
 *   flowers    stems with blooms, opts.tint          mushrooms  small cluster
 *   crate      slatted box, 0.7 m                    barrel     0.8 m tall, iron hoops
 *   bucket     0.35 m                                sack       slumped sack
 *   lantern    standing lantern with a warm glow     hanglantern  hangs from the origin on a short chain
 *   boulder    opts.w, opts.h, opts.d, opts.material, opts.cover. Centred on the origin
 *   ivy        hangs down from the origin, opts.length    icicles  hang from the origin, opts.width
 *   snowdrift  low mound, opts.width                 rope       sagging rope from the origin to opts.dx, opts.dy, opts.sag
 *   reeds      cattails, for the edge of water   glowjar    small jar of light, opts.tint
 *   post       fence post, opts.height               ladder     leaning ladder, opts.height
 */
import * as THREE from 'three';
import type { Piece } from '../../../shared/types.ts';
import type { ArtKit, LookModule, MaterialName, PieceBuilder } from '../kit.ts';
import { longAxis } from '../solid.ts';
import { lift } from './planes.ts';

type Opts = Record<string, number | string | boolean> | undefined;
const num = (o: Opts, k: string, d: number) => (typeof o?.[k] === 'number' ? (o[k] as number) : d);
const str = (o: Opts, k: string) => (typeof o?.[k] === 'string' ? (o[k] as string) : undefined);
const matOf = (o: Opts, d: MaterialName) => (str(o, 'material') as MaterialName | undefined) ?? d;

/** Rocky solid. Tints wander a little from piece to piece so a pile never looks stamped. */
const stone = (material: MaterialName, crag: number, depth: number, cover?: MaterialName, amount = 0.6): PieceBuilder => (p, k) => {
  const r = k.rand((p.seed ?? hash(p.id)) + 3), v = 0.9 + r() * 0.16, warm = (r() - 0.5) * 0.06;
  const tint = new THREE.Color(str(p.opts, 'tint') ?? '#ffffff').multiply(new THREE.Color(v + warm, v, v - warm));
  return k.extrude(p.pts, material, {
    depth: p.depth ?? depth, crag: num(p.opts, 'crag', crag), seed: p.seed ?? hash(p.id), tint: `#${tint.getHexString()}`,
    cover: (str(p.opts, 'cover') as MaterialName | undefined) ?? cover, coverAmount: num(p.opts, 'coverAmount', amount),
  });
};

const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) >>> 0; return h % 9973; };

/** A frame along the longest edge: centre, direction, length and thickness. */
function frame(p: Piece) {
  const a = longAxis(p.pts), c = Math.cos(a), s = Math.sin(a);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, y] of p.pts) { const u = x * c + y * s, v = y * c - x * s; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const at = (u: number, v: number): [number, number] => [u * c - v * s, u * s + v * c];
  return { a, u0, u1, v0, v1, len: u1 - u0, thick: v1 - v0, at };
}

function group(...o: THREE.Object3D[]) { const g = new THREE.Group(); g.add(...o); return g; }
function put<T extends THREE.Object3D>(o: T, x: number, y: number, z: number, rz = 0): T { o.position.set(x, y, z); o.rotation.z = rz; return o; }

/** Changes brightness and hue along a mesh by height, from its lowest point to its highest. */
function fade(m: THREE.Mesh, low: string, high: string): THREE.Mesh {
  const g = m.geometry, p = g.getAttribute('position'), c = g.getAttribute('color'), a = new THREE.Color(low), b = new THREE.Color(high), t = new THREE.Color();
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  for (let i = 0; i < p.count; i++) { t.copy(a).lerp(b, (p.getY(i) - min.y) / Math.max(1e-3, max.y - min.y)); c.setXYZ(i, c.getX(i) * t.r, c.getY(i) * t.g, c.getZ(i) * t.b); }
  return m;
}

/** Collects loose triangles with soft upward normals, for foliage. */
class Leaves {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, n: THREE.Vector3) { for (const v of [a, b, c]) { this.pos.push(v.x, v.y, v.z); this.nor.push(n.x, n.y, n.z); } }
  /** A tapering blade that bends as it goes. */
  blade(base: THREE.Vector3, dir: THREE.Vector3, len: number, width: number, droop: number, side: THREE.Vector3) {
    const n = new THREE.Vector3(dir.x * 0.4, 0.75, 0.55).normalize(), p: THREE.Vector3[][] = [];
    for (let i = 0; i <= 3; i++) {
      const t = i / 3, c = base.clone().addScaledVector(dir, len * t); c.y -= droop * len * t * t;
      const w = side.clone().multiplyScalar(width * (1 - t * 0.92) * 0.5);
      p.push([c.clone().sub(w), c.clone().add(w)]);
    }
    for (let i = 0; i < 3; i++) { this.tri(p[i]![0]!, p[i]![1]!, p[i + 1]![1]!, n); if (i < 2) this.tri(p[i]![0]!, p[i + 1]![1]!, p[i + 1]![0]!, n); }
  }
  /** A pointed leaf folded along its middle. */
  leaf(base: THREE.Vector3, dir: THREE.Vector3, side: THREE.Vector3, len: number, width: number, n: THREE.Vector3) {
    const tip = base.clone().addScaledVector(dir, len), mid = base.clone().addScaledVector(dir, len * 0.45), w = side.clone().multiplyScalar(width / 2);
    this.tri(base, mid.clone().add(w), tip, n); this.tri(base, tip, mid.clone().sub(w), n.clone().multiplyScalar(0.92));
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    return g;
  }
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function branch(k: ArtKit, r: () => number, from: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, depth: number, material: MaterialName, out: THREE.Object3D[], tint?: string) {
  const pts: [number, number, number][] = [[from.x, from.y, from.z]], p = from.clone(), d = dir.clone().normalize();
  const kids: [THREE.Vector3, THREE.Vector3][] = [];
  for (let i = 0; i < 4; i++) {
    d.add(V((r() - 0.5) * 0.55, (r() - 0.35) * 0.4, (r() - 0.5) * 0.4)).normalize();
    p.addScaledVector(d, len / 4);
    pts.push([p.x, p.y, p.z]);
    if (depth > 0 && i > 0 && r() < 0.85) kids.push([p.clone(), d.clone().add(V((r() - 0.5) * 2, (r() - 0.3) * 1.2, (r() - 0.5) * 1.1))]);
  }
  const m = k.tube(pts, rad, material, tint), pos = m.geometry.getAttribute('position');
  // Taper toward the tip.
  const tip = V(...pts[4]!), root = from;
  for (let i = 0; i < pos.count; i++) {
    const v = V(pos.getX(i), pos.getY(i), pos.getZ(i));
    let best = Infinity, on = root, t = 0;
    for (let j = 0; j < 4; j++) {
      const a = V(...pts[j]!), b = V(...pts[j + 1]!), ab = b.clone().sub(a), q = Math.max(0, Math.min(1, v.clone().sub(a).dot(ab) / ab.lengthSq())), c = a.addScaledVector(ab, q), e = c.distanceToSquared(v);
      if (e < best) { best = e; on = c; t = (j + q) / 4; }
    }
    v.sub(on).multiplyScalar(1 - 0.62 * t).add(on);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  void tip;
  out.push(m);
  for (const [at, way] of kids) branch(k, r, at, way, len * (0.45 + r() * 0.2), rad * 0.55, depth - 1, material, out, tint);
}

const lanternBody = (k: ArtKit) => {
  const parts: THREE.Object3D[] = [
    put(k.mesh(new THREE.CylinderGeometry(0.1, 0.115, 0.05, 8), 'iron'), 0, 0.025, 0),
    put(k.mesh(new THREE.CylinderGeometry(0.03, 0.11, 0.09, 8), 'iron'), 0, 0.33, 0),
    put(k.mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.22, 10, 1, true), 'glass', '#ffd9a0'), 0, 0.17, 0),
    put(k.mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.09, 6), 'plaster', '#fff0cf'), 0, 0.09, 0),
    put(k.light('#ffab4d', { power: 1, reach: 3.6, halo: 1.25, flicker: true }), 0, 0.17, 0.02),
  ];
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; parts.push(put(k.mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.25, 4), 'iron'), Math.cos(a) * 0.09, 0.17, Math.sin(a) * 0.09)); }
  parts.push(k.tube([[-0.08, 0.32, 0], [-0.07, 0.42, 0], [0, 0.47, 0], [0.07, 0.42, 0], [0.08, 0.32, 0]], 0.007, 'iron'));
  return group(...parts);
};

export const looks: LookModule = {
  pieces: {
    rock: stone('sandstone', 1, 2.4),
    granite: stone('granite', 1, 2.4),
    slate: stone('slate', 0.9, 2.2),
    mossrock: stone('granite', 1, 2.4, 'moss', 0.75),
    soil: stone('soil', 0.6, 2.4, 'moss', 0.8),
    snow: stone('snow', 0.45, 2.2),
    ice: stone('ice', 0.8, 1.8),
    cloth: (p, k) => k.extrude(p.pts, 'cloth', { depth: p.depth ?? 1, crag: 0.25, bevel: 0.12, seed: p.seed ?? hash(p.id), tint: str(p.opts, 'tint') }),
    ceramic: (p, k) => k.extrude(p.pts, 'ceramic', { depth: p.depth ?? 0.6, bevel: 0.06, seed: p.seed, tint: str(p.opts, 'tint') }),
    metal: (p, k) => k.extrude(p.pts, matOf(p.opts, 'iron'), { depth: p.depth ?? 0.5, seed: p.seed, tint: str(p.opts, 'tint') }),
    glass: (p, k) => k.extrude(p.pts, 'glass', { depth: p.depth ?? 0.12, bevel: 0.02, seed: p.seed, tint: str(p.opts, 'tint') }),

    plank(p, k) {
      const depth = p.depth ?? 0.5, r = k.rand((p.seed ?? hash(p.id)) + 1), v = 0.86 + r() * 0.22;
      const tint = new THREE.Color(str(p.opts, 'tint') ?? '#ffffff').multiplyScalar(v);
      const body = k.extrude(p.pts, matOf(p.opts, 'wood'), { depth, bevel: 0.025, seed: p.seed ?? hash(p.id), tint: `#${tint.getHexString()}` });
      const f = frame(p), out = group(body), z = k.frontOf(body);
      if (f.len > 0.7 && f.thick > 0.09) for (const u of [f.u0 + 0.12, f.u1 - 0.12]) for (const q of f.thick > 0.24 ? [0.3, 0.7] : [0.5]) {
        const [x, y] = f.at(u, f.v0 + f.thick * q), nail = k.mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.02, 6), 'iron');
        nail.position.set(x, y, z); nail.rotation.x = Math.PI / 2;
        out.add(nail);
      }
      return out;
    },
    beam(p, k) {
      const depth = p.depth ?? 0.6, body = k.extrude(p.pts, matOf(p.opts, 'darkwood'), { depth, bevel: 0.035, seed: p.seed ?? hash(p.id), tint: str(p.opts, 'tint') });
      const f = frame(p), out = group(body), z = k.frontOf(body);
      if (f.len > 1.4) for (const u of [f.u0 + 0.28, f.u1 - 0.28]) {
        const [x, y] = f.at(u, (f.v0 + f.v1) / 2), h = Math.max(0.05, f.thick - 0.05);
        out.add(put(k.block(0.09, h, 0.025, 'iron'), x, y, z, f.a));
        for (const q of [-0.32, 0.32]) { const [bx, by] = f.at(u, (f.v0 + f.v1) / 2 + q * h); out.add(put(k.mesh(new THREE.SphereGeometry(0.018, 6, 4), 'iron'), bx, by, z + 0.014)); }
      }
      return out;
    },
    log(p, k) {
      const f = frame(p), rad = f.thick / 2, seed = p.seed ?? hash(p.id), body = k.extrude(p.pts, matOf(p.opts, 'bark'), { depth: Math.min(p.depth ?? 9, f.thick * 1.7), bevel: rad * 0.6, crag: 0.35, seed, tint: str(p.opts, 'tint') });
      return group(body);
    },
    pipe(p, k) {
      const f = frame(p), m = matOf(p.opts, 'iron'), tint = str(p.opts, 'tint');
      const body = k.extrude(p.pts, m, { depth: Math.min(p.depth ?? f.thick, f.thick * 1.05), bevel: f.thick * 0.3, seed: p.seed, tint });
      if (f.len < f.thick * 3) return body;
      // Drawn as a true tube when the outline is a plain bar. The outline stays its silhouette.
      const mid = (f.v0 + f.v1) / 2, [ax, ay] = f.at(f.u0, mid), [bx, by] = f.at(f.u1, mid), rad = f.thick / 2;
      const out = p.pts.length === 4 ? group(lift(k.tube([[ax, ay, 0], [bx, by, 0]], rad, m, tint), 1.4)) : group(body);
      const n = Math.max(1, Math.floor(f.len / 2.4));
      for (let i = 0; i <= n; i++) {
        const u = f.u0 + 0.09 + ((f.len - 0.18) * i) / n, [x, y] = f.at(u, mid), ring = k.mesh(new THREE.CylinderGeometry(rad * 1.0 + 0.012, rad * 1.0 + 0.012, 0.1, 14), m, tint);
        ring.position.set(x, y, 0); ring.rotation.z = f.a - Math.PI / 2;
        out.add(ring);
      }
      return out;
    },
    girder(p, k) {
      const f = frame(p), m = matOf(p.opts, 'rust'), tint = str(p.opts, 'tint'), depth = p.depth ?? 0.5;
      const body = k.extrude(p.pts, m, { depth: depth * 0.4, bevel: 0.015, seed: p.seed, tint }), out = group(body), z = depth / 2, lip = Math.min(0.06, f.thick * 0.22);
      for (const v of [f.v0 + lip / 2, f.v1 - lip / 2]) { const [x, y] = f.at((f.u0 + f.u1) / 2, v); out.add(put(k.block(f.len, lip, depth, m, tint), x, y, 0, f.a)); }
      for (let u = f.u0 + 0.15; u < f.u1 - 0.05; u += 0.42) for (const v of [f.v0 + lip * 0.5, f.v1 - lip * 0.5]) { const [x, y] = f.at(u, v); out.add(put(k.mesh(new THREE.SphereGeometry(lip * 0.26, 6, 4), m, tint), x, y, z)); }
      return out;
    },
    brick(p, k) {
      const body = k.extrude(p.pts, 'brick', { depth: p.depth ?? 1.6, seed: p.seed ?? hash(p.id), tint: str(p.opts, 'tint') });
      return body;
    },
    plaster(p, k) {
      return k.extrude(p.pts, 'plaster', { depth: p.depth ?? 1.6, seed: p.seed ?? hash(p.id), tint: str(p.opts, 'tint') });
    },
  },

  decor: {
    grass(d, k) {
      const r = k.rand((d.seed ?? 1) + 11), l = new Leaves(), dry = d.opts?.dry === true, n = 34;
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2, lean = 0.15 + r() * 0.75, x = (r() - 0.5) * 0.3, z = (r() - 0.5) * 0.24;
        l.blade(V(x, -0.02, z), V(Math.cos(a) * lean, 1, Math.sin(a) * lean * 0.8).normalize(), 0.2 + r() * 0.32, 0.016 + r() * 0.012, 0.25 + r() * 0.35, V(Math.cos(a + 1.3), 0, Math.sin(a + 1.3)));
      }
      return fade(k.mesh(l.geometry(), 'leaf', str(d.opts, 'tint')), dry ? '#a5854c' : '#87965a', dry ? '#ffeab0' : '#f2ffb4');
    },
    stones(d, k) {
      const r = k.rand((d.seed ?? 1) + 21), g = new THREE.Group(), m = matOf(d.opts, 'granite');
      for (let i = 0; i < 9; i++) {
        const s = 0.03 + r() ** 2 * 0.11, b = k.boulder(s * (1 + r() * 0.6), s * 0.75, s, m, { seed: (d.seed ?? 1) * 17 + i, tint: str(d.opts, 'tint') });
        g.add(put(b, (r() - 0.5) * 0.9, s * 0.45, (r() - 0.5) * 0.5, r()));
      }
      return g;
    },
    shrub(d, k) {
      const r = k.rand((d.seed ?? 1) + 31), l = new Leaves(), g = new THREE.Group();
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + r(); g.add(k.tube([[0, 0, 0], [Math.cos(a) * 0.12, 0.2, Math.sin(a) * 0.1], [Math.cos(a) * (0.25 + r() * 0.15), 0.4 + r() * 0.25, Math.sin(a) * 0.22]], 0.012, 'bark')); }
      for (let i = 0; i < 230; i++) {
        const a = r() * Math.PI * 2, e = Math.acos(1 - r() * 1.35), n = V(Math.sin(e) * Math.cos(a), Math.cos(e), Math.sin(e) * Math.sin(a)), q = 0.72 + r() * 0.34 + 0.12 * Math.sin(a * 3 + e * 4);
        const at = V(n.x * 0.42 * q, 0.4 + n.y * 0.34 * q, n.z * 0.36 * q), dir = n.clone().add(V((r() - 0.5) * 1.3, (r() - 0.3) * 0.9, (r() - 0.5) * 1.3)).normalize(), side = V(r() - 0.5, r() - 0.5, r() - 0.5).cross(dir).normalize();
        l.leaf(at, dir, side, 0.09 + r() * 0.06, 0.05 + r() * 0.025, n);
      }
      g.add(fade(k.mesh(l.geometry(), 'leaf', str(d.opts, 'tint')), '#70804e', '#e2f2a4'));
      return g;
    },
    reeds(d, k) {
      const r = k.rand((d.seed ?? 1) + 36), l = new Leaves(), g = new THREE.Group();
      for (let i = 0; i < 26; i++) { const a = r() * 6.28, lean = r() * 0.28; l.blade(V((r() - 0.5) * 0.6, 0, (r() - 0.5) * 0.3), V(Math.cos(a) * lean, 1, Math.sin(a) * lean).normalize(), 0.5 + r() * 0.65, 0.024, 0.08 + r() * 0.2, V(Math.cos(a + 1.2), 0, Math.sin(a + 1.2))); }
      for (let i = 0; i < 4; i++) { const x = (r() - 0.5) * 0.5, h = 0.75 + r() * 0.45, z = (r() - 0.5) * 0.2; g.add(k.tube([[x, 0, z], [x + 0.03, h, z]], 0.007, 'leaf', '#c9b880'), put(k.mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.16, 7), 'bark', '#c98a5a'), x + 0.03, h, z)); }
      g.add(fade(k.mesh(l.geometry(), 'leaf', str(d.opts, 'tint')), '#4d5a30', '#cdd28a'));
      return g;
    },
    glowjar(d, k) {
      const c = str(d.opts, 'tint') ?? '#ffd27a';
      return group(put(k.mesh(new THREE.CylinderGeometry(0.07, 0.075, 0.16, 10, 1, true), 'glass'), 0, 0.08, 0), put(k.mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 10), 'brass'), 0, 0.17, 0), put(k.light(c, { power: 0.6, reach: 2.4, halo: 0.8 }), 0, 0.08, 0));
    },
    fern(d, k) {
      const r = k.rand((d.seed ?? 1) + 41), l = new Leaves(), n = 9;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + r() * 0.5, len = 0.45 + r() * 0.3, dx = Math.cos(a), dz = Math.sin(a) * 0.8, at = (t: number) => V(dx * len * t * 0.85, len * (1.15 * t - 0.95 * t * t), dz * len * t * 0.85);
        for (let j = 1; j <= 11; j++) {
          const t = j / 11.5, p = at(t), w = 0.13 * Math.sin(Math.min(1, t * 1.5 + 0.2) * Math.PI * 0.62) * (1.12 - t), fwd = at(t + 0.05).sub(p).normalize(), side = V(-dz, 0, dx).normalize();
          for (const s of [-1, 1]) l.leaf(p, side.clone().multiplyScalar(s).addScaledVector(fwd, 0.45).add(V(0, -0.18, 0)).normalize(), fwd, w * 1.4 + 0.015, 0.045, V(dx * 0.3, 0.9, 0.4).normalize());
        }
      }
      return fade(k.mesh(l.geometry(), 'leaf', str(d.opts, 'tint')), '#76945a', '#d6f29a');
    },
    deadbranch(d, k) {
      const r = k.rand((d.seed ?? 1) + 51), out: THREE.Object3D[] = [];
      branch(k, r, V(0, -0.05, 0), V((r() - 0.5) * 0.6, 1, 0.1), 1.3, 0.045, 2, matOf(d.opts, 'bark'), out, str(d.opts, 'tint') ?? '#d8cbb8');
      return group(...out);
    },
    roots(d, k) {
      const r = k.rand((d.seed ?? 1) + 61), out: THREE.Object3D[] = [];
      for (let i = 0; i < 4; i++) branch(k, r, V((r() - 0.5) * 0.7, 0.05, (r() - 0.5) * 0.3), V((r() - 0.5) * 0.7, -1.3, 0.15), 0.5 + r() * 0.5, 0.02, 1, 'bark', out, '#b9a48c');
      return group(...out);
    },
    flowers(d, k) {
      const r = k.rand((d.seed ?? 1) + 71), stems = new Leaves(), heads = new Leaves();
      for (let i = 0; i < 9; i++) {
        const x = (r() - 0.5) * 0.5, z = (r() - 0.5) * 0.3, h = 0.22 + r() * 0.26, lean = (r() - 0.5) * 0.25, top = V(x + lean * h, h, z);
        stems.blade(V(x, 0, z), V(lean, 1, 0).normalize(), h, 0.014, 0, V(1, 0, 0));
        for (let j = 0; j < 2; j++) stems.leaf(V(x, h * 0.2 * (j + 1), z), V(j ? 0.8 : -0.8, 0.6, 0.2).normalize(), V(0, 0.3, 1).normalize(), 0.1, 0.035, V(0, 0.8, 0.6));
        for (let j = 0; j < 7; j++) { const a = (j / 7) * Math.PI * 2; heads.leaf(top, V(Math.cos(a), 0.35 + Math.sin(a) * 0.5, 0.35 - Math.sin(a) * 0.4).normalize(), V(-Math.sin(a), Math.cos(a) * 0.6, 0.3).normalize(), 0.055, 0.035, V(0, 0.7, 0.7)); }
      }
      return group(fade(k.mesh(stems.geometry(), 'leaf'), '#87965a', '#d8ec9c'), k.mesh(heads.geometry(), 'cloth', str(d.opts, 'tint') ?? ['#ffb35c', '#ff8f7a', '#fff0b8', '#c9a4ff'][Math.floor(r() * 4)]));
    },
    mushrooms(d, k) {
      const r = k.rand((d.seed ?? 1) + 81), g = new THREE.Group();
      for (let i = 0; i < 6; i++) {
        const x = (r() - 0.5) * 0.35, z = (r() - 0.5) * 0.2, h = 0.05 + r() * 0.1, w = 0.03 + r() * 0.04;
        g.add(put(k.mesh(new THREE.CylinderGeometry(w * 0.25, w * 0.35, h, 6), 'plaster'), x, h / 2, z), put(k.mesh(new THREE.ConeGeometry(w, w * 0.8, 9), 'ceramic', str(d.opts, 'tint') ?? '#ff9a5c'), x, h + w * 0.25, z, (r() - 0.5) * 0.4));
      }
      return g;
    },
    crate(d, k) {
      const g = new THREE.Group(), r = k.rand((d.seed ?? 1) + 91), s = 0.7, tint = str(d.opts, 'tint'), t = 0.05;
      g.add(put(k.block(s - 0.08, s - 0.08, s - 0.08, 'darkwood', '#6b5a48'), 0, s / 2, 0));
      for (let i = 0; i < 4; i++) {
        const y = 0.09 + i * 0.173, v = 0.88 + r() * 0.24, c = `#${new THREE.Color(tint ?? '#ffffff').multiplyScalar(Math.min(1, v)).getHexString()}`;
        g.add(put(k.block(s, 0.15, 0.03, 'wood', c), (r() - 0.5) * 0.01, y, s / 2 - 0.02, (r() - 0.5) * 0.02), put(k.block(0.03, 0.15, s, 'wood', c), s / 2 - 0.02, y, 0), put(k.block(0.03, 0.15, s, 'wood', c), -s / 2 + 0.02, y, 0), put(k.block(s, 0.03, 0.15, 'wood', c), 0, s - 0.015, -0.26 + i * 0.173));
      }
      for (const x of [-1, 1]) g.add(put(k.block(0.075, s, t, 'darkwood', '#c9a67c'), x * (s / 2 - 0.04), s / 2, s / 2 + 0.01));
      g.add(put(k.block(s * 1.12, 0.07, t, 'darkwood', '#c9a67c'), 0, s / 2, s / 2 + 0.008, 0.74));
      return g;
    },
    barrel(d, k) {
      const g = new THREE.Group(), prof = (y: number) => 0.27 + 0.06 * Math.sin((y / 0.8) * Math.PI), pts: THREE.Vector2[] = [];
      for (let i = 0; i <= 8; i++) pts.push(new THREE.Vector2(prof(i * 0.1), i * 0.1));
      g.add(k.mesh(new THREE.LatheGeometry([new THREE.Vector2(0, 0), ...pts, new THREE.Vector2(0.24, 0.8), new THREE.Vector2(0.24, 0.76), new THREE.Vector2(0, 0.76)], 14), 'wood', str(d.opts, 'tint') ?? '#c9a988'));
      for (const y of [0.08, 0.27, 0.53, 0.72]) g.add(put(k.mesh(new THREE.CylinderGeometry(prof(y) + 0.01, prof(y) + 0.01, 0.045, 16, 1, true), 'iron'), 0, y, 0));
      return g;
    },
    bucket(d, k) {
      const m = matOf(d.opts, 'iron');
      return group(
        k.mesh(new THREE.LatheGeometry([[0, 0.01], [0.12, 0.01], [0.17, 0.3], [0.18, 0.31], [0.165, 0.3], [0.115, 0.04], [0, 0.04]].map(([x, y]) => new THREE.Vector2(x, y)), 14), m, str(d.opts, 'tint') ?? '#b9c4c8'),
        k.tube([[-0.17, 0.29, 0], [-0.13, 0.2, 0.13], [0, 0.16, 0.19], [0.13, 0.2, 0.13], [0.17, 0.29, 0]], 0.006, m),
      );
    },
    sack(d, k) {
      const b = k.boulder(0.3, 0.24, 0.22, 'cloth', { seed: d.seed ?? 1, tint: str(d.opts, 'tint') ?? '#c9b48a' });
      return group(put(b, 0, 0.2, 0), put(k.mesh(new THREE.ConeGeometry(0.09, 0.16, 7), 'cloth', '#b9a47a'), 0.06, 0.46, 0, -0.3));
    },
    lantern: (_d, k) => lanternBody(k),
    hanglantern(d, k) {
      const len = num(d.opts, 'length', 0.5), body = lanternBody(k);
      body.position.y = -len - 0.47;
      return group(body, k.tube([[0, 0, 0], [0, -len, 0]], 0.009, 'iron'));
    },
    boulder: (d, k) => k.boulder(num(d.opts, 'w', 1.6) / 2, num(d.opts, 'h', 1.2) / 2, num(d.opts, 'd', 1.4) / 2, matOf(d.opts, 'granite'), { seed: d.seed, tint: str(d.opts, 'tint'), cover: str(d.opts, 'cover') as MaterialName | undefined }),
    ivy(d, k) {
      const r = k.rand((d.seed ?? 1) + 101), l = new Leaves(), g = new THREE.Group(), len = num(d.opts, 'length', 1.6);
      for (let i = 0; i < 4; i++) {
        const x = (r() - 0.5) * 0.7, end = len * (0.5 + r() * 0.5), pts: [number, number, number][] = [];
        for (let j = 0; j <= 5; j++) pts.push([x + (r() - 0.5) * 0.12, 0.05 - (end * j) / 5, (r() - 0.5) * 0.06]);
        g.add(k.tube(pts, 0.008, 'bark'));
        for (let j = 0; j < end * 26; j++) {
          const t = r(), q = Math.min(4, Math.floor(t * 5)), a = pts[q]!, b = pts[q + 1]!, f = t * 5 - q, side = r() < 0.5 ? -1 : 1, at = V(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + 0.02);
          l.leaf(at, V(side * (0.5 + r() * 0.6), -0.6 + r() * 0.5, 0.4).normalize(), V(0.4, 0.7 * side, 0.3).normalize(), 0.09 + r() * 0.05, 0.08, V(side * 0.3, 0.55, 0.75).normalize());
        }
      }
      g.add(fade(k.mesh(l.geometry(), 'leaf', str(d.opts, 'tint')), '#8fae58', '#5c7a3c'));
      return g;
    },
    icicles(d, k) {
      const r = k.rand((d.seed ?? 1) + 111), g = new THREE.Group(), w = num(d.opts, 'width', 1.2);
      for (let i = 0; i < w * 9; i++) { const h = 0.1 + r() ** 2 * 0.55, c = k.mesh(new THREE.ConeGeometry(0.02 + h * 0.055, h, 6), 'ice'); c.rotation.x = Math.PI; g.add(put(c, (r() - 0.5) * w, -h / 2 + 0.03, (r() - 0.5) * 0.3)); }
      return g;
    },
    snowdrift(d, k) {
      const w = num(d.opts, 'width', 1.8), r = k.rand((d.seed ?? 1) + 121), g = new THREE.Group();
      for (let i = 0; i < 4; i++) { const s = w * (0.2 + r() * 0.16); g.add(put(k.boulder(s * 1.4, s * 0.32, s * 0.8, 'snow', { seed: (d.seed ?? 1) * 5 + i }), (r() - 0.5) * w * 0.55, 0, (r() - 0.5) * 0.3)); }
      return g;
    },
    rope(d, k) {
      const x = num(d.opts, 'dx', 2), y = num(d.opts, 'dy', 0), sag = num(d.opts, 'sag', 0.4), pts: [number, number, number][] = [];
      for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([x * t, y * t - sag * 4 * t * (1 - t), 0]); }
      return k.tube(pts, num(d.opts, 'radius', 0.02), 'cloth', str(d.opts, 'tint') ?? '#c2a878');
    },
    post(d, k) {
      const h = num(d.opts, 'height', 1.1), r = k.rand((d.seed ?? 1) + 131);
      return put(k.block(0.12, h, 0.12, 'wood', '#cdbba2'), 0, h / 2, 0, (r() - 0.5) * 0.12);
    },
    ladder(d, k) {
      const h = num(d.opts, 'height', 2.4), g = new THREE.Group();
      for (const x of [-0.2, 0.2]) g.add(put(k.block(0.06, h, 0.05, 'wood'), x, h / 2, 0));
      for (let y = 0.25; y < h - 0.1; y += 0.3) g.add(put(k.block(0.4, 0.045, 0.035, 'wood', '#e0c49c'), 0, y, 0.01));
      return g;
    },
  },
};
