import * as THREE from 'three';
import type { Level } from '../../shared/types.ts';
import { Baker, Solids, type Share } from './bake.ts';
import type { Batch, Spark, SurfaceKind } from './batch.ts';
import { buildHeap } from './heap.ts';
import { createKit } from './kit.ts';
import { DECOR, PIECES } from './looks/index.ts';

/** Height of one helping of mountain. Two rows of batches, so a helping seldom cuts one in half. */
const BAND = 14;
/** Stretches closer than this to the starting height may show on screen. */
const SIGHT = 9;
const PLAIN = { stone: 'rock', wood: 'plank', metal: 'metal', glass: 'glass', ice: 'ice', fabric: 'cloth', brick: 'brick' } as const;

/** A finished stretch of mountain. */
export interface Helping {
  batches: Batch[];
  sparks: Spark[];
  /** Items with parts that only the page can make. See `rest`. */
  rest: number[];
  /** What the solids built so far really look like, as piece, front, slope. */
  shapes: number[];
  /** True once everything visible from the starting height has been handed over. */
  view: boolean;
}

/** Stands for the rock behind the climb in a list of items. */
const HEAP = -1;

/**
 * Builds the mountain a stretch at a time. Runs in a worker, or on the page where there are no workers.
 * Items are numbered: first the solids, then the scenery.
 */
export class World {
  readonly bakers: Baker[];
  private readonly level: Level;
  private readonly kit = createKit();
  private readonly solids: Solids;
  private readonly built = new Map<number, THREE.Object3D>();
  private readonly spans: [number, number][];
  private readonly missing = new Set<string>();
  private readonly share: Share;
  private shapes: number[] = [];

  constructor(level: Level, share: Share, surfaces: Record<SurfaceKind, THREE.Material> | null = null) {
    this.level = level;
    this.share = share;
    this.solids = new Solids(level.pieces);
    // The rock behind is batched in bigger patches, so it is kept apart.
    this.bakers = [0, 1].map(() => new Baker(this.solids, surfaces, share));
    this.spans = level.pieces.map((p) => { const ys = p.pts.map((q) => q[1]); return [Math.min(...ys), Math.max(...ys)]; });
  }

  /** Every stretch, nearest to `from` first. */
  *build(from: number): Generator<Helping> {
    const { level } = this, bands = new Map<number, number[]>();
    const put = (y: number, id: number) => { const k = Math.floor(y / BAND), b = bands.get(k); if (b) b.push(id); else bands.set(k, [id]); };
    this.spans.forEach(([a, b], i) => put((a + b) / 2, i));
    level.decor.forEach((d, i) => put(d.y, level.pieces.length + i));
    const away = (k: number) => Math.max(0, k * BAND - from, from - (k + 1) * BAND), done = new Set<number>(), order = [...bands.keys()].sort((a, b) => away(a) - away(b));
    let heap = false;
    for (const [n, k] of order.entries()) {
      const rest = bands.get(k)!.filter((id) => this.item(id));
      done.add(k);
      const last = n === order.length - 1;
      yield this.helping(0, rest, false, last ? undefined : (y) => done.has(Math.floor(y / BAND)));
      if (heap || order.slice(n + 1).some((q) => away(q) < SIGHT)) continue;
      heap = true;
      yield this.helping(1, this.item(HEAP) ? [HEAP] : [], true);
    }
    if (this.missing.size) console.warn(`No builder for looks: ${[...this.missing].join(', ')}`);
  }

  /** Makes the parts of one item that were left out when the rest of it was built elsewhere. */
  finish(id: number, shapes: number[]): Batch[] {
    for (let i = 0; i < shapes.length; i += 3) this.solids.shape(shapes[i]!, shapes[i + 1]!, shapes[i + 2]!);
    this.item(id);
    return this.bakers.flatMap((b) => b.finish());
  }

  private helping(which: number, rest: number[], view: boolean, ready?: (y: number) => boolean): Helping {
    const b = this.bakers[which]!, h = { batches: which ? b.finish(16, 11) : b.finish(9, 7, ready), sparks: b.sparks, rest, shapes: this.shapes, view };
    b.sparks = [];
    this.shapes = [];
    return h;
  }

  /** Builds and bakes one item. True if part of it was left out. */
  private item(id: number): boolean {
    const { level, solids, kit } = this, n = level.pieces.length, b = this.bakers[id === HEAP ? 1 : 0]!;
    b.left = false;
    if (id === HEAP) buildHeap(level, kit, b, DECOR);
    else if (id < n) {
      const o = this.solid(id);
      this.around(o);
      b.add(o, id + 1);
    } else {
      const d = level.decor[id - n]!;
      if (!DECOR[d.look]) { this.missing.add(d.look); return false; }
      const o = this.safely(d.look, () => DECOR[d.look]!(d, kit));
      if (!o) return false;
      const holder = new THREE.Group(), z = d.z ?? -1.5;
      this.near(d.y, d.y);
      holder.position.set(d.x, solids.settle(d.x, d.y, z), z);
      holder.rotation.z = d.rot ?? 0;
      holder.scale.setScalar(d.scale ?? 1);
      holder.add(o);
      if (z > -6) this.around(holder);
      b.add(holder, 0, z > -6);
    }
    return b.left;
  }

  private solid(i: number): THREE.Object3D {
    let o = this.built.get(i);
    if (o) return o;
    const p = this.level.pieces[i]!, plain = PIECES[PLAIN[p.surface]]!;
    if (!PIECES[p.look]) this.missing.add(p.look);
    o = this.safely(p.look, () => (PIECES[p.look] ?? plain)(p, this.kit)) ?? plain(p, this.kit);
    let front = 0, slope = 0;
    o.traverse((c) => { if ((c.userData.front ?? 0) > front) { front = c.userData.front as number; slope = c.userData.slope as number; } });
    if (front) { this.solids.shape(i + 1, front, slope); this.shapes.push(i + 1, front, slope); }
    this.built.set(i, o);
    return o;
  }

  /** Contact shading looks at the true shape of solids up to 4.6 m above a surface, so those must exist first. */
  private around(o: THREE.Object3D) {
    const box = new THREE.Box3().setFromObject(o);
    this.near(box.min.y, box.max.y);
  }

  private near(lo: number, hi: number) {
    // When only finishing items off, the shapes came from whoever built the solids.
    if (this.share !== 'rest') this.spans.forEach(([a, b], i) => { if (b > lo - 1 && a < hi + 5) this.solid(i); });
  }

  /** One broken look should not take the whole mountain down with it. */
  private safely(what: string, build: () => THREE.Object3D | undefined) {
    try { return build(); } catch (e) { console.error(`Look "${what}" failed`, e); return undefined; }
  }
}
