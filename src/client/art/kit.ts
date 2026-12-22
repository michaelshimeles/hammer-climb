import * as THREE from 'three';
import type { Decor, Piece, Vec2 } from '../../shared/types.ts';
import { buildSolid, longAxis, planarUv, random } from './solid.ts';

export type MaterialName =
  | 'sandstone' | 'granite' | 'slate' | 'moss' | 'soil' | 'brick' | 'plaster' | 'wood' | 'darkwood' | 'bark' | 'paint'
  | 'iron' | 'rust' | 'brass' | 'glass' | 'ice' | 'snow' | 'cloth' | 'leaf' | 'ceramic' | 'gold';

export interface ExtrudeOptions {
  /** Total thickness front to back, centred on z = 0. Very thin outlines keep a shallower front, see `frontOf`. */
  depth?: number;
  /** How far the front and back faces pull in from the outline. The outline itself stays at z = 0. */
  bevel?: number;
  /** 0 is flat faced, 1 is craggy. */
  crag?: number;
  seed?: number;
  /** Tint multiplied into the material, as a CSS colour. */
  tint?: string;
  /** Second material that settles on faces pointing up, such as moss, snow or soil. */
  cover?: MaterialName;
  /** How much of the top the cover takes. 0 to 1, default 0.6. */
  coverAmount?: number;
}

/**
 * Shared building blocks for everything on the mountain.
 *
 * Everything a builder returns is merged into big static batches at load, so
 * build as many small meshes as you like and never keep a reference to one.
 * To animate something, wrap it in `animate`. For a warm glow use `light`.
 * Textures are laid on in metres. Wood grain follows an object's longest side.
 *
 * In front of z = 0 the top of a solid slopes down toward the camera, or it would
 * hide the edge people hook onto. Decor with z > 0 that stands on a solid's top
 * edge is lowered onto that slope for you, so give it the height of the outline.
 */
export interface ArtKit {
  /** Shared material. Never mutate it; pass `tint` to `extrude` for variation. */
  mat(name: MaterialName): THREE.Material;
  /** Solid whose silhouette at z = 0 is exactly `pts` (world coordinates). */
  extrude(pts: Vec2[], material: MaterialName, o?: ExtrudeOptions): THREE.Mesh;
  /** Tube through points, for ropes, wires, pipes, branches. */
  tube(pts: [number, number, number][], radius: number, material: MaterialName, tint?: string): THREE.Mesh;
  mesh(geometry: THREE.BufferGeometry, material: MaterialName, tint?: string): THREE.Mesh;
  rand(seed: number): () => number;

  /** z of the front face that `extrude` made, for sticking details onto it. */
  frontOf(solid: THREE.Object3D): number;
  /** Faceted boulder about `rx` by `ry` by `rz` half-size, centred on the origin. Scenery only. */
  boulder(rx: number, ry: number, rz: number, material: MaterialName, o?: { seed?: number; tint?: string; cover?: MaterialName; coverAmount?: number }): THREE.Mesh;
  /** Box with softened edges that catch the light, centred on the origin. */
  block(w: number, h: number, d: number, material: MaterialName, tint?: string): THREE.Mesh;
  /** A glow with a soft halo that also lights what is near it. `reach` is in metres. */
  light(color: string, o?: { power?: number; reach?: number; halo?: number; flicker?: boolean }): THREE.Object3D;
  /** Keeps `o` out of the static batches and calls `tick(seconds, dt)` each frame while it is near the camera. */
  animate<T extends THREE.Object3D>(o: T, tick: (time: number, dt: number) => void): T;
}

/** Builds one solid piece. Return an object in world coordinates. */
export type PieceBuilder = (piece: Piece, kit: ArtKit) => THREE.Object3D;
/** Builds one bit of scenery at the origin; the stage positions, scales and rotates it. */
export type DecorBuilder = (decor: Decor, kit: ArtKit) => THREE.Object3D;
export interface LookModule {
  pieces?: Record<string, PieceBuilder>;
  decor?: Record<string, DecorBuilder>;
}

/** What the stage reads back off meshes and lights when it batches them. */
export interface GlowInfo { color: THREE.Color; power: number; reach: number; flicker: boolean }
export interface CoverInfo { material: MaterialName; amount: number }

const COLORS: Record<MaterialName, string> = {
  sandstone: '#c98d5a', granite: '#8d8a88', slate: '#5a6470', moss: '#6b7d45', soil: '#5b4334', brick: '#a5523d', plaster: '#d9cbb3', wood: '#a97b4c', darkwood: '#5d3f2a',
  bark: '#6b503c', paint: '#d2d2d2', iron: '#474c52', rust: '#8a4b2c', brass: '#c9973f', glass: '#bfe0dd', ice: '#a9d4ea', snow: '#eef4f8', cloth: '#d8c7a8', leaf: '#5f7f3f', ceramic: '#2f7f86', gold: '#e8b64a',
};

/** Materials whose grain runs along the object. */
const GRAINED = new Set<MaterialName>(['wood', 'darkwood', 'bark', 'cloth']);
/** Materials that look the same turned any way, so each solid gets its own angle. */
const LOOSE = new Set<MaterialName>(['sandstone', 'granite', 'slate', 'ice', 'moss']);

/** Multiplies one colour, and an optional brightness per vertex, into the `color` attribute. */
function paint(g: THREE.BufferGeometry, tint: string | undefined, shade?: Float32Array) {
  const n = g.getAttribute('position').count, c = new THREE.Color(tint ?? '#ffffff'), out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const s = shade ? shade[i]! : 1; out[i * 3] = c.r * s; out[i * 3 + 1] = c.g * s; out[i * 3 + 2] = c.b * s; }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
}

/** Gives stock three.js geometry texture coordinates in metres. */
function metreUv(g: THREE.BufferGeometry, grained: boolean): THREE.BufferGeometry {
  const p = (g as { parameters?: Record<string, number> }).parameters ?? {};
  if ((g.type === 'CylinderGeometry' || g.type === 'ConeGeometry') && g.getAttribute('uv')) {
    const r = Math.max(p.radiusTop ?? 0, p.radiusBottom ?? p.radius ?? 0.1), uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(0.2, 2 * Math.PI * r), uv.getY(i) * (p.height ?? 1));
    return g;
  }
  const flat = g.index ? g.toNonIndexed() : g;
  if (!flat.getAttribute('normal')) flat.computeVertexNormals();
  flat.computeBoundingBox();
  const b = flat.boundingBox!, sx = b.max.x - b.min.x, sy = b.max.y - b.min.y, sz = b.max.z - b.min.z;
  const pos = flat.getAttribute('position').array, nor = flat.getAttribute('normal').array;
  let uv = planarUv(pos, nor, grained && sx > sy ? 0 : Math.PI / 2);
  if (grained && sz > sx && sz > sy) {
    // Longest front to back, so run the grain along z by swapping axes first.
    const swap = (a: ArrayLike<number>) => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i += 3) { o[i] = a[i + 2]!; o[i + 1] = a[i + 1]!; o[i + 2] = a[i]!; } return o; };
    uv = planarUv(swap(pos), swap(nor), 0);
  }
  flat.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return flat;
}

export function createKit(): ArtKit {
  const mats = new Map<MaterialName, THREE.Material>();
  const mat = (name: MaterialName) => {
    let m = mats.get(name);
    if (!m) {
      const metal = ['iron', 'brass', 'gold'].includes(name);
      m = new THREE.MeshStandardMaterial({
        color: COLORS[name], roughness: metal ? 0.42 : name === 'glass' || name === 'ceramic' || name === 'ice' ? 0.2 : 0.88, metalness: metal ? 0.6 : 0, vertexColors: true,
        side: name === 'leaf' || name === 'cloth' || name === 'glass' ? THREE.DoubleSide : THREE.FrontSide, transparent: name === 'glass', opacity: name === 'glass' ? 0.35 : 1,
      });
      m.name = `kit:${name}`;
      mats.set(name, m);
    }
    return m;
  };
  const wrap = (g: THREE.BufferGeometry, name: MaterialName) => {
    const m = new THREE.Mesh(g, mat(name));
    m.castShadow = name !== 'glass';
    m.receiveShadow = true;
    return m;
  };
  const kit: ArtKit = {
    mat,
    rand: random,
    mesh(geometry, material, tint) {
      const g = metreUv(geometry, GRAINED.has(material));
      paint(g, tint);
      return wrap(g, material);
    },
    extrude(pts, material, o = {}) {
      const seed = o.seed ?? Math.abs(Math.round((pts[0]?.[0] ?? 0) * 131 + (pts[0]?.[1] ?? 0) * 717)) % 9973;
      const s = buildSolid(pts, {
        depth: o.depth ?? 1, bevel: o.bevel, crag: o.crag ?? 0, seed, scatter: material !== 'brick',
        grain: GRAINED.has(material) ? longAxis(pts) : LOOSE.has(material) ? Math.PI / 2 + (random(seed + 5)() - 0.5) * 1.5 : undefined,
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(s.position, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(s.normal, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(s.uv, 2));
      paint(g, o.tint, s.shade);
      const m = wrap(g, material);
      m.userData.front = s.front;
      m.userData.slope = s.slope;
      if (o.cover) m.userData.cover = { material: o.cover, amount: o.coverAmount ?? 0.6 } satisfies CoverInfo;
      return m;
    },
    tube(pts, radius, material, tint) {
      const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
      const len = curve.getLength(), around = radius > 0.12 ? 12 : radius > 0.04 ? 8 : 5, along = pts.length === 2 ? 1 : Math.min(160, Math.max(pts.length * 3, Math.ceil(len / Math.max(0.12, radius * 2.5))));
      const g = new THREE.TubeGeometry(curve, along, radius, around);
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * Math.max(0.15, 2 * Math.PI * radius), uv.getX(i) * len);
      const out = capped(g, curve, radius, around);
      paint(out, tint);
      return wrap(out, material);
    },
    frontOf: (o) => (o.userData.front as number | undefined) ?? 0,
    boulder(rx, ry, rz, material, o = {}) {
      const g = ball().geometry.clone(), p = g.getAttribute('position'), r = random((o.seed ?? 1) + 77), bumps = ball().corners.map(() => 0.78 + r() * 0.34);
      for (let i = 0; i < p.count; i++) {
        const k = bumps[ball().corner[i]!]!;
        // Squared off a little, so it reads as broken stone and not as a ball.
        const x = p.getX(i), y = p.getY(i), zed = p.getZ(i), q = k / Math.pow(Math.abs(x) ** 3 + Math.abs(y) ** 3 + Math.abs(zed) ** 3, 1 / 3);
        p.setXYZ(i, x * q * rx, y * q * ry, zed * q * rz);
      }
      g.computeVertexNormals();
      const flat = metreUv(g, false), shade = new Float32Array(p.count);
      for (let i = 0; i < p.count; i += 3) { const v = 0.9 + r() * 0.2; shade[i] = shade[i + 1] = shade[i + 2] = v; }
      paint(flat, o.tint, shade);
      const m = wrap(flat, material);
      if (o.cover) m.userData.cover = { material: o.cover, amount: o.coverAmount ?? 0.6 } satisfies CoverInfo;
      return m;
    },
    block(w, h, d, material, tint) {
      const m = kit.extrude([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], material, { depth: d, bevel: Math.min(w, h, d) * 0.09, tint, seed: Math.round((w * 31 + h * 57 + d * 91) * 10) });
      return m;
    },
    light(color, o = {}) {
      const c = new THREE.Color(color), out = new THREE.Object3D();
      out.userData.glow = { color: c, power: o.power ?? 1, reach: o.reach ?? 3.5, flicker: o.flicker ?? false } satisfies GlowInfo;
      const size = o.halo ?? 1.1;
      if (size > 0) {
        const halo = new THREE.Sprite(haloMaterial(c));
        halo.scale.setScalar(size);
        halo.userData.halo = true;
        out.add(halo);
      }
      return out;
    },
    animate(o, tick) {
      o.userData.tick = tick;
      return o;
    },
  };
  return kit;
}

let round: { geometry: THREE.BufferGeometry; corner: number[]; corners: string[] } | undefined;
/** One sphere of triangles, with a note of which corners are really the same point. */
function ball() {
  if (!round) {
    const geometry = new THREE.IcosahedronGeometry(1, 1), p = geometry.getAttribute('position'), corners: string[] = [], corner: number[] = [];
    for (let i = 0; i < p.count; i++) {
      const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => (v + 0).toFixed(3)).join();
      if (!corners.includes(key)) corners.push(key);
      corner.push(corners.indexOf(key));
    }
    round = { geometry, corner, corners };
  }
  return round;
}

const halos = new Map<number, THREE.SpriteMaterial>();
let haloMap: THREE.DataTexture | undefined;
function haloMaterial(c: THREE.Color) {
  if (!haloMap) {
    const n = 64, d = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const r = Math.hypot(x - 31.5, y - 31.5) / 31.5, v = Math.max(0, 1 - r);
      d.set([255, 255, 255, Math.round(255 * Math.min(1, v ** 3 * 0.75 + Math.max(0, 1 - r * 5) * 0.6))], (y * n + x) * 4);
    }
    haloMap = new THREE.DataTexture(d, n, n);
    haloMap.magFilter = haloMap.minFilter = THREE.LinearFilter;
    haloMap.needsUpdate = true;
  }
  const key = c.getHex();
  let m = halos.get(key);
  if (!m) { m = new THREE.SpriteMaterial({ map: haloMap, color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }); halos.set(key, m); }
  return m;
}

/** Closes both ends of a tube with a flat disc. */
function capped(g: THREE.TubeGeometry, curve: THREE.Curve<THREE.Vector3>, radius: number, around: number): THREE.BufferGeometry {
  const pos = Array.from(g.getAttribute('position').array), nor = Array.from(g.getAttribute('normal').array), uv = Array.from(g.getAttribute('uv').array), idx = Array.from(g.index!.array);
  const rings = pos.length / 3 / (around + 1);
  for (const end of [0, 1]) {
    const c = curve.getPointAt(end), t = curve.getTangentAt(end).multiplyScalar(end ? 1 : -1), base = pos.length / 3, first = end ? (rings - 1) * (around + 1) : 0;
    pos.push(c.x, c.y, c.z); nor.push(t.x, t.y, t.z); uv.push(0, 0);
    for (let i = 0; i <= around; i++) {
      const k = (first + i) * 3;
      pos.push(pos[k]!, pos[k + 1]!, pos[k + 2]!); nor.push(t.x, t.y, t.z);
      uv.push(Math.cos((i / around) * 2 * Math.PI) * radius, Math.sin((i / around) * 2 * Math.PI) * radius);
      if (i < around) { if (end) idx.push(base, base + 1 + i, base + 2 + i); else idx.push(base, base + 2 + i, base + 1 + i); }
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  // Three winds tubes so that the outside faces out when the frame is right handed. Check one and flip if not.
  const p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  const at = (v: THREE.Vector3, i: number) => v.fromArray(pos, i * 3);
  const flip = (from: number, to: number) => { for (let i = from; i < to; i += 3) { const s = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = s; } };
  const wrong = (tri: number) => { at(p, idx[tri]!); at(a, idx[tri + 1]!).sub(p); at(b, idx[tri + 2]!).sub(p); return a.cross(b).dot(n.fromArray(nor, idx[tri]! * 3)) < 0; };
  const side = g.index!.count, cap = around * 3;
  if (wrong(0)) flip(0, side);
  if (wrong(side)) flip(side, side + cap);
  if (wrong(side + cap)) flip(side + cap, side + cap * 2);
  out.setIndex(idx);
  return out;
}
