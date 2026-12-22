import * as THREE from 'three';
import type { Piece } from '../../shared/types.ts';
import { kindOf, meshOf, paintOf, type Batch, type Paint, type Spark, type SurfaceKind } from './batch.ts';
import type { CoverInfo, GlowInfo, MaterialName } from './kit.ts';
import { noise2 } from './solid.ts';
import { LAYERS, TILE } from './textures.ts';

const CELL = 0.12;

/** Coarse picture of what is solid, for soft contact shading worked out at load. */
export class Solids {
  private readonly cell = CELL;
  private readonly x0: number;
  private readonly y0: number;
  private readonly w: number;
  private readonly h: number;
  private readonly owner: Uint16Array;
  private readonly front: number[] = [0];
  private readonly slope: number[] = [0];
  private readonly pieces: Piece[];

  constructor(pieces: Piece[]) {
    this.pieces = pieces;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of pieces) for (const [x, y] of p.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    x0 = Math.max(x0, -40); x1 = Math.min(x1, 60); y0 = Math.max(y0, -8);
    this.x0 = x0; this.y0 = y0;
    this.w = Math.ceil((x1 - x0) / this.cell) + 1; this.h = Math.ceil((y1 - y0) / this.cell) + 1;
    this.owner = new Uint16Array(this.w * this.h);
    pieces.forEach((p, i) => {
      this.front.push((p.depth ?? 1) / 2);
      this.slope.push(0.18);
      let a = Infinity, b = -Infinity;
      for (const [, y] of p.pts) { a = Math.min(a, y); b = Math.max(b, y); }
      for (let r = Math.max(0, Math.floor((a - y0) / this.cell)); r <= Math.min(this.h - 1, Math.ceil((b - y0) / this.cell)); r++) {
        const y = y0 + (r + 0.5) * this.cell, xs: number[] = [];
        for (let j = 0; j < p.pts.length; j++) { const s = p.pts[j]!, t = p.pts[(j + 1) % p.pts.length]!; if (s[1] > y !== t[1] > y) xs.push(s[0] + ((y - s[1]) / (t[1] - s[1])) * (t[0] - s[0])); }
        xs.sort((m, n) => m - n);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const from = Math.max(0, Math.round((xs[k]! - x0) / this.cell)), to = Math.min(this.w, Math.round((xs[k + 1]! - x0) / this.cell));
          if (to > from) this.owner.fill(i + 1, r * this.w + from, r * this.w + to);
        }
      }
    });
  }

  /** Index + 1 of the piece at a point, or 0. */
  at(x: number, y: number): number {
    const c = Math.floor((x - this.x0) / this.cell), r = Math.floor((y - this.y0) / this.cell);
    return c < 0 || r < 0 || c >= this.w || r >= this.h ? 0 : this.owner[r * this.w + c]!;
  }

  /** Puts something that stands on a solid's top edge onto the slope in front of it. */
  settle(x: number, y: number, z: number): number {
    if (z < 0.05) return y;
    const o = this.at(x, y - 0.13) || this.at(x, y - 0.25);
    if (!o) return y;
    const pts = this.pieces[o - 1]!.pts;
    let top = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
      if (a[0] > x === b[0] > x) continue;
      const h = a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
      if (h > y - 0.25 && h < top) top = h;
    }
    const on = top - Math.min(z, this.front[o]!) * this.slope[o]!;
    // Anything well above or well below was put there on purpose.
    return top !== Infinity && y < top + 0.1 && y > on - 0.12 ? on : y;
  }

  /** What the builder really made, once it is known. */
  shape(piece: number, front: number, slope: number) { this.front[piece] = front; this.slope[piece] = slope; }

  /** How open to the sky a surface point is, 0.25 to 1. `self` is the piece it belongs to. */
  open(x: number, y: number, z: number, nx: number, ny: number, nz: number, self: number): number {
    // Scenery stuck to the front of a solid is in the open, not buried in it.
    const lip = self ? -0.25 : 0.05, { owner, front, w, h, cell } = this, gx = (x - this.x0) / cell, gy = (y - this.y0) / cell, flat = Math.abs(nz) * 0.8;
    let near = 0, total = 0;
    for (let i = 0; i < PROBES.length; i += 5) {
      const lean = PROBES[i]! * nx + PROBES[i + 1]! * ny, k = ((lean > 0 ? lean : 0) + flat) * PROBES[i + 2]!;
      if (k < 0.02) continue;
      total += k;
      const c = Math.floor(gx + PROBES[i + 3]!), r = Math.floor(gy + PROBES[i + 4]!), o = c < 0 || r < 0 || c >= w || r >= h ? 0 : owner[r * w + c]!;
      if (o && o !== self && front[o]! > z + lip) near += k;
    }
    let roof = 0;
    for (let lean = -0.55; lean < 0.6; lean += 0.55) for (let j = 0; j < 5; j++) {
      const d = ROOF[j]!, o = this.at(x + lean * d, y + d);
      if (o && o !== self && front[o]! > z + lip - 0.15) { roof += 1 - d * 0.14; break; }
    }
    return Math.max(0.25, (1 - 0.85 * (near / (total || 1)) ** 0.8) * (1 - 0.17 * roof));
  }
}

const ROOF = [0.7, 1.3, 2.1, 3.2, 4.6];
/** Directions to look for neighbours in: x, y, weight, then the step in grid cells. */
const PROBES: number[] = [];
for (let i = 0; i < 8; i++) for (const r of [0.18, 0.5]) { const a = (i / 8) * Math.PI * 2 + 0.2; PROBES.push(Math.cos(a), Math.sin(a), 0.95 - r * 0.8, (Math.cos(a) * r) / CELL, (Math.sin(a) * r) / CELL); }

interface Part { kind: SurfaceKind | 'other'; paint?: Paint | THREE.Material; geometry: THREE.BufferGeometry; cast: boolean; x: number; y: number }

const STONY = new Set<MaterialName>(['sandstone', 'granite', 'slate', 'brick', 'plaster', 'soil', 'darkwood', 'wood', 'bark', 'iron', 'rust', 'paint', 'cloth']);
const layerOf = (m: MaterialName) => LAYERS.indexOf(m);

/** Rewrites a kit mesh into the packed vertex layout that the surface shader reads. */
export function pack(mesh: THREE.Mesh, matrix: THREE.Matrix4, world: THREE.Matrix4, solids: Solids, self: number, near: boolean): THREE.BufferGeometry {
  const name = (mesh.material as THREE.Material).name.slice(4) as MaterialName, src = mesh.geometry, n = src.getAttribute('position').count;
  const pos = src.getAttribute('position'), nor = src.getAttribute('normal'), uv = src.getAttribute('uv') as THREE.BufferAttribute | undefined, col = src.getAttribute('color') as THREE.BufferAttribute | undefined;
  const P = new Float32Array(n * 3), N = new Int8Array(n * 4), U = new Float32Array(n * 2), T = new Uint8Array(n * 4), S = new Uint8Array(n * 4);
  const v = new THREE.Vector3(), w = new THREE.Vector3(), nn = new THREE.Vector3(), wn = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(matrix), wm = new THREE.Matrix3().getNormalMatrix(world);
  const e = world.elements, scale = Math.cbrt(Math.abs(world.determinant())) || 1, tile = TILE[name], cover = mesh.userData.cover as CoverInfo | undefined;
  const layer = layerOf(name), foot = e[13]!, limp = name === 'leaf' || mesh.userData.sway !== undefined ? ((mesh.userData.sway as number | undefined) ?? 1) : 0;
  const hang = limp && e[5]! !== 0;
  const settles = cover !== undefined || STONY.has(name), up = settles ? softUp(pos, nor, wm) : null;
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i); w.copy(v).applyMatrix4(world); v.applyMatrix4(matrix);
    P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z;
    nn.fromBufferAttribute(nor, i);
    wn.copy(nn).applyMatrix3(wm).normalize();
    nn.applyMatrix3(nm).normalize();
    N[i * 4] = nn.x * 127; N[i * 4 + 1] = nn.y * 127; N[i * 4 + 2] = nn.z * 127;
    U[i * 2] = ((uv?.getX(i) ?? 0) * scale) / tile; U[i * 2 + 1] = ((uv?.getY(i) ?? 0) * scale) / tile;
    const ao = near ? Math.max(name === 'leaf' ? 0.55 : 0, solids.open(w.x, w.y, w.z, wn.x, wn.y, wn.z, self)) : 1;
    for (let k = 0; k < 3; k++) T[i * 4 + k] = Math.min(255, Math.sqrt(Math.max(0, col ? col.getComponent(i, k) : 1) / 2) * 255);
    T[i * 4 + 3] = ao * 255;
    S[i * 4] = layer;
    let amount = cover?.amount ?? 0, top = cover ? layerOf(cover.material) : 0;
    if (!cover && STONY.has(name)) {
      // The air does this everywhere: moss low down, snow near the top.
      const patch = noise2(w.x * 0.35 + 7, w.y * 0.35, 5), cold = Math.min(1, Math.max(0, (w.y - 84) / 5)) * Math.min(1, Math.max(0, (112 - w.y) / 8));
      if (w.y > 82) { top = layerOf('snow'); amount = cold * (0.35 + 0.4 * patch); }
      else { top = layerOf('moss'); amount = Math.max(0, patch - 0.38) * 0.75 * Math.min(1, Math.max(0, (40 - w.y) / 22)); if (name === 'iron' || name === 'rust' || name === 'paint' || name === 'cloth') amount = 0; }
    }
    // Half is where the shader draws the edge of the cover.
    S[i * 4 + 1] = up && amount > 0 ? Math.max(0, Math.min(1, 0.5 + (up[i]! - 1.02 + amount * 1.1) * 0.75)) * 255 : 0; S[i * 4 + 2] = top;
    S[i * 4 + 3] = hang ? Math.min(1, Math.abs(w.y - foot) * limp) * 255 : 0;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  g.setAttribute('aTint', new THREE.BufferAttribute(T, 4, true));
  g.setAttribute('aSurf', new THREE.BufferAttribute(S, 4, false));
  if (src.index) g.setIndex(src.index);
  // A mirrored transform turns triangles inside out.
  if (matrix.determinant() < 0) flip(g);
  return g;
}

/** How far each corner faces up, averaged over the faces that meet there, so moss ignores facet edges. */
function softUp(pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, nor: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, wm: THREE.Matrix3): Float32Array {
  const n = pos.count, keys = new Float64Array(n), sums = new Map<number, [number, number]>(), out = new Float32Array(n), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const k = (Math.round(pos.getX(i) * 500) * 4194304 + Math.round(pos.getY(i) * 500)) * 1024 + (Math.round(pos.getZ(i) * 500) & 1023);
    keys[i] = k;
    const y = v.fromBufferAttribute(nor, i).applyMatrix3(wm).normalize().y, s = sums.get(k);
    if (s) { s[0] += y; s[1]++; } else sums.set(k, [y, 1]);
  }
  for (let i = 0; i < n; i++) { const s = sums.get(keys[i]!)!; out[i] = s[0] / s[1]; }
  return out;
}

function flip(g: THREE.BufferGeometry) {
  const n = g.index ? g.index.count : g.getAttribute('position').count, idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = g.index ? g.index.getX(i) : i;
  for (let i = 0; i + 2 < n; i += 3) { const t = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = t; }
  g.setIndex(new THREE.BufferAttribute(idx, 1));
}

/**
 * Joins geometries and puts the triangles in drawing order. The camera only ever looks along -z, so with the nearest
 * first the GPU can skip shading whatever they hide. Glass goes the other way round, or the panes would blend wrongly.
 */
function join(list: THREE.BufferGeometry[], farFirst: boolean): Pick<Batch, 'arrays' | 'index'> {
  let verts = 0, tris = 0, lo = Infinity, hi = -Infinity;
  for (const g of list) { const c = g.getAttribute('position').count; verts += c; tris += (g.index ? g.index.count : c) / 3; }
  const corner = new Uint32Array(tris * 3), depth = new Float32Array(tris), indexed = list.some((g) => g.index);
  let t = 0, base = 0;
  for (const g of list) {
    const p = g.getAttribute('position').array, idx = g.index?.array, n = (idx ? idx.length : p.length / 3) / 3;
    for (let i = 0; i < n; i++, t++) {
      const a = idx ? idx[i * 3]! : i * 3, b = idx ? idx[i * 3 + 1]! : i * 3 + 1, c = idx ? idx[i * 3 + 2]! : i * 3 + 2, z = p[a * 3 + 2]! + p[b * 3 + 2]! + p[c * 3 + 2]!;
      corner[t * 3] = a + base; corner[t * 3 + 1] = b + base; corner[t * 3 + 2] = c + base;
      depth[t] = farFirst ? -z : z;
      if (depth[t]! < lo) lo = depth[t]!;
      if (depth[t]! > hi) hi = depth[t]!;
    }
    base += p.length / 3;
  }
  // Counting sort. Ties keep their order.
  const SLOTS = 4096, start = new Uint32Array(SLOTS + 1), slot = new Uint16Array(tris), order = new Uint32Array(tris), k = (SLOTS - 1) / (hi - lo || 1);
  for (let i = 0; i < tris; i++) { const q = (slot[i] = ((hi - depth[i]!) * k) | 0); start[q + 1]!++; }
  for (let i = 0; i < SLOTS; i++) start[i + 1]! += start[i]!;
  for (let i = 0; i < tris; i++) order[start[slot[i]!]!++] = i;
  // Vertices follow in the order they are used, which is also kind to the vertex cache.
  const from = new Uint32Array(verts), index = !indexed ? null : verts > 65535 ? new Uint32Array(tris * 3) : new Uint16Array(tris * 3), moved = indexed ? new Int32Array(verts).fill(-1) : null;
  let used = 0;
  for (let i = 0; i < tris; i++) for (let j = 0; j < 3; j++) {
    const v = corner[order[i]! * 3 + j]!;
    if (!moved) { from[used++] = v; continue; }
    if (moved[v]! < 0) { moved[v] = used; from[used++] = v; }
    index![i * 3 + j] = moved[v]!;
  }
  const arrays: Batch['arrays'] = {};
  for (const [name, first] of Object.entries(list[0]!.attributes) as [string, THREE.BufferAttribute][]) {
    const size = first.itemSize, Kind = first.array.constructor as Float32ArrayConstructor, all = new Kind(verts * size), data = new Kind(used * size);
    let at = 0;
    for (const g of list) { const a = g.getAttribute(name).array as Float32Array; all.set(a, at); at += a.length; }
    if (size === 4) for (let i = 0; i < used; i++) { const v = from[i]! * 4; data[i * 4] = all[v]!; data[i * 4 + 1] = all[v + 1]!; data[i * 4 + 2] = all[v + 2]!; data[i * 4 + 3] = all[v + 3]!; }
    else if (size === 3) for (let i = 0; i < used; i++) { const v = from[i]! * 3; data[i * 3] = all[v]!; data[i * 3 + 1] = all[v + 1]!; data[i * 3 + 2] = all[v + 2]!; }
    else for (let i = 0; i < used; i++) { const v = from[i]! * 2; data[i * 2] = all[v]!; data[i * 2 + 1] = all[v + 1]!; }
    arrays[name] = { data, size, normalized: first.normalized };
  }
  return { arrays, index };
}

/** Centre and radius of a ball round every point. */
function ballRound(p: ArrayLike<number>): Pick<Batch, 'center' | 'radius'> {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity, r = 0;
  for (let i = 0; i < p.length; i += 3) { const x = p[i]!, y = p[i + 1]!, z = p[i + 2]!; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  for (let i = 0; i < p.length; i += 3) r = Math.max(r, (p[i]! - cx) ** 2 + (p[i + 1]! - cy) ** 2 + (p[i + 2]! - cz) ** 2);
  return { center: [cx, cy, cz], radius: Math.sqrt(r) };
}

export interface Glow extends GlowInfo { at: THREE.Vector3; halo?: THREE.Sprite; phase: number }
export interface Moving { object: THREE.Object3D; tick: (t: number, dt: number) => void; at: THREE.Vector3; radius: number }

const EMPTY = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));

/** Plays an animation ahead and notes which parts ever move, so the rest can be joined up. */
function moversIn(o: THREE.Object3D): Set<THREE.Object3D> {
  const out = new Set<THREE.Object3D>([o]), kids: THREE.Object3D[] = [], tick = o.userData.tick as Moving['tick'];
  o.traverse((c) => { if (c !== o) kids.push(c); });
  const key = (c: THREE.Object3D) => [...c.position.toArray(), c.rotation.x, c.rotation.y, c.rotation.z, ...c.scale.toArray(), c.visible].join();
  const at = kids.map(key);
  for (let i = 1; i <= 90; i++) { tick(i * 0.73, 0.016); kids.forEach((c, k) => { if (!out.has(c) && key(c) !== at[k]) out.add(c); }); }
  tick(0, 0);
  o.updateMatrixWorld(true);
  return out;
}

/**
 * Which share of the work a baker does. 'still' is all that can be sent between threads as plain data, 'rest' is
 * exactly what 'still' leaves out: moving things, and anything with a material or type that cannot be sent.
 */
export type Share = 'all' | 'still' | 'rest';

/** Collects everything the builders return, then merges it into a few batches per patch of mountain. */
export class Baker {
  /** Things drawn as they are: moving parts and whatever cannot be merged. */
  readonly group = new THREE.Group();
  /** Glows that sit on moving things. */
  readonly glows: Glow[] = [];
  readonly moving: Moving[] = [];
  /** Glows on still things, since the last time these were taken. */
  sparks: Spark[] = [];
  /** Set when something was left for the 'rest' share. */
  left = false;
  private parts: Part[] = [];
  private readonly paints = new Map<string, Paint | THREE.Material>();
  private readonly solids: Solids;
  private readonly surfaces: Record<SurfaceKind, THREE.Material> | null;
  private readonly share: Share;

  constructor(solids: Solids, surfaces: Record<SurfaceKind, THREE.Material> | null, share: Share = 'all') {
    this.solids = solids;
    this.surfaces = surfaces;
    this.share = share;
  }

  /** `self` is the solid's index + 1, or 0 for scenery. `near` false skips contact shading and shadows. */
  add(root: THREE.Object3D, self = 0, near = true) {
    root.updateMatrixWorld(true);
    this.walk(root, self, near);
  }

  private walk(o: THREE.Object3D, self: number, near: boolean) {
    if (o.userData.tick) { if (this.share === 'still') this.left = true; else this.animated(o, self, near); return; }
    if (this.share !== 'rest') this.spark(o);
    const m = o as THREE.Mesh;
    if (m.isMesh && !(o as THREE.InstancedMesh).isInstancedMesh && !(o as THREE.SkinnedMesh).isSkinnedMesh && !Array.isArray(m.material)) this.mesh(m, self, near);
    else if (m.isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || ((o as THREE.Sprite).isSprite && !o.userData.halo)) this.loose(o);
    // Animated children move out as they are found, so walk a copy.
    for (const c of [...o.children]) this.walk(c, self, near);
  }

  /** Things that cannot be merged are drawn as they are. */
  private loose(o: THREE.Object3D) {
    if (this.share === 'still') { this.left = true; return; }
    const c = o.clone(false);
    c.matrixAutoUpdate = false;
    c.matrix.copy(o.matrixWorld);
    this.group.add(c);
  }

  private spark(o: THREE.Object3D) {
    const glow = o.userData.glow as GlowInfo | undefined;
    if (!glow) return;
    const at = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld), halo = o.children.find((c) => c.userData.halo);
    this.sparks.push({ color: [glow.color.r, glow.color.g, glow.color.b], power: glow.power, reach: glow.reach, flicker: glow.flicker, at: [at.x, at.y, at.z], halo: halo ? halo.scale.x * o.matrixWorld.getMaxScaleOnAxis() : 0 });
  }

  private mesh(m: THREE.Mesh, self: number, near: boolean) {
    if (!m.visible) return;
    const mat = m.material as THREE.Material, at = new THREE.Vector3(), kit = mat.name.startsWith('kit:'), paint = kit ? null : paintOf(mat);
    if (this.share === 'still' && !kit && !paint) { this.left = true; return; }
    if (this.share === 'rest' && (kit || paint)) return;
    m.geometry.computeBoundingSphere();
    at.copy(m.geometry.boundingSphere!.center).applyMatrix4(m.matrixWorld);
    if (kit) {
      const g = pack(m, m.matrixWorld, m.matrixWorld, this.solids, self, near), name = mat.name.slice(4) as MaterialName;
      this.parts.push({ kind: kindOf(name), geometry: g, cast: near && m.castShadow && at.z > -3.5, x: at.x, y: at.y });
      return;
    }
    // Someone's own material. Equal ones share a batch.
    const key = paint ? JSON.stringify(paint) : mat.uuid;
    if (!this.paints.has(key)) this.paints.set(key, paint ?? mat);
    const g = new THREE.BufferGeometry(), src = m.geometry;
    if (!src.getAttribute('normal')) src.computeVertexNormals();
    for (const a of ['position', 'normal', 'uv', ...(mat.vertexColors ? ['color'] : [])]) {
      const from = src.getAttribute(a), size = a === 'uv' ? 2 : 3, data = new Float32Array(src.getAttribute('position').count * size).fill(a === 'color' ? 1 : 0);
      if (from) for (let i = 0; i < from.count; i++) for (let k = 0; k < size; k++) data[i * size + k] = from.getComponent(i, k);
      g.setAttribute(a, new THREE.BufferAttribute(data, size));
    }
    if (src.index) g.setIndex(src.index);
    g.applyMatrix4(m.matrixWorld);
    if (m.matrixWorld.determinant() < 0) flip(g);
    this.parts.push({ kind: 'other', paint: this.paints.get(key), geometry: g, cast: near && m.castShadow && !mat.transparent, x: at.x, y: at.y });
  }

  private animated(o: THREE.Object3D, self: number, near: boolean) {
    const surfaces = this.surfaces!, box = new THREE.Box3().setFromObject(o), sphere = box.getBoundingSphere(new THREE.Sphere());
    const movers = moversIn(o), piles = new Map<THREE.Object3D, Map<SurfaceKind, THREE.BufferGeometry[]>>(), gone: THREE.Object3D[] = [];
    o.traverse((c) => {
      const glow = c.userData.glow as GlowInfo | undefined;
      if (glow) { const at = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld); this.glows.push({ ...glow, at, halo: c.children.find((k) => k.userData.halo) as THREE.Sprite | undefined, phase: at.x * 3.7 + at.y * 1.3 }); }
      const m = c as THREE.Mesh;
      if (!m.isMesh || Array.isArray(m.material) || !(m.material as THREE.Material).name.startsWith('kit:')) return;
      // Join it to the nearest ancestor that really moves.
      let hub: THREE.Object3D = m;
      while (hub !== o && !movers.has(hub)) hub = hub.parent!;
      const kind = kindOf((m.material as THREE.Material).name.slice(4) as MaterialName), local = hub.matrixWorld.clone().invert().multiply(m.matrixWorld);
      let pile = piles.get(hub);
      if (!pile) piles.set(hub, (pile = new Map()));
      const list = pile.get(kind) ?? [];
      list.push(pack(m, local, m.matrixWorld, this.solids, self, near));
      pile.set(kind, list);
      // A moving mesh, or one with things attached, stays as an empty holder. It borrows a material that exists anyway.
      if (m.children.length || m === hub) { m.geometry = EMPTY; m.material = surfaces.solid; m.layers.disableAll(); } else gone.push(m);
    });
    for (const g of gone) g.removeFromParent();
    for (const [hub, pile] of piles) for (const [kind, list] of pile) {
      const j = join(list, kind === 'glass'), m = meshOf({ kind, cast: false, ...j, ...ballRound(j.arrays.position!.data) }, surfaces);
      m.matrixAutoUpdate = true;
      // Fluttering scraps are too small to miss their shadows, and each would cost a draw.
      m.castShadow = near && kind !== 'glass' && sphere.radius > 0.3;
      m.renderOrder = 0;
      hub.add(m);
    }
    const holder = new THREE.Group();
    holder.matrixAutoUpdate = false;
    if (o.parent) holder.matrix.copy(o.parent.matrixWorld);
    holder.add(o);
    this.group.add(holder);
    this.moving.push({ object: o, tick: o.userData.tick as Moving['tick'], at: sphere.center, radius: Number.isFinite(sphere.radius) ? sphere.radius : 2 });
  }

  /** Merges what has been added so far. Parts at heights that are not `ready` wait for a later call. */
  finish(cellX = 9, cellY = 7, ready: (y: number) => boolean = () => true): Batch[] {
    const bins = new Map<string, Part[]>(), wait: Part[] = [], ids = new Map<unknown, number>();
    for (const p of this.parts) {
      if (!ready(p.y)) { wait.push(p); continue; }
      if (p.paint && !ids.has(p.paint)) ids.set(p.paint, ids.size);
      const key = `${p.paint ? ids.get(p.paint) : p.kind}|${Math.floor(p.x / cellX)}|${Math.floor(p.y / cellY)}|${p.cast}`;
      let b = bins.get(key);
      if (!b) bins.set(key, (b = []));
      b.push(p);
    }
    this.parts = wait;
    return [...bins.values()].map((list) => {
      const { kind, paint, cast } = list[0]!, j = join(list.map((q) => q.geometry), kind === 'glass' || !!(paint as Paint | undefined)?.transparent);
      return { kind, paint, cast, ...j, ...ballRound(j.arrays.position!.data) };
    });
  }
}
