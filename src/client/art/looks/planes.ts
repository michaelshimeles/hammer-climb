import * as THREE from 'three';
import type { Decor, Piece, Vec2 } from '../../../shared/types.ts';
import type { ArtKit, DecorBuilder, MaterialName, PieceBuilder } from '../kit.ts';
import { PULL_IN } from '../solid.ts';

/**
 * One rule for the whole mountain: what you can hit is bright and has a lit edge,
 * and what stands behind it is darker and cooler. Both are baked into vertex colour,
 * so they cost nothing to draw.
 */

/** What the shade does to scenery behind the climb. */
const SHADE = new THREE.Color(0.5, 0.57, 0.7);
/** Scenery is at full strength in front of the first and fully shaded past the second, in metres behind the climb. */
const NEAR = 0.12, FAR = 1.0;
/** Further back than this the haze does the same job, so the shade lets go. */
const HAZE = 1.8;
/** How much of the shade a look takes when it is not 1. These carry their own light or are already dark. */
const TAKES: Record<string, number> = { 'kiln-back': 0, shed: 0.35, dial: 0.35, scarecrow: 0.5, bicycle: 0.5, 'half-boat': 0.5, jetty: 0.5, 'op-case': 0.6, blossom: 0, 'wd-cat': 0.35, glory: 0, streamer: 0.3, bunting: 0.35, pottedplant: 0.35, column: 0.6, pointedarch: 0.8, 'wd-helter': 0.5, palmhouse: 0.5, palm: 0.6 };
/** Edge light on solids. */
const EDGE = 1.32;

const v = new THREE.Vector3();
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const ours = (o: THREE.Object3D): o is THREE.Mesh => (o as THREE.Mesh).isMesh && !Array.isArray((o as THREE.Mesh).material) && ((o as THREE.Mesh).material as THREE.Material).name.startsWith('kit:');

/** Brightens a mesh past what a tint can do. The packed colour holds up to twice full. */
export function lift(m: THREE.Mesh, by: number): THREE.Mesh {
  const c = m.geometry.getAttribute('color');
  for (let i = 0; i < c.count; i++) c.setXYZ(i, Math.min(2, c.getX(i) * by), Math.min(2, c.getY(i) * by), Math.min(2, c.getZ(i) * by));
  return m;
}

/** Shades each corner of a mesh by how far behind the climb it is. */
function recede(m: THREE.Mesh, z: number, scale: number, takes: number) {
  const p = m.geometry.getAttribute('position'), c = m.geometry.getAttribute('color');
  for (let i = 0; i < p.count; i++) {
    const back = -(z + v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).z * scale), k = smooth(NEAR, FAR, back) * (1 - 0.5 * smooth(HAZE, HAZE + 1.6, back)) * takes;
    if (k <= 0) continue;
    const r = c.getX(i), g = c.getY(i), b = c.getZ(i), grey = (0.3 * r + 0.59 * g + 0.11 * b) * 0.3 * k, own = 1 - 0.3 * k;
    c.setXYZ(i, (r * own + grey) * (1 - k + k * SHADE.r), (g * own + grey) * (1 - k + k * SHADE.g), (b * own + grey) * (1 - k + k * SHADE.b));
  }
}

/**
 * Smooth-faced solid with an even bevel. `extrude` suits rock, but on something long and
 * thin its facets cut corners and leave a zigzag. The outline stays exact at z = 0.
 */
export function slab(k: ArtKit, pts: readonly Vec2[], front: number, back: number, material: MaterialName, tint?: string): THREE.Mesh {
  const pull = front * PULL_IN * 1.08;
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map((q) => new THREE.Vector2(q[0], q[1]))), { depth: back, bevelEnabled: true, bevelThickness: front, bevelSize: pull, bevelOffset: -pull, bevelSegments: 1 });
  g.translate(0, 0, -back);
  const m = k.mesh(g, material, tint);
  m.userData.front = front;
  m.userData.slope = pull / front;
  return m;
}

export const scenery = (name: string, build: DecorBuilder): DecorBuilder => (d: Decor, kit: ArtKit) => {
  const o = build(d, kit), z = d.z ?? -1.5, takes = TAKES[name] ?? 1;
  if (!takes) return o;
  o.updateMatrixWorld(true);
  o.traverse((m) => {
    if (!ours(m)) return;
    recede(m, z, d.scale ?? 1, takes);
    // Deep snow is what a ledge looks like up here, so scenery only gets a dusting.
    if (d.y > 82 && z < -0.3) m.userData.cover ??= { material: 'snow', amount: 0.03 };
  });
  return o;
};

export const solid = (build: PieceBuilder): PieceBuilder => (p: Piece, kit: ArtKit) => {
  const o = build(p, kit);
  o.updateMatrixWorld(true);
  o.traverse((m) => {
    if (!ours(m)) return;
    const pos = m.geometry.getAttribute('position'), col = m.geometry.getAttribute('color');
    if (m.userData.front === undefined) return recede(m, 0, 1, 0.8);
    let near = -Infinity;
    for (let i = 0; i < pos.count; i++) near = Math.max(near, v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).z);
    // Parts wholly behind the climb are there to hold the solid up, not to be hit.
    if (near < -0.2) return recede(m, 0, 1, 0.8);
    for (let i = 0; i < pos.count; i++) if (Math.abs(v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).z) < 0.002) col.setXYZ(i, Math.min(2, col.getX(i) * EDGE), Math.min(2, col.getY(i) * EDGE), Math.min(2, col.getZ(i) * EDGE));
  });
  return o;
};
