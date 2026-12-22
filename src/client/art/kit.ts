import * as THREE from 'three';
import type { Decor, Piece, Vec2 } from '../../shared/types.ts';

export type MaterialName =
  | 'sandstone' | 'granite' | 'slate' | 'moss' | 'soil' | 'brick' | 'plaster' | 'wood' | 'darkwood' | 'bark' | 'paint'
  | 'iron' | 'rust' | 'brass' | 'glass' | 'ice' | 'snow' | 'cloth' | 'leaf' | 'ceramic' | 'gold';

export interface ExtrudeOptions {
  /** Total thickness front to back, centred on z = 0. */
  depth?: number;
  /** How far the front and back faces pull in from the outline. The outline itself stays at z = 0. */
  bevel?: number;
  /** 0 is flat faced, 1 is craggy. */
  crag?: number;
  seed?: number;
  /** Tint multiplied into the material, as a CSS colour. */
  tint?: string;
}

/** Shared building blocks for everything on the mountain. */
export interface ArtKit {
  /** Shared material. Never mutate it; pass `tint` to `extrude` for variation. */
  mat(name: MaterialName): THREE.Material;
  /** Solid whose silhouette at z = 0 is exactly `pts` (world coordinates). */
  extrude(pts: Vec2[], material: MaterialName, o?: ExtrudeOptions): THREE.Mesh;
  /** Tube through points, for ropes, wires, pipes, branches. */
  tube(pts: [number, number, number][], radius: number, material: MaterialName, tint?: string): THREE.Mesh;
  mesh(geometry: THREE.BufferGeometry, material: MaterialName, tint?: string): THREE.Mesh;
  rand(seed: number): () => number;
}

/** Builds one solid piece. Return an object in world coordinates. */
export type PieceBuilder = (piece: Piece, kit: ArtKit) => THREE.Object3D;
/** Builds one bit of scenery at the origin; the stage positions, scales and rotates it. */
export type DecorBuilder = (decor: Decor, kit: ArtKit) => THREE.Object3D;
export interface LookModule {
  pieces?: Record<string, PieceBuilder>;
  decor?: Record<string, DecorBuilder>;
}

const COLORS: Record<MaterialName, string> = {
  sandstone: '#c98d5a', granite: '#8d8a88', slate: '#5a6470', moss: '#6b7d45', soil: '#5b4334', brick: '#a5523d', plaster: '#d9cbb3', wood: '#a97b4c', darkwood: '#5d3f2a',
  bark: '#6b503c', paint: '#d2d2d2', iron: '#474c52', rust: '#8a4b2c', brass: '#c9973f', glass: '#bfe0dd', ice: '#a9d4ea', snow: '#eef4f8', cloth: '#d8c7a8', leaf: '#5f7f3f', ceramic: '#2f7f86', gold: '#e8b64a',
};

/** Plain first version. The art pass replaces the insides and keeps the interface. */
export function createKit(): ArtKit {
  const mats = new Map<MaterialName, THREE.Material>();
  const mat = (name: MaterialName) => {
    let m = mats.get(name);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color: COLORS[name], roughness: name === 'brass' || name === 'gold' ? 0.35 : 0.85, metalness: ['iron', 'brass', 'gold'].includes(name) ? 0.7 : 0, flatShading: true });
      mats.set(name, m);
    }
    return m;
  };
  const mesh = (g: THREE.BufferGeometry, material: MaterialName) => {
    const m = new THREE.Mesh(g, mat(material));
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  return {
    mat, mesh,
    extrude(pts, material, o = {}) {
      const depth = o.depth ?? 1;
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1]))), { depth, bevelEnabled: false });
      g.translate(0, 0, -depth / 2);
      return mesh(g, material);
    },
    tube(pts, radius, material) {
      return mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), Math.max(4, pts.length * 4), radius, 7), material);
    },
    rand(seed) {
      let s = (seed * 2654435761) >>> 0;
      return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), s | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },
  };
}
